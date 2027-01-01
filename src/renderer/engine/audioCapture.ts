export interface CapturedAudioClip {
  base64: string;
  mimeType: string;
  sourceType: 'loopback' | 'microphone';
  /** Timestamp (performance.now()) when recording finished, for exact offset calibration. */
  capturedAtPerfMs: number;
}

export interface SharedAudioStreamHandle {
  stream: MediaStream;
  sourceType: 'loopback' | 'microphone';
}

let cachedStreamHandle: SharedAudioStreamHandle | null = null;
let inFlightAcquire: Promise<SharedAudioStreamHandle> | null = null;

function isStreamLive(handle: SharedAudioStreamHandle | null): handle is SharedAudioStreamHandle {
  if (!handle) return false;
  return handle.stream.active && handle.stream.getAudioTracks().some((t) => t.readyState === 'live');
}

async function acquireAudioStream(): Promise<SharedAudioStreamHandle> {
  // 1. Prefer silent Windows WASAPI System Audio Loopback (works with headphones!)
  if (navigator.mediaDevices?.getDisplayMedia) {
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      // Immediately release the dummy screen video track; keep only the digital loopback audio track
      for (const videoTrack of displayStream.getVideoTracks()) {
        videoTrack.stop();
      }
      const audioTracks = displayStream.getAudioTracks();
      if (audioTracks.length > 0) {
        return {
          stream: new MediaStream(audioTracks),
          sourceType: 'loopback',
        };
      }
    } catch {
      // Fall through to microphone fallback
    }
  }

  // 2. Fallback to microphone / default audio input
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('此環境不支援系統音訊擷取或麥克風 API');
  }

  const micStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  return { stream: micStream, sourceType: 'microphone' };
}

/**
 * Returns a shared live audio stream (preferring Windows WASAPI system audio loopback)
 * so both the continuous 60fps Web Audio AnalyserNode and on-demand fingerprinting
 * reuse the same OS capture session without tearing each other down.
 */
export async function getSharedAudioStream(): Promise<SharedAudioStreamHandle> {
  if (isStreamLive(cachedStreamHandle)) {
    return cachedStreamHandle;
  }
  if (inFlightAcquire) {
    return inFlightAcquire;
  }

  inFlightAcquire = acquireAudioStream()
    .then((handle) => {
      cachedStreamHandle = handle;
      for (const track of handle.stream.getAudioTracks()) {
        track.addEventListener(
          'ended',
          () => {
            if (cachedStreamHandle?.stream === handle.stream) {
              cachedStreamHandle = null;
            }
          },
          { once: true },
        );
      }
      return handle;
    })
    .finally(() => {
      inFlightAcquire = null;
    });

  return inFlightAcquire;
}

/**
 * Releases the shared live audio stream and stops all underlying tracks.
 */
export function releaseSharedAudioStream(): void {
  if (!cachedStreamHandle) return;
  for (const track of cachedStreamHandle.stream.getTracks()) {
    track.stop();
  }
  cachedStreamHandle = null;
}

/**
 * Captures a 4-6 second audio clip (preferring Windows WASAPI system audio loopback)
 * for Audio Fingerprinting track identification & MV offset auto-calibration.
 * Uses a cloned stream so stopping the recorder never kills the shared 60fps analyzer stream.
 */
export async function captureAudioClip(durationMs = 5000): Promise<CapturedAudioClip> {
  const { stream, sourceType } = await getSharedAudioStream();
  const recordingStream = stream.clone();

  const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm';

  return new Promise<CapturedAudioClip>((resolve, reject) => {
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(recordingStream, { mimeType: preferredMime });
    let capturedAtPerfMs = performance.now();

    const cleanup = () => {
      for (const track of recordingStream.getTracks()) {
        track.stop();
      }
    };

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      cleanup();
      reject(new Error('錄製系統音訊樣本時發生錯誤'));
    };

    recorder.onstop = () => {
      capturedAtPerfMs = performance.now();
      cleanup();
      const blob = new Blob(chunks, { type: preferredMime });
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        resolve({
          base64: result,
          mimeType: preferredMime,
          sourceType,
          capturedAtPerfMs,
        });
      };
      reader.onerror = () => reject(new Error('音訊編碼失敗'));
      reader.readAsDataURL(blob);
    };

    recorder.start();
    window.setTimeout(() => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }, Math.max(3000, Math.min(8000, durationMs)));
  });
}
