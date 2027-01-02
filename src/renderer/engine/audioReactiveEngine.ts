import { ZERO_AUDIO_METRICS, type AudioReactiveMetrics } from '../../shared/types';
import { getSharedAudioStream } from './audioCapture';

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function emaAlpha(dtMs: number, tauMs: number): number {
  return 1 - Math.exp(-dtMs / tauMs);
}

function bandRms(freqBins: Uint8Array, startBin: number, endBin: number): number {
  const safeStart = Math.max(0, Math.min(freqBins.length - 1, startBin));
  const safeEnd = Math.max(safeStart, Math.min(freqBins.length - 1, endBin));
  let sumSq = 0;
  let count = 0;
  for (let i = safeStart; i <= safeEnd; i++) {
    const v = freqBins[i] / 255;
    sumSq += v * v;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

export interface AudioEnergyAnalyzerOptions {
  fftSize?: number;
  sampleRate?: number;
}

/**
 * Pure, deterministic DSP analyzer converting FFT frequency bins into
 * smoothed bass, perceptual energy, beat onset pulse, and adaptive chorus state.
 * Contains zero DOM or Web Audio globals so it can be unit-tested directly in Node.
 */
export class AudioEnergyAnalyzer {
  private readonly binHz: number;
  private lastFrameMs: number | null = null;
  private rollingPeak = 0.25;
  private rollingBassPeak = 0.28;
  private rollingVocalPeak = 0.22;
  private smoothedBass = 0;
  private smoothedEnergy = 0;
  private smoothedMelodyPitch = 0;
  private smoothedBrightness = 0;
  private smoothedVocalEnergy = 0;
  private prevNormBass = 0;
  private beatPulse = 0;
  private lastBeatMs = -Infinity;
  private shortTermEnergy = 0;
  private longTermBaseline = 0.42;
  private isHighEnergy = false;
  private highEnergyEnteredAtMs = -Infinity;

  constructor(options: AudioEnergyAnalyzerOptions = {}) {
    const fftSize = options.fftSize ?? 1024;
    const sampleRate = options.sampleRate ?? 48000;
    this.binHz = sampleRate / fftSize;
  }

  analyzeFrequencyFrame(
    freqBins: Uint8Array,
    nowMs: number,
    isPlaying = true,
  ): AudioReactiveMetrics {
    const dtMs =
      this.lastFrameMs === null ? 16.67 : Math.max(1, Math.min(250, nowMs - this.lastFrameMs));
    this.lastFrameMs = nowMs;

    if (!isPlaying || freqBins.length === 0) {
      const decay = 1 - emaAlpha(dtMs, 150);
      this.smoothedBass *= decay;
      this.smoothedEnergy *= decay;
      this.beatPulse *= decay;
      this.smoothedMelodyPitch *= decay;
      this.smoothedBrightness *= decay;
      this.smoothedVocalEnergy *= decay;
      this.shortTermEnergy *= decay;
      this.prevNormBass = 0;
      this.isHighEnergy = false;

      if (this.smoothedBass < 0.005) this.smoothedBass = 0;
      if (this.smoothedEnergy < 0.005) this.smoothedEnergy = 0;
      if (this.beatPulse < 0.005) this.beatPulse = 0;
      if (this.smoothedMelodyPitch < 0.005) this.smoothedMelodyPitch = 0;
      if (this.smoothedBrightness < 0.005) this.smoothedBrightness = 0;
      if (this.smoothedVocalEnergy < 0.005) this.smoothedVocalEnergy = 0;

      return {
        bass: clamp01(this.smoothedBass),
        energy: clamp01(this.smoothedEnergy),
        isHighEnergy: false,
        beatPulse: clamp01(this.beatPulse),
        melodyPitch: clamp01(this.smoothedMelodyPitch),
        brightness: clamp01(this.smoothedBrightness),
        vocalEnergy: clamp01(this.smoothedVocalEnergy),
      };
    }

    const maxIdx = freqBins.length - 1;
    const bassEnd = Math.min(maxIdx, Math.max(2, Math.round(180 / this.binHz)));
    const midStart = Math.min(maxIdx, bassEnd + 1);
    const midEnd = Math.min(maxIdx, Math.max(midStart + 1, Math.round(4000 / this.binHz)));
    const highStart = Math.min(maxIdx, midEnd + 1);
    const highEnd = Math.min(maxIdx, Math.max(highStart, Math.round(12000 / this.binHz)));

    const rawBass = bandRms(freqBins, Math.min(1, maxIdx), bassEnd);
    const rawMid = bandRms(freqBins, midStart, midEnd);
    const rawHigh = bandRms(freqBins, highStart, highEnd);
    const rawOverall = 0.45 * rawBass + 0.4 * rawMid + 0.15 * rawHigh;

    const isSilent = rawOverall < 0.012 && rawBass < 0.015;

    // Adaptive rolling peaks normalize both quiet and loud system volumes without amplifying silence
    this.rollingPeak = Math.max(0.15, this.rollingPeak * Math.exp(-dtMs / 6000), rawOverall);
    this.rollingBassPeak = Math.max(
      0.18,
      this.rollingBassPeak * Math.exp(-dtMs / 6000),
      rawBass,
    );

    const normBass = isSilent ? 0 : clamp01(rawBass / this.rollingBassPeak);
    const normEnergy = isSilent ? 0 : clamp01(rawOverall / this.rollingPeak);

    // Asymmetric attack/release envelopes for snappy hits and silky fades
    const bassTau = normBass > this.smoothedBass ? 35 : 160;
    const energyTau = normEnergy > this.smoothedEnergy ? 90 : 280;
    this.smoothedBass += (normBass - this.smoothedBass) * emaAlpha(dtMs, bassTau);
    this.smoothedEnergy += (normEnergy - this.smoothedEnergy) * emaAlpha(dtMs, energyTau);

    // Beat onset detection on low-frequency positive flux
    const bassFlux = Math.max(0, normBass - this.prevNormBass);
    this.prevNormBass = normBass;
    this.beatPulse *= Math.exp(-dtMs / 140);
    if (!isSilent && bassFlux > 0.16 && nowMs - this.lastBeatMs >= 180) {
      this.beatPulse = Math.min(1, Math.max(this.beatPulse, bassFlux * 1.65));
      this.lastBeatMs = nowMs;
    }

    // Adaptive chorus / high-energy detector with hysteresis and minimum hold window
    if (rawOverall >= 0.012) {
      this.shortTermEnergy +=
        (normEnergy - this.shortTermEnergy) * emaAlpha(dtMs, 600);
      this.longTermBaseline +=
        (normEnergy - this.longTermBaseline) * emaAlpha(dtMs, 8000);
    } else {
      this.shortTermEnergy *= Math.exp(-dtMs / 600);
    }

    const enterThreshold = Math.max(0.56, this.longTermBaseline * 1.22);
    const exitThreshold = Math.min(0.48, this.longTermBaseline * 1.05);

    if (!this.isHighEnergy) {
      if (rawOverall > 0.025 && this.shortTermEnergy > enterThreshold) {
        this.isHighEnergy = true;
        this.highEnergyEnteredAtMs = nowMs;
      }
    } else if (
      rawOverall < 0.015 ||
      (nowMs - this.highEnergyEnteredAtMs >= 1200 && this.shortTermEnergy < exitThreshold)
    ) {
      this.isHighEnergy = false;
    }

    if (this.smoothedBass < 0.005) this.smoothedBass = 0;
    if (this.smoothedEnergy < 0.005) this.smoothedEnergy = 0;
    if (this.beatPulse < 0.005) this.beatPulse = 0;

    // 1. Vocal / Lead Mid-Band presence (300–3500 Hz)
    const vocalStart = Math.min(maxIdx, Math.max(1, Math.round(300 / this.binHz)));
    const vocalEnd = Math.min(maxIdx, Math.max(vocalStart, Math.round(3500 / this.binHz)));
    const rawVocal = bandRms(freqBins, vocalStart, vocalEnd);
    this.rollingVocalPeak = Math.max(
      0.14,
      this.rollingVocalPeak * Math.exp(-dtMs / 6000),
      rawVocal,
    );
    const normVocal = isSilent ? 0 : clamp01(rawVocal / this.rollingVocalPeak);
    const vocalTau = normVocal > this.smoothedVocalEnergy ? 55 : 200;
    this.smoothedVocalEnergy +=
      (normVocal - this.smoothedVocalEnergy) * emaAlpha(dtMs, vocalTau);

    // 2. Melodic Pitch tracker (200–2600 Hz peak with high-shelf perceptual salience & parabolic interpolation)
    const pitchStart = Math.min(maxIdx, Math.max(1, Math.round(200 / this.binHz)));
    const pitchEnd = Math.min(maxIdx, Math.max(pitchStart, Math.round(2600 / this.binHz)));
    let peakIdx = pitchStart;
    let peakMag = 0;
    let bestSalience = 0;
    for (let i = pitchStart; i <= pitchEnd; i++) {
      const mag = freqBins[i] / 255;
      if (mag > 0.045) {
        const freqHz = i * this.binHz;
        const salience = mag * Math.pow(Math.max(1, freqHz / 200), 0.65);
        if (salience > bestSalience) {
          bestSalience = salience;
          peakMag = mag;
          peakIdx = i;
        }
      }
    }
    if (!isSilent && peakMag > 0.045) {
      const left = (freqBins[peakIdx - 1] ?? 0) / 255;
      const center = peakMag;
      const right = (freqBins[peakIdx + 1] ?? 0) / 255;
      const denom = left - 2 * center + right;
      const delta =
        Math.abs(denom) > 1e-6
          ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / denom))
          : 0;
      const peakHz = Math.max(200, Math.min(2600, (peakIdx + delta) * this.binHz));
      const rawPitch = clamp01(
        (Math.log2(peakHz) - Math.log2(200)) / (Math.log2(2600) - Math.log2(200)),
      );
      this.smoothedMelodyPitch += (rawPitch - this.smoothedMelodyPitch) * emaAlpha(dtMs, 75);
    } else {
      this.smoothedMelodyPitch += (0 - this.smoothedMelodyPitch) * emaAlpha(dtMs, 260);
    }

    // 3. Spectral Centroid / Timbre Brightness (100–10000 Hz)
    const brightStart = Math.min(maxIdx, Math.max(1, Math.round(100 / this.binHz)));
    const brightEnd = Math.min(maxIdx, Math.max(brightStart, Math.round(10000 / this.binHz)));
    let weightedFreqSum = 0;
    let weightSum = 0;
    for (let i = brightStart; i <= brightEnd; i++) {
      const mag = freqBins[i] / 255;
      if (mag > 0) {
        weightedFreqSum += i * this.binHz * mag;
        weightSum += mag;
      }
    }
    if (!isSilent && weightSum > 0.02) {
      const centroidHz = Math.max(100, Math.min(10000, weightedFreqSum / weightSum));
      const rawBrightness = clamp01(
        (Math.log2(centroidHz) - Math.log2(100)) / (Math.log2(10000) - Math.log2(100)),
      );
      this.smoothedBrightness +=
        (rawBrightness - this.smoothedBrightness) * emaAlpha(dtMs, 140);
    } else {
      this.smoothedBrightness += (0 - this.smoothedBrightness) * emaAlpha(dtMs, 260);
    }

    if (this.smoothedMelodyPitch < 0.005) this.smoothedMelodyPitch = 0;
    if (this.smoothedBrightness < 0.005) this.smoothedBrightness = 0;
    if (this.smoothedVocalEnergy < 0.005) this.smoothedVocalEnergy = 0;

    return {
      bass: clamp01(this.smoothedBass),
      energy: clamp01(this.smoothedEnergy),
      isHighEnergy: this.isHighEnergy,
      beatPulse: clamp01(this.beatPulse),
      melodyPitch: clamp01(this.smoothedMelodyPitch),
      brightness: clamp01(this.smoothedBrightness),
      vocalEnergy: clamp01(this.smoothedVocalEnergy),
    };
  }

  reset(): void {
    this.lastFrameMs = null;
    this.rollingPeak = 0.25;
    this.rollingBassPeak = 0.28;
    this.rollingVocalPeak = 0.22;
    this.smoothedBass = 0;
    this.smoothedEnergy = 0;
    this.smoothedMelodyPitch = 0;
    this.smoothedBrightness = 0;
    this.smoothedVocalEnergy = 0;
    this.prevNormBass = 0;
    this.beatPulse = 0;
    this.lastBeatMs = -Infinity;
    this.shortTermEnergy = 0;
    this.longTermBaseline = 0.42;
    this.isHighEnergy = false;
    this.highEnergyEnteredAtMs = -Infinity;
  }
}

/**
 * Generates realistic synthetic audio-reactive metrics strictly for Demo mode
 * when no live system audio loopback signal is present.
 */
export function computeDemoSyntheticMetrics(
  currentTimeMs: number,
  isPlaying: boolean,
): AudioReactiveMetrics {
  if (!isPlaying) {
    return ZERO_AUDIO_METRICS;
  }

  const bpm = 122;
  const beatPeriodMs = 60_000 / bpm;
  const beatPhase = ((currentTimeMs % beatPeriodMs) + beatPeriodMs) % beatPeriodMs;
  const beatNorm = beatPhase / beatPeriodMs;

  const isChorus = currentTimeMs >= 17_000 && currentTimeMs <= 38_000;
  const kickEnvelope = Math.exp(-beatNorm * (isChorus ? 4.2 : 5.5));
  const swell = 0.5 + 0.5 * Math.sin((currentTimeMs / 4000) * Math.PI * 2);

  const bass = clamp01((isChorus ? 0.48 : 0.22) + kickEnvelope * (isChorus ? 0.48 : 0.34));
  const energy = clamp01((isChorus ? 0.68 : 0.32) + swell * 0.14 + kickEnvelope * 0.12);
  const beatPulse = clamp01(kickEnvelope * (isChorus ? 0.95 : 0.55));
  const phraseContour =
    0.5 +
    0.24 * Math.sin((currentTimeMs / 2100) * Math.PI * 2) +
    0.16 * Math.sin((currentTimeMs / 850) * Math.PI * 2 + 0.65) +
    0.1 * Math.cos((currentTimeMs / 4900) * Math.PI * 2);
  const melodyPitch = clamp01(0.12 + clamp01(phraseContour) * (isChorus ? 0.82 : 0.72));
  const brightness = clamp01(
    (isChorus ? 0.58 : 0.35) + swell * (isChorus ? 0.24 : 0.15) + kickEnvelope * 0.06,
  );
  const vocalEnergy = clamp01(
    (isChorus ? 0.62 : 0.3) + 0.22 * Math.sin((currentTimeMs / 3400) * Math.PI * 2 + 0.4) + 0.08,
  );

  return {
    bass,
    energy,
    isHighEnergy: isChorus,
    beatPulse,
    melodyPitch,
    brightness,
    vocalEnergy,
  };
}

export interface ReactiveSampleContext {
  isPlaying: boolean;
  demoEnabled: boolean;
  currentTimeMs: number;
}

/**
 * Continuous 60fps Web Audio API reactive engine powered by the shared WASAPI loopback stream.
 * Connects: MediaStreamAudioSourceNode -> AnalyserNode -> GainNode(0) -> destination.
 * The zero-gain sink keeps Chromium pulling audio frames without producing speaker feedback.
 */
export class WebAudioReactiveEngine {
  private readonly fftSize = 2048;
  private readonly retryCooldownMs = 4000;

  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private silentGain: GainNode | null = null;
  private freqBuffer: Uint8Array<ArrayBuffer> | null = null;
  private analyzer = new AudioEnergyAnalyzer({ fftSize: this.fftSize, sampleRate: 48000 });

  private connected = false;
  private starting = false;
  private lastAttemptMs = -Infinity;

  async start(): Promise<void> {
    if (this.connected || this.starting) return;
    if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;

    const now = performance.now();
    if (now - this.lastAttemptMs < this.retryCooldownMs) return;
    this.lastAttemptMs = now;
    this.starting = true;

    try {
      const { stream } = await getSharedAudioStream();

      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioContext();
      }
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }

      this.disconnectNodes();

      const source = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = this.fftSize;
      analyser.smoothingTimeConstant = 0.65;

      // Silent sink (gain = 0) prevents WASAPI loopback feedback while keeping the audio graph active
      const silentGain = this.audioCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(analyser);
      analyser.connect(silentGain);
      silentGain.connect(this.audioCtx.destination);

      this.sourceNode = source;
      this.analyser = analyser;
      this.silentGain = silentGain;
      this.freqBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.analyzer = new AudioEnergyAnalyzer({
        fftSize: this.fftSize,
        sampleRate: this.audioCtx.sampleRate || 48000,
      });
      this.connected = true;

      for (const track of stream.getAudioTracks()) {
        track.addEventListener(
          'ended',
          () => {
            this.connected = false;
            this.disconnectNodes();
            this.analyzer.reset();
          },
          { once: true },
        );
      }
    } catch {
      this.connected = false;
    } finally {
      this.starting = false;
    }
  }

  sample(nowPerfMs: number, context: ReactiveSampleContext): AudioReactiveMetrics {
    if (!this.connected && context.isPlaying && !context.demoEnabled) {
      void this.start();
    }

    let liveMetrics: AudioReactiveMetrics = ZERO_AUDIO_METRICS;
    if (this.connected && this.analyser && this.freqBuffer) {
      if (this.audioCtx?.state === 'suspended' && context.isPlaying) {
        void this.audioCtx.resume().catch(() => {});
      }
      this.analyser.getByteFrequencyData(this.freqBuffer);
      liveMetrics = this.analyzer.analyzeFrequencyFrame(
        this.freqBuffer,
        nowPerfMs,
        context.isPlaying,
      );
    }

    if (context.demoEnabled && liveMetrics.energy < 0.02 && liveMetrics.bass < 0.02) {
      return computeDemoSyntheticMetrics(context.currentTimeMs, context.isPlaying);
    }

    return liveMetrics;
  }

  stop(): void {
    this.connected = false;
    this.disconnectNodes();
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    this.freqBuffer = null;
    this.analyzer.reset();
  }

  private disconnectNodes(): void {
    try {
      this.sourceNode?.disconnect();
      this.analyser?.disconnect();
      this.silentGain?.disconnect();
    } catch {
      // Ignore disconnect errors on already-torn-down nodes
    }
    this.sourceNode = null;
    this.analyser = null;
    this.silentGain = null;
  }
}
