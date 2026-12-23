import { cameraConstraints, prefersSavingData } from './callAdapter';
import { conversationKey, createSharedKey, decryptMessage, encryptMessage, keyBytes } from './crypto';
import { mediaError } from './mediaError';

const ACK_TIMEOUT = 5000;

// Loaded only when a conference starts: the library is large.
const loadLiveKit = async () => {
  const [livekit, { default: Worker }] = await Promise.all([
    import('livekit-client'),
    import('livekit-client/e2ee-worker?worker'),
  ]);
  return { livekit, Worker };
};

// Runs at most one conference at a time, over a LiveKit server that only relays encrypted media.
// It already adapts each stream to the network and to the size it is shown at.
export class ConferenceController {
  constructor({ socket, me, identity, getConversation, onChange, onInvitations, onNotice }) {
    Object.assign(this, { socket, me, identity, getConversation, onChange, onInvitations, onNotice });
    this.invitations = [];
    this.conference = null;
    this.room = null;
    this.saveData = prefersSavingData();

    this.handlers = {
      connect: () => this.handleConnect(),
      'conference:invited': (invitation) => this.addInvitations([invitation]),
      'conference:ended': ({ conferenceId }) => this.handleEnded(conferenceId),
    };
    for (const [event, handler] of Object.entries(this.handlers)) socket.on(event, handler);
    if (socket.connected) this.handleConnect();
  }

  destroy() {
    for (const [event, handler] of Object.entries(this.handlers)) this.socket.off(event, handler);
    this.leave();
  }

  emit(event, payload = {}) {
    return this.socket.timeout(ACK_TIMEOUT).emitWithAck(event, payload)
      .catch(() => ({ ok: false, error: 'No answer from the server' }));
  }

  // After a disconnection, tells the server we are still there. The media itself did not stop.
  async handleConnect() {
    if (this.conference) this.emit('conference:join', { conferenceId: this.conference.id });
    const { ok, invitations } = await this.emit('conference:list');
    if (ok) {
      this.invitations = [];
      this.addInvitations(invitations);
    }
  }

  setInvitations(invitations) {
    this.invitations = invitations;
    this.onInvitations(invitations);
  }

  addInvitations(added) {
    const ids = new Set(added.map((i) => i.conferenceId));
    this.setInvitations([...this.invitations.filter((i) => !ids.has(i.conferenceId)), ...added]);
  }

  handleEnded(conferenceId) {
    this.setInvitations(this.invitations.filter((i) => i.conferenceId !== conferenceId));
    if (this.conference?.id === conferenceId) this.finish('The conference has ended');
  }

  // The media key travels encrypted by the key of a private conversation, and bound to this conference.
  // The host keeps a copy encrypted for themselves.
  wrapping(conferenceId, conversationId, hostId) {
    const purpose = `conference:${conferenceId}`;
    if (conversationId === null) {
      return {
        key: conversationKey(this.identity.publicKey, this.identity.privateKey),
        context: { conversationId: 'self', senderId: this.me.id, purpose },
      };
    }
    const conversation = this.getConversation(conversationId);
    if (!conversation?.key || (hostId !== this.me.id && hostId !== conversation.contact.id)) return null;
    return { key: conversation.key, context: { conversationId, senderId: hostId, purpose } };
  }

  unwrapKey({ conferenceId, conversationId, host, key }) {
    const wrapping = this.wrapping(conferenceId, conversationId, host.id);
    if (!wrapping) return null;
    try {
      return decryptMessage(key, wrapping.key, wrapping.context);
    } catch {
      return null;
    }
  }

  open(id, isHost, mediaKey) {
    this.session = {};
    this.mediaKey = mediaKey;
    this.onNotice('');
    this.conference = null;
    this.update({ id, isHost, phase: 'connecting', participants: [], invited: [], muted: false, camera: false,
      saveData: this.saveData });
    return this.session;
  }

  update(patch) {
    this.conference = { ...this.conference, ...patch };
    this.onChange(this.conference);
  }

  finish(notice = '') {
    const { room, worker } = this;
    this.session = null;
    this.room = null;
    this.worker = null;
    this.mediaKey = null;
    this.conference = null;
    if (room) room.disconnect().catch(() => {}).finally(() => worker.terminate());
    this.onChange(null);
    this.onNotice(notice);
  }

  async start(conversationIds) {
    if (this.conference) return;
    const id = crypto.randomUUID();
    const mediaKey = createSharedKey();
    const session = this.open(id, true, mediaKey);
    const { key, context } = this.wrapping(id, null);
    const own = { conferenceId: id, conversationId: null, host: this.me, key: encryptMessage(mediaKey, key, context) };

    const access = await this.emit('conference:start', { conferenceId: id, key: own.key });
    if (this.session !== session) {
      if (access.ok) this.emit('conference:end', { conferenceId: id });
      return;
    }
    if (!access.ok) return this.finish(access.error);
    this.addInvitations([own]);
    if (await this.connect(session, access, true)) await this.invite(conversationIds);
  }

  async join(invitation, video) {
    if (this.conference) return;
    const mediaKey = this.unwrapKey(invitation);
    if (!mediaKey) {
      this.onNotice('This conference cannot be joined: its key could not be verified');
      return;
    }
    const { conferenceId } = invitation;
    const session = this.open(conferenceId, invitation.host.id === this.me.id, mediaKey);
    const access = await this.emit('conference:join', { conferenceId });
    if (this.session !== session) {
      if (access.ok) this.emit('conference:leave', { conferenceId });
      return;
    }
    if (!access.ok) return this.finish(access.error);
    await this.connect(session, access, video);
  }

  // Resolves to true once in the room.
  async connect(session, { url, token }, video) {
    const conferenceId = this.conference.id;
    const fail = (message) => {
      if (this.session !== session) return;
      this.emit('conference:leave', { conferenceId });
      this.finish(message);
    };
    let room;
    let worker;
    try {
      const { livekit, Worker } = await loadLiveKit();
      if (this.session !== session) return false;
      this.livekit = livekit;
      if (!livekit.isE2EESupported()) {
        fail('This browser cannot encrypt conferences, so joining is not possible');
        return false;
      }
      const keyProvider = new livekit.ExternalE2EEKeyProvider();
      worker = new Worker();
      room = new livekit.Room({
        adaptiveStream: true, // receives only the size displayed, and nothing for hidden videos
        dynacast: true, // stops sending the sizes nobody displays
        encryption: { keyProvider, worker },
      });
      this.room = room;
      this.worker = worker;
      this.listen(room, session);
      await keyProvider.setKey(keyBytes(this.mediaKey).buffer);
      await room.setE2EEEnabled(true);
      await room.connect(url, token);
    } catch (error) {
      console.error('Conference connection error:', error);
      fail('The conference server cannot be reached');
      return false;
    }
    if (this.session !== session) return false;
    this.update({ phase: 'connected' });
    this.refresh();

    await this.setMicrophone(true);
    if (this.session === session && video) await this.setCamera(true);
    return this.session === session;
  }

  listen(room, session) {
    const { RoomEvent, ParticipantEvent, DisconnectReason } = this.livekit;
    const current = (action) => (...args) => this.session === session && action(...args);
    const refresh = current(() => this.refresh());
    for (const event of [
      RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.TrackStreamStateChanged,
    ]) room.on(event, refresh);

    room.on(RoomEvent.TrackSubscribed, current((_track, publication) => this.limitReceived(publication)));
    room.on(RoomEvent.Reconnecting, current(() => this.update({ phase: 'reconnecting' })));
    room.on(RoomEvent.Reconnected, current(() => this.update({ phase: 'connected' })));
    room.on(RoomEvent.EncryptionError, (error) => console.error('Conference encryption error:', error));
    room.localParticipant.on(ParticipantEvent.LocalTrackCpuConstrained,
      (track) => track.prioritizePerformance?.().catch(() => {}));
    room.on(RoomEvent.Disconnected, current((reason) => {
      // While connecting, the failure is already reported by connect().
      if (this.conference.phase === 'connecting') return;
      this.emit('conference:leave', { conferenceId: this.conference.id });
      this.finish(reason === DisconnectReason.DUPLICATE_IDENTITY
        ? 'You joined this conference from another tab'
        : 'Disconnected from the conference');
    }));
  }

  // What the interface shows, rebuilt at each event.
  refresh() {
    const { Track } = this.livekit;
    const { localParticipant, remoteParticipants } = this.room;
    const describe = (participant, isLocal) => {
      const microphone = participant.getTrackPublication(Track.Source.Microphone);
      const camera = participant.getTrackPublication(Track.Source.Camera);
      // Never play what does not claim to be encrypted: it would not come from someone holding the key.
      const usable = (publication) =>
        (publication?.track && !publication.isMuted && (isLocal || publication.isEncrypted) ? publication.track : null);
      return {
        id: participant.identity,
        name: participant.name,
        isLocal,
        audio: isLocal ? null : usable(microphone),
        video: usable(camera),
        muted: !microphone || microphone.isMuted,
        speaking: participant.isSpeaking,
        paused: camera?.track?.streamState === Track.StreamState.Paused,
      };
    };
    this.update({
      participants: [describe(localParticipant, true), ...[...remoteParticipants.values()].map((p) => describe(p, false))],
      muted: !localParticipant.isMicrophoneEnabled,
      camera: localParticipant.isCameraEnabled,
    });
  }

  async setMicrophone(enabled) {
    await this.changeMedia(() => this.room.localParticipant.setMicrophoneEnabled(enabled));
  }

  async setCamera(enabled) {
    await this.changeMedia(async () => {
      const { height, width, frameRate } = cameraConstraints();
      await this.room.localParticipant.setCameraEnabled(enabled, {
        resolution: { width: width.ideal, height: height.ideal, frameRate: frameRate.ideal },
      });
      this.limitSent();
    });
  }

  async changeMedia(change) {
    const { session } = this;
    if (!this.room || this.changing) return;
    this.changing = true;
    try {
      await change();
    } catch (error) {
      if (this.session === session) this.onNotice(mediaError(error));
    } finally {
      this.changing = false;
      if (this.session === session) this.refresh();
    }
  }

  toggleMute() {
    return this.setMicrophone(this.conference.muted);
  }

  toggleCamera() {
    return this.setCamera(!this.conference.camera);
  }

  toggleSaveData() {
    this.saveData = !this.saveData;
    this.update({ saveData: this.saveData });
    if (!this.room) return;
    this.limitSent();
    for (const participant of this.room.remoteParticipants.values()) {
      for (const publication of participant.videoTrackPublications.values()) this.limitReceived(publication);
    }
  }

  videoQuality() {
    const { VideoQuality } = this.livekit;
    return this.saveData ? VideoQuality.LOW : VideoQuality.HIGH;
  }

  limitReceived(publication) {
    if (publication.kind === this.livekit.Track.Kind.Video) publication.setVideoQuality(this.videoQuality());
  }

  limitSent() {
    const camera = this.room.localParticipant.getTrackPublication(this.livekit.Track.Source.Camera);
    camera?.videoTrack?.setPublishingQuality(this.videoQuality());
  }

  async invite(conversationIds) {
    const { session, mediaKey } = this;
    const conferenceId = this.conference.id;
    for (const conversationId of conversationIds) {
      const wrapping = this.wrapping(conferenceId, conversationId, this.me.id);
      if (!wrapping) continue;
      const key = encryptMessage(mediaKey, wrapping.key, wrapping.context);
      const reply = await this.emit('conference:invite', { conferenceId, conversationId, key });
      if (this.session !== session) return;
      if (reply.ok) this.update({ invited: [...this.conference.invited, conversationId] });
      else this.onNotice(reply.error);
    }
  }

  decline({ conferenceId }) {
    this.setInvitations(this.invitations.filter((i) => i.conferenceId !== conferenceId));
    this.emit('conference:decline', { conferenceId });
  }

  leave() {
    if (!this.conference) return;
    this.emit('conference:leave', { conferenceId: this.conference.id });
    this.finish();
  }

  // For everyone. Reserved to the host by the server.
  end() {
    if (!this.conference) return;
    this.emit('conference:end', { conferenceId: this.conference.id });
    this.finish();
  }
}
