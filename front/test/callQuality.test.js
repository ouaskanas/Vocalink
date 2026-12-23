import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS, TOP_LEVEL, deviceLevel, initialQuality, limitQuality, nextQuality, readDecoding, readSample, videoEncoding,
} from '../src/service/callQuality.js';

const good = { loss: 0, available: 5_000_000, cpuLimited: false, bandwidthLimited: false };
const run = (state, sample, times) => {
  for (let i = 0; i < times; i++) state = nextQuality(state, sample);
  return state;
};

test('modest devices get a lower limit', () => {
  assert.equal(deviceLevel({ cores: 2, memory: 8 }), 2);
  assert.equal(deviceLevel({ cores: 8, memory: 2 }), 2);
  assert.equal(deviceLevel({ cores: 4 }), 3);
  assert.equal(deviceLevel({ cores: 8, memory: 8 }), TOP_LEVEL);
  assert.ok(deviceLevel({}) >= 1);
});

test('a good network climbs to the limit and stays there', () => {
  assert.equal(run(initialQuality(TOP_LEVEL), good, 30).level, TOP_LEVEL);
  assert.equal(run(initialQuality(3), good, 100).level, 3);
});

test('a single bad sample changes nothing, two lower the quality', () => {
  const start = run(initialQuality(TOP_LEVEL), good, 30);
  const lossy = { ...good, loss: 0.15 };
  assert.equal(run(start, lossy, 1).level, TOP_LEVEL);
  assert.equal(run(start, lossy, 2).level, TOP_LEVEL - 1);
});

test('a collapsed bandwidth goes straight to what fits, down to audio only', () => {
  const start = run(initialQuality(TOP_LEVEL), good, 30);
  assert.equal(run(start, { ...good, available: 100_000 }, 2).level, 1);
  assert.equal(run(start, { ...good, available: 20_000 }, 2).level, 0);
});

test('video comes back after audio only once the network recovers', () => {
  const audioOnly = run(initialQuality(TOP_LEVEL), { ...good, available: 20_000 }, 2);
  assert.equal(audioOnly.level, 0);
  assert.equal(run(audioOnly, { ...good, loss: 0.2, available: null }, 50).level, 0);
  assert.ok(run(audioOnly, { ...good, available: null }, 10).level >= 1);
});

test('failed attempts to climb become rarer', () => {
  // Fully holds 360p, but 480p loses packets.
  let state = initialQuality(TOP_LEVEL);
  const climbs = [];
  for (let i = 0; i < 200; i++) {
    const before = state.level;
    state = nextQuality(state, { ...good, available: 430_000, loss: state.level > 2 ? 0.2 : 0 });
    if (state.level > before) climbs.push(i);
  }
  const gaps = climbs.slice(1).map((at, i) => at - climbs[i]);
  assert.ok(gaps.at(-1) > gaps[0] * 3, `gaps: ${gaps}`);
  assert.ok(climbs.length < 12, `climbs: ${climbs.length}`);
});

test('no climb while the current step does not fully fit', () => {
  const state = run(initialQuality(TOP_LEVEL), { ...good, available: 300_000 }, 100);
  assert.equal(state.level, 2);
});

test('on a very slow network, video is retried less and less', () => {
  let state = run(initialQuality(TOP_LEVEL), { ...good, available: 20_000 }, 2);
  let withVideo = 0;
  for (let i = 0; i < 300; i++) {
    state = nextQuality(state, { ...good, available: state.level === 0 ? null : 84_000 });
    if (state.level > 0) withVideo += 1;
  }
  assert.ok(withVideo < 60, `samples with video: ${withVideo}`);
});

test('a slow processor lowers the video but never removes it', () => {
  assert.equal(run(initialQuality(TOP_LEVEL), { ...good, cpuLimited: true }, 50).level, 1);
});

test('limits apply at once and can be lifted', () => {
  const top = run(initialQuality(TOP_LEVEL), good, 30);
  const limited = limitQuality(top, 1);
  assert.equal(run(limited, good, 50).level, 1);
  assert.equal(run(limitQuality(limited, TOP_LEVEL), good, 50).level, TOP_LEVEL);
});

test('statistics are read from the connection in use', () => {
  const report = new Map(Object.entries({
    t: { type: 'transport', selectedCandidatePairId: 'p2' },
    p1: { type: 'candidate-pair', availableOutgoingBitrate: 1 },
    p2: { type: 'candidate-pair', availableOutgoingBitrate: 600_000 },
    a: { type: 'remote-inbound-rtp', kind: 'audio', fractionLost: 0.2 },
    v: { type: 'remote-inbound-rtp', kind: 'video', fractionLost: 0.05 },
    o: { type: 'outbound-rtp', kind: 'video', qualityLimitationReason: 'cpu' },
  }));
  assert.deepEqual(readSample(report, true),
    { loss: 0.05, available: 600_000, cpuLimited: true, bandwidthLimited: false });
  assert.deepEqual(readSample(report, false),
    { loss: 0.2, available: null, cpuLimited: false, bandwidthLimited: false });
  assert.equal(readSample(new Map(), true), null);
});

test('dropped frames are measured between two readings', () => {
  const report = (framesReceived, framesDropped) =>
    new Map([['v', { type: 'inbound-rtp', kind: 'video', framesReceived, framesDropped }]]);
  const first = readDecoding(report(100, 50));
  assert.equal(readDecoding(report(200, 50), first.counters).dropRate, 0);
  assert.equal(readDecoding(report(200, 80), first.counters).dropRate, 0.3);
  assert.equal(readDecoding(new Map(), undefined).dropRate, 0);
});

test('the image is scaled on its short side and never enlarged', () => {
  assert.equal(videoEncoding(2, { width: 1280, height: 720 }).scaleResolutionDownBy, 2);
  assert.equal(videoEncoding(2, { width: 720, height: 1280 }).scaleResolutionDownBy, 2);
  assert.equal(videoEncoding(TOP_LEVEL, { width: 320, height: 240 }).scaleResolutionDownBy, 1);
  assert.deepEqual(videoEncoding(0, {}), { active: false });
  assert.equal(videoEncoding(1, {}).maxBitrate, LEVELS[1].bitrate);
});
