export interface CapturedAudioClip {
  base64: string;
  mimeType: string;
  sourceType: 'loopback' | 'microphone';
  /** Timestamp (performance.now()) when recording finished, for exact offset calibration. */
  capturedAtPerfMs: number;
}

async function acquireAudioStream(): Promise<{
  stream: MediaStream;
  sourceType: 'loopback' | 'microphone';
}> {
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
 * Captures a 4-6 second audio clip (preferring Windows WASAPI system audio loopback)
 * for Audio Fingerprinting track identification & MV offset auto-calibration.
 */
export async function captureAudioClip(durationMs = 5000): Promise<CapturedAudioClip> {
  const { stream, sourceType } = await acquireAudioStream();

  const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm';

  return new Promise<CapturedAudioClip>((resolve, reject) => {
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
    let capturedAtPerfMs = performance.now();

    const cleanup = () => {
      for (const track of stream.getTracks()) {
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
