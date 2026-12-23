import { cameraConstraints, prefersSavingData } from './callAdapter';
import { CallPeer } from './callPeer';
import { decryptMessage, encryptMessage } from './crypto';
import { mediaError } from './mediaError';

const ACK_TIMEOUT = 5000;
// How long a call may stay without a working connection, at the start or after a network problem.
const CONNECTION_TIMEOUT = 20000;

const END_MESSAGES = {
  declined: 'Call declined',
  'no-answer': 'No answer',
  disconnected: 'The other person was disconnected',
};

const openCamera = async () =>
  (await navigator.mediaDevices.getUserMedia({ video: cameraConstraints() })).getVideoTracks()[0];

// The camera is optional: without one, a video call goes on with audio only.
const openMedia = async (video) => {
  if (!navigator.mediaDevices) throw new Error('Insecure page');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  let camera = null;
  if (video) camera = await openCamera().catch(() => null);
  return { audio: stream.getAudioTracks()[0], video: camera };
};

// Runs at most one call at a time. `onChange` receives what the interface shows, or null without a call.
export class CallController {
  constructor({ socket, myId, getConversation, fetchIceServers, onChange, onNotice }) {
    Object.assign(this, { socket, myId, getConversation, fetchIceServers, onChange, onNotice });
    this.call = null;
    this.tracks = null;
    this.peer = null;
    this.saveData = prefersSavingData();

    this.handlers = {
      'call:incoming': (event) => this.handleIncoming(event),
      'call:accepted': (event) => this.isCurrent(event) && this.handleAccepted(),
      'call:signal': (event) => this.isCurrent(event) && this.handleSignal(event.data),
      'call:ended': (event) => this.isCurrent(event) && this.handleEnded(event.reason),
      disconnect: () => this.call && this.finish('Connection to the server lost'),
    };
    for (const [event, handler] of Object.entries(this.handlers)) socket.on(event, handler);
  }

  destroy() {
    for (const [event, handler] of Object.entries(this.handlers)) this.socket.off(event, handler);
    this.hangUp();
  }

  isCurrent({ callId }) {
    return this.call?.id === callId;
  }

  update(patch) {
    this.call = { ...this.call, ...patch };
    this.onChange(this.call);
  }

  open(call) {
    // Changes with each call: tells, after a wait, whether that call is still the current one.
    this.session = {};
    this.onNotice('');
    this.call = null;
    this.update({
      muted: false, camera: null, level: null, saveData: this.saveData,
      remoteCamera: 'off', remoteAudio: null, remoteVideo: null, ...call,
    });
    return this.session;
  }

  finish(notice = '') {
    clearTimeout(this.connectionTimer);
    this.connectionTimer = null;
    this.peer?.close();
    this.peer = null;
    this.stopTracks(this.tracks);
    this.tracks = null;
    this.session = null;
    this.call = null;
    this.onChange(null);
    this.onNotice(notice);
  }

  stopTracks(tracks) {
    tracks?.audio?.stop();
    tracks?.video?.stop();
  }

  emit(event, payload) {
    return this.socket.timeout(ACK_TIMEOUT).emitWithAck(event, payload)
      .catch(() => ({ ok: false, error: 'No answer from the server' }));
  }

  // Opens the microphone and camera, and finds the relay servers. False if the call stopped meanwhile.
  async prepare(session, video) {
    let tracks;
    try {
      tracks = await openMedia(video);
    } catch (error) {
      if (this.session === session) {
        if (this.call.id) this.emit('call:end', { callId: this.call.id });
        this.finish(mediaError(error));
      }
      return false;
    }
    // Without relay servers, a direct connection may still work.
    const iceServers = await this.fetchIceServers().catch(() => []);
    if (this.session !== session) {
      this.stopTracks(tracks);
      return false;
    }
    this.tracks = tracks;
    this.iceServers = iceServers;
    this.update({ camera: tracks.video });
    return true;
  }

  async start(conversationId, video) {
    if (this.call) return;
    const session = this.open({ phase: 'outgoing', conversationId, video });
    if (!(await this.prepare(session, video))) return;

    const reply = await this.emit('call:start', { conversationId, video });
    if (this.session !== session) {
      if (reply.ok) this.emit('call:end', { callId: reply.callId });
      return;
    }
    if (!reply.ok) return this.finish(reply.error);
    this.update({ id: reply.callId });
  }

  handleIncoming({ callId, conversationId, video }) {
    if (this.call?.id) return;
    if (!this.getConversation(conversationId)?.key) {
      this.onNotice('A call was blocked: the security key of this contact cannot be trusted');
      return;
    }
    // Both called each other at the same moment: the server kept this one.
    if (this.call) this.finish();
    this.open({ phase: 'incoming', id: callId, conversationId, video });
  }

  async accept(video) {
    if (this.call?.phase !== 'incoming') return;
    const { session } = this;
    this.update({ phase: 'connecting' });
    if (!(await this.prepare(session, video))) return;

    // Ready before answering, so that the caller's offer cannot arrive too early.
    this.connect(false);
    const reply = await this.emit('call:accept', { callId: this.call.id });
    if (this.session === session && !reply.ok) this.finish(reply.error);
  }

  handleAccepted() {
    if (this.call.phase !== 'outgoing') return;
    this.update({ phase: 'connecting' });
    this.connect(true);
    this.peer.offer();
  }

  handleEnded(reason) {
    const { phase, conversationId } = this.call;
    const missed = phase === 'incoming' && ['cancelled', 'no-answer'].includes(reason);
    this.finish(missed
      ? `Missed call from ${this.getConversation(conversationId)?.contact.username}`
      : END_MESSAGES[reason]);
  }

  hangUp() {
    if (!this.call) return;
    if (this.call.id) this.emit('call:end', { callId: this.call.id });
    this.finish();
  }

  connect(isCaller) {
    this.peer = new CallPeer({
      iceServers: this.iceServers,
      isCaller,
      tracks: { ...this.tracks },
      saveData: this.saveData,
      sendSignal: (signal) => this.sendSignal(signal),
      onTrack: (track) =>
        this.update({ [track.kind === 'audio' ? 'remoteAudio' : 'remoteVideo']: new MediaStream([track]) }),
      onRemoteCamera: (remoteCamera) => this.update({ remoteCamera }),
      onLevel: (level) => this.update({ level }),
      onState: (state) => this.handleState(state),
    });
    this.handleState('connecting');
  }

  handleState(state) {
    if (state === 'connected') {
      clearTimeout(this.connectionTimer);
      this.connectionTimer = null;
      this.update({ phase: 'connected' });
    } else if (!this.connectionTimer) {
      this.update({ phase: this.call.phase === 'connected' ? 'reconnecting' : 'connecting' });
      this.connectionTimer = setTimeout(() => {
        this.emit('call:end', { callId: this.call.id });
        this.finish('The connection could not be established');
      }, CONNECTION_TIMEOUT);
    }
  }

  // Signals carry the fingerprints that secure the media. Encrypting them end to end, bound to this call,
  // keeps the server from placing itself in the middle.
  signalContext(senderId) {
    return { conversationId: this.call.conversationId, senderId, purpose: `call:${this.call.id}` };
  }

  sendSignal(signal) {
    const { key } = this.getConversation(this.call.conversationId) ?? {};
    if (!key) return;
    const data = encryptMessage(JSON.stringify(signal), key, this.signalContext(this.myId));
    this.emit('call:signal', { callId: this.call.id, data });
  }

  handleSignal(data) {
    const { key, contact } = this.getConversation(this.call.conversationId) ?? {};
    let signal;
    try {
      signal = JSON.parse(decryptMessage(data, key, this.signalContext(contact.id)));
    } catch {
      console.error('Call signal rejected: it could not be authenticated');
      return;
    }
    this.peer?.receive(signal);
  }

  toggleMute() {
    if (!this.tracks) return;
    this.tracks.audio.enabled = !this.tracks.audio.enabled;
    this.update({ muted: !this.tracks.audio.enabled });
  }

  // Kept for the next calls too.
  toggleSaveData() {
    this.saveData = !this.saveData;
    this.update({ saveData: this.saveData });
    this.peer?.adapter.setSaveData(this.saveData);
  }

  // Really stops the camera, so that its light goes off.
  async toggleCamera() {
    if (!this.tracks || this.togglingCamera) return;
    const { session } = this;
    this.togglingCamera = true;
    try {
      let camera = null;
      if (this.tracks.video) this.tracks.video.stop();
      else camera = await openCamera();
      if (this.session !== session) return camera?.stop();
      this.tracks.video = camera;
      this.update({ camera });
      await this.peer?.setVideoTrack(camera);
    } catch (error) {
      if (this.session === session) this.onNotice(mediaError(error));
    } finally {
      this.togglingCamera = false;
    }
  }
}
