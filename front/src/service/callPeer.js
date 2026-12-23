import { CallAdapter } from './callAdapter';

// One WebRTC connection. Both an audio and a video channel are negotiated from the start, so the camera
// can be switched on and off during a call without negotiating again. Only the caller makes offers,
// which rules out two offers crossing each other.
export class CallPeer {
  constructor({ iceServers, isCaller, tracks, saveData, sendSignal, onTrack, onRemoteCamera, onLevel, onState }) {
    this.isCaller = isCaller;
    this.tracks = tracks; // { audio, video }, video may be null
    this.sendSignal = sendSignal;
    this.onRemoteCamera = onRemoteCamera;
    this.senders = {};
    this.pendingCandidates = [];
    this.queue = Promise.resolve();

    this.pc = new RTCPeerConnection({ iceServers });
    this.adapter = new CallAdapter({
      pc: this.pc,
      senders: this.senders,
      saveData,
      onLevel: (level) => {
        this.videoPaused = level === 0;
        this.announceCamera();
        onLevel(level);
      },
      onReceiveLimit: (maxVideo) => sendSignal({ maxVideo }),
    });
    this.pc.ontrack = ({ track }) => onTrack(track);
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate) sendSignal({ candidate: candidate.toJSON() });
    };
    this.pc.onconnectionstatechange = () => {
      const state = this.pc.connectionState;
      if (state === 'connected') this.adapter.start();
      if (state === 'failed' && isCaller) this.offer({ iceRestart: true });
      onState(state);
    };
  }

  // Signals and offers run one at a time, in order. A failure is left to the connection timeout.
  enqueue(task) {
    this.queue = this.queue.then(task).catch((error) => {
      if (this.pc.signalingState !== 'closed') console.error('Call negotiation error:', error);
    });
    return this.queue;
  }

  offer(options) {
    return this.enqueue(async () => {
      if (!this.senders.audio) {
        for (const kind of ['audio', 'video']) {
          const { sender } = this.pc.addTransceiver(kind, { direction: 'sendrecv' });
          await this.attach(kind, sender);
        }
      }
      await this.pc.setLocalDescription(await this.pc.createOffer(options));
      this.sendSignal({ description: this.pc.localDescription.toJSON() });
      this.announceCamera();
    });
  }

  receive({ description, candidate, camera, maxVideo }) {
    return this.enqueue(async () => {
      if (camera !== undefined) this.onRemoteCamera(camera);
      if (maxVideo !== undefined) this.adapter.setRemoteLimit(maxVideo);
      if (description) await this.receiveDescription(description);
      if (candidate) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(candidate);
        else this.pendingCandidates.push(candidate);
      }
    });
  }

  async receiveDescription(description) {
    if (description.type !== (this.isCaller ? 'answer' : 'offer')) return;
    await this.pc.setRemoteDescription(description);
    for (const candidate of this.pendingCandidates.splice(0)) await this.pc.addIceCandidate(candidate);
    if (this.isCaller) return;

    if (!this.senders.audio) {
      for (const transceiver of this.pc.getTransceivers()) {
        transceiver.direction = 'sendrecv';
        await this.attach(transceiver.receiver.track.kind, transceiver.sender);
      }
    }
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    this.sendSignal({ description: this.pc.localDescription.toJSON() });
    this.announceCamera();
  }

  async attach(kind, sender) {
    this.senders[kind] = sender;
    if (this.tracks[kind]) await sender.replaceTrack(this.tracks[kind]);
  }

  // Tells the other side what to expect: 'on', 'off', or 'paused' when the network only allows sound.
  announceCamera() {
    let camera = 'off';
    if (this.tracks.video) camera = this.videoPaused ? 'paused' : 'on';
    if (camera === this.announced) return;
    this.announced = camera;
    this.sendSignal({ camera });
  }

  // Pass null to stop sending video.
  async setVideoTrack(track) {
    this.tracks.video = track;
    await this.senders.video?.replaceTrack(track);
    this.adapter.apply();
    this.announceCamera();
  }

  close() {
    this.adapter.stop();
    this.pc.onconnectionstatechange = null;
    this.pc.onicecandidate = null;
    this.pc.ontrack = null;
    this.pc.close();
  }
}
