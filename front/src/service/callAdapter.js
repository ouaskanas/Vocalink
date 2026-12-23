import {
  LEVELS, SAMPLE_INTERVAL, SAVE_DATA_LEVEL, deviceLevel, initialQuality, limitQuality, nextQuality,
  readDecoding, readSample, videoEncoding,
} from './callQuality';

const AUDIO_BITRATE = 32_000;
const LOW_AUDIO_BITRATE = 16_000;
const MAX_DROP_RATE = 0.2;
const OVERLOADED_BEFORE_DOWN = 3;

export const thisDeviceLevel = () =>
  deviceLevel({ cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory });

export const prefersSavingData = () => navigator.connection?.saveData === true;

export const cameraConstraints = () => {
  const { height, frameRate } = LEVELS[thisDeviceLevel()];
  return { height: { ideal: height }, width: { ideal: Math.round((height * 16) / 9) }, frameRate: { ideal: frameRate } };
};

const setEncoding = async (sender, values) => {
  const parameters = sender.getParameters();
  if (!parameters.encodings?.length) return;
  Object.assign(parameters.encodings[0], values);
  await sender.setParameters(parameters);
};

// Measures a call every two seconds and adjusts what is sent. Each side also tells the other how much
// video it can take, since a slow decoder is invisible from the sending side.
export class CallAdapter {
  constructor({ pc, senders, saveData, onLevel, onReceiveLimit }) {
    Object.assign(this, { pc, senders, saveData, onLevel, onReceiveLimit });
    this.decodeLevel = thisDeviceLevel();
    this.remoteLimit = LEVELS.length - 1;
    this.overloaded = 0;
    this.quality = initialQuality(this.sendLimit());
  }

  sendLimit() {
    return Math.min(thisDeviceLevel(), this.remoteLimit, this.saveData ? SAVE_DATA_LEVEL : LEVELS.length - 1);
  }

  receiveLimit() {
    return this.saveData ? Math.min(this.decodeLevel, SAVE_DATA_LEVEL) : this.decodeLevel;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.measure(), SAMPLE_INTERVAL);
    this.onReceiveLimit(this.receiveLimit());
    this.apply();
  }

  stop() {
    clearInterval(this.timer);
    this.stopped = true;
  }

  setSaveData(saveData) {
    this.saveData = saveData;
    this.setQuality(limitQuality(this.quality, this.sendLimit()));
    this.onReceiveLimit(this.receiveLimit());
  }

  setRemoteLimit(level) {
    if (!Number.isInteger(level) || level < 1 || level >= LEVELS.length) return;
    this.remoteLimit = level;
    this.setQuality(limitQuality(this.quality, this.sendLimit()));
  }

  setQuality(quality) {
    const changed = quality.level !== this.quality.level;
    this.quality = quality;
    if (changed) this.apply();
  }

  // Also to be called when the camera changes, as its size affects the scaling.
  apply() {
    const { level } = this.quality;
    this.onLevel(level);
    // One change at a time: browsers refuse overlapping ones.
    this.applying = (this.applying ?? Promise.resolve()).then(async () => {
      if (this.stopped) return;
      const { audio, video } = this.senders;
      if (video?.track) await setEncoding(video, videoEncoding(level, video.track.getSettings()));
      if (audio) await setEncoding(audio, { maxBitrate: level === 0 ? LOW_AUDIO_BITRATE : AUDIO_BITRATE, priority: 'high' });
    }).catch((error) => {
      if (!this.stopped) console.error('Call quality could not be changed:', error);
    });
  }

  async measure() {
    // A saturated network can look disconnected: that is when lowering the quality matters most.
    if (this.measuring || !['connected', 'disconnected'].includes(this.pc.connectionState)) return;
    this.measuring = true;
    try {
      const report = await this.pc.getStats();
      if (this.stopped) return;
      if (this.senders.video?.track) {
        const sample = readSample(report, this.quality.level > 0);
        if (sample) this.setQuality(nextQuality(this.quality, sample));
      }
      this.checkDecoding(report);
    } finally {
      this.measuring = false;
    }
  }

  checkDecoding(report) {
    const { counters, dropRate } = readDecoding(report, this.decoding);
    this.decoding = counters;
    // Hidden pages do not draw: their dropped frames mean nothing.
    this.overloaded = !document.hidden && dropRate > MAX_DROP_RATE ? this.overloaded + 1 : 0;
    if (this.overloaded >= OVERLOADED_BEFORE_DOWN && this.decodeLevel > 1) {
      this.overloaded = 0;
      this.decodeLevel -= 1;
      this.onReceiveLimit(this.receiveLimit());
    }
  }
}
