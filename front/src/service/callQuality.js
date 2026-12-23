// Decides how much video to send. WebRTC already smooths out small variations; this adds what it does
// not do: clear steps, limits for modest devices, and giving up video to keep the sound.
// Nothing here touches the browser, so all of it can be tested.

export const SAMPLE_INTERVAL = 2000;

// `floor`: under this available bitrate, the level cannot be held.
export const LEVELS = [
  { name: 'audio only', height: 0, frameRate: 0, bitrate: 0, floor: 0 },
  { name: '180p', height: 180, frameRate: 12, bitrate: 130_000, floor: 100_000 },
  { name: '360p', height: 360, frameRate: 20, bitrate: 400_000, floor: 200_000 },
  { name: '480p', height: 480, frameRate: 25, bitrate: 800_000, floor: 450_000 },
  { name: '720p', height: 720, frameRate: 30, bitrate: 1_700_000, floor: 900_000 },
];
export const TOP_LEVEL = LEVELS.length - 1;
const START_LEVEL = 2;
export const SAVE_DATA_LEVEL = 1;

const HIGH_LOSS = 0.1;
const LOW_LOSS = 0.03;
const BAD_BEFORE_DOWN = 2;
const GOOD_BEFORE_UP = 4;
const MAX_GOOD_BEFORE_UP = 32;
// A step up that fails within this many samples was premature: wait longer before the next try.
const TRIAL = 15;
// Samples the bandwidth estimate needs to rise after a step up.
const SETTLING = 2;

// The most this device should encode or decode. `memory` (GB) is unknown in some browsers.
export function deviceLevel({ cores = 4, memory = 8 }) {
  if (cores <= 2 || memory <= 2) return 2;
  if (cores <= 4 || memory <= 4) return 3;
  return TOP_LEVEL;
}

export const initialQuality = (max) => ({
  level: Math.min(START_LEVEL, max), max, bad: 0, good: 0, goodNeeded: GOOD_BEFORE_UP, sinceUp: Infinity,
});

// Applies a new limit at once, and lets the level climb back by itself when it is raised.
export const limitQuality = (state, max) => ({ ...state, max, level: Math.min(state.level, max), good: 0 });

const goDown = (state, level) => ({
  ...state,
  level,
  bad: 0,
  good: 0,
  goodNeeded: state.sinceUp <= TRIAL ? Math.min(state.goodNeeded * 2, MAX_GOOD_BEFORE_UP) : state.goodNeeded,
  sinceUp: Infinity,
});

// sample: { loss: 0 to 1, available: bits/s or null when unknown, cpuLimited, bandwidthLimited }
export function nextQuality(state, sample) {
  const { loss, available, cpuLimited, bandwidthLimited } = sample;
  const { level } = state;
  const sinceUp = state.sinceUp + 1;
  const tooSlow = available !== null && sinceUp > SETTLING && available < LEVELS[level].floor;
  const networkBad = loss > HIGH_LOSS || tooSlow;

  // A slow device never loses its video altogether: only the network can require that.
  if (networkBad || (cpuLimited && level > 1)) {
    const bad = state.bad + 1;
    if (level === 0 || bad < BAD_BEFORE_DOWN) return { ...state, bad, good: 0, sinceUp };
    let target = level - 1;
    // Far too slow: go straight to what fits instead of one step at a time.
    while (tooSlow && target > 0 && available < LEVELS[target].floor) target -= 1;
    return goDown({ ...state, sinceUp }, target);
  }

  // The estimate says little about higher bitrates than the current one, hence trying one step at a time,
  // and only once the current step fully fits.
  const fits = available === null ? !bandwidthLimited : available >= LEVELS[level].bitrate;
  const healthy = loss < LOW_LOSS && !cpuLimited && fits;
  const good = healthy ? state.good + 1 : 0;
  const goodNeeded = sinceUp > TRIAL && Number.isFinite(sinceUp) ? GOOD_BEFORE_UP : state.goodNeeded;
  if (good >= goodNeeded && level < state.max) {
    return { ...state, level: level + 1, bad: 0, good: 0, goodNeeded, sinceUp: 0 };
  }
  return { ...state, bad: 0, good, goodNeeded, sinceUp };
}

// Reads what matters in a WebRTC statistics report. Null while there is nothing to judge from.
export function readSample(report, sendingVideo) {
  const stats = [...report.values()];
  const transport = stats.find((s) => s.type === 'transport' && s.selectedCandidatePairId);
  const pair = transport
    ? report.get(transport.selectedCandidatePairId)
    : stats.find((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
  const kind = sendingVideo ? 'video' : 'audio';
  const remote = stats.find((s) => s.type === 'remote-inbound-rtp' && s.kind === kind);
  if (!pair || !remote) return null;

  const outbound = sendingVideo && stats.find((s) => s.type === 'outbound-rtp' && s.kind === 'video');
  return {
    loss: remote.fractionLost ?? 0,
    // Without video, the estimate only reflects the little that audio sends.
    available: sendingVideo ? pair.availableOutgoingBitrate ?? null : null,
    cpuLimited: outbound?.qualityLimitationReason === 'cpu',
    bandwidthLimited: outbound?.qualityLimitationReason === 'bandwidth',
  };
}

// Share of the received frames that this device had no time to show since the previous counters.
export function readDecoding(report, previous) {
  const inbound = [...report.values()].find((s) => s.type === 'inbound-rtp' && s.kind === 'video');
  const counters = { received: inbound?.framesReceived ?? 0, dropped: inbound?.framesDropped ?? 0 };
  const received = counters.received - (previous?.received ?? 0);
  const dropped = counters.dropped - (previous?.dropped ?? 0);
  return { counters, dropRate: received > 0 ? dropped / received : 0 };
}

export function videoEncoding(level, { width = 1280, height = 720 }) {
  const target = LEVELS[level];
  if (level === 0) return { active: false };
  return {
    active: true,
    maxBitrate: target.bitrate,
    maxFramerate: target.frameRate,
    // The short side counts, for phones held upright.
    scaleResolutionDownBy: Math.max(1, Math.min(width, height) / target.height),
  };
}
