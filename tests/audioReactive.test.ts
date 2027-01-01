import { describe, expect, it } from 'vitest';
import {
  AudioEnergyAnalyzer,
  computeDemoSyntheticMetrics,
} from '../src/renderer/engine/audioReactiveEngine';

function makeSpectrum(fillValue = 0, bins = 512): Uint8Array {
  const arr = new Uint8Array(bins);
  arr.fill(fillValue);
  return arr;
}

function makeBandSpectrum(params: {
  bass?: number;
  mid?: number;
  high?: number;
  bins?: number;
}): Uint8Array {
  const arr = new Uint8Array(params.bins ?? 512);
  const bassVal = params.bass ?? 0;
  const midVal = params.mid ?? 0;
  const highVal = params.high ?? 0;

  // For fftSize=1024, sampleRate=48000 => binHz = 46.875 Hz
  for (let i = 1; i <= 4; i++) arr[i] = bassVal; // ~47–188 Hz
  for (let i = 5; i <= 85; i++) arr[i] = midVal; // ~234–3984 Hz
  for (let i = 86; i <= 256; i++) arr[i] = highVal; // ~4031–12000 Hz
  return arr;
}

describe('AudioEnergyAnalyzer', () => {
  it('decays bass, energy, and beatPulse to zero when silent or paused', () => {
    const analyzer = new AudioEnergyAnalyzer({ fftSize: 1024, sampleRate: 48000 });
    const loud = makeBandSpectrum({ bass: 210, mid: 180, high: 120 });

    let t = 0;
    for (let i = 0; i < 12; i++) {
      t += 16;
      analyzer.analyzeFrequencyFrame(loud, t, true);
    }

    const silent = makeSpectrum(0);
    let result = analyzer.analyzeFrequencyFrame(silent, t + 16, false);
    for (let i = 0; i < 120; i++) {
      t += 20;
      result = analyzer.analyzeFrequencyFrame(silent, t, false);
    }

    expect(result.bass).toBe(0);
    expect(result.energy).toBe(0);
    expect(result.beatPulse).toBe(0);
    expect(result.isHighEnergy).toBe(false);
  });

  it('produces strong bass and beatPulse on low-frequency hits vs high-frequency-only bins', () => {
    const bassAnalyzer = new AudioEnergyAnalyzer({ fftSize: 1024, sampleRate: 48000 });
    const highAnalyzer = new AudioEnergyAnalyzer({ fftSize: 1024, sampleRate: 48000 });

    const silence = makeSpectrum(0);
    bassAnalyzer.analyzeFrequencyFrame(silence, 0, true);
    highAnalyzer.analyzeFrequencyFrame(silence, 0, true);

    const bassHit = bassAnalyzer.analyzeFrequencyFrame(
      makeBandSpectrum({ bass: 230, mid: 30, high: 10 }),
      20,
      true,
    );
    const highOnly = highAnalyzer.analyzeFrequencyFrame(
      makeBandSpectrum({ bass: 0, mid: 0, high: 230 }),
      20,
      true,
    );

    expect(bassHit.bass).toBeGreaterThan(0.25);
    expect(bassHit.beatPulse).toBeGreaterThan(0.5);
    expect(highOnly.bass).toBe(0);
    expect(highOnly.beatPulse).toBe(0);
    expect(bassHit.bass).toBeGreaterThan(highOnly.bass);
  });

  it('normalizes moderate and loud volumes comparably while gating near-zero noise floor', () => {
    const moderateAnalyzer = new AudioEnergyAnalyzer({ fftSize: 1024, sampleRate: 48000 });
    const loudAnalyzer = new AudioEnergyAnalyzer({ fftSize: 1024, sampleRate: 48000 });
    const noiseAnalyzer = new AudioEnergyAnalyzer({ fftSize: 1024, sampleRate: 48000 });

    const moderate = makeBandSpectrum({ bass: 110, mid: 100, high: 80 });
    const loud = makeBandSpectrum({ bass: 220, mid: 200, high: 160 });
    const noiseFloor = makeSpectrum(2);

    let t = 0;
    let modRes = moderateAnalyzer.analyzeFrequencyFrame(moderate, t, true);
    let loudRes = loudAnalyzer.analyzeFrequencyFrame(loud, t, true);
    let noiseRes = noiseAnalyzer.analyzeFrequencyFrame(noiseFloor, t, true);

    for (let i = 0; i < 60; i++) {
      t += 20;
      modRes = moderateAnalyzer.analyzeFrequencyFrame(moderate, t, true);
      loudRes = loudAnalyzer.analyzeFrequencyFrame(loud, t, true);
      noiseRes = noiseAnalyzer.analyzeFrequencyFrame(noiseFloor, t, true);
    }

    expect(noiseRes.bass).toBe(0);
    expect(noiseRes.energy).toBe(0);
    expect(Math.abs(modRes.energy - loudRes.energy)).toBeLessThan(0.1);
  });

  it('detects chorus transitions with hysteresis and minimum hold window', () => {
    const analyzer = new AudioEnergyAnalyzer({ fftSize: 1024, sampleRate: 48000 });
    const calmVerse = makeBandSpectrum({ bass: 20, mid: 18, high: 10 });
    const chorus = makeBandSpectrum({ bass: 230, mid: 205, high: 160 });

    let t = 0;
    let metrics = analyzer.analyzeFrequencyFrame(calmVerse, t, true);

    // Sustained calm verse stays low-energy
    for (let i = 0; i < 150; i++) {
      t += 20;
      metrics = analyzer.analyzeFrequencyFrame(calmVerse, t, true);
    }
    expect(metrics.isHighEnergy).toBe(false);

    // Sustained chorus flips isHighEnergy to true
    let enteredAtMs = -1;
    for (let i = 0; i < 100; i++) {
      t += 20;
      metrics = analyzer.analyzeFrequencyFrame(chorus, t, true);
      if (metrics.isHighEnergy && enteredAtMs < 0) {
        enteredAtMs = t;
      }
    }
    expect(metrics.isHighEnergy).toBe(true);
    expect(enteredAtMs).toBeGreaterThan(0);

    // Brief 100ms dip right after entering (within 1200ms hold window) stays true
    for (let i = 0; i < 5; i++) {
      t += 20;
      metrics = analyzer.analyzeFrequencyFrame(calmVerse, t, true);
    }
    expect(metrics.isHighEnergy).toBe(true);

    // Sustained drop back to calm verse well past the 1200ms hold flips back to false
    for (let i = 0; i < 200; i++) {
      t += 20;
      metrics = analyzer.analyzeFrequencyFrame(calmVerse, t, true);
    }
    expect(metrics.isHighEnergy).toBe(false);
  });
});

describe('computeDemoSyntheticMetrics', () => {
  it('returns zero when paused and high energy during chorus window', () => {
    expect(computeDemoSyntheticMetrics(22_000, false)).toEqual({
      bass: 0,
      energy: 0,
      isHighEnergy: false,
      beatPulse: 0,
    });

    const verse = computeDemoSyntheticMetrics(5_000, true);
    const chorus = computeDemoSyntheticMetrics(22_000, true);
    expect(verse.isHighEnergy).toBe(false);
    expect(chorus.isHighEnergy).toBe(true);
    expect(chorus.energy).toBeGreaterThan(verse.energy);
  });
});
