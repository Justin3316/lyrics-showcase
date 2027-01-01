export interface CapturedAudioClip {
  base64: string;
  mimeType: string;
}

/**
 * Captures a 4-6 second audio clip for the Audio Fingerprinting Fallback pipeline.
 * Uses microphone / default audio input via Web MediaRecorder.
 */
export async function captureAudioClip(durationMs = 5000): Promise<CapturedAudioClip> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('此環境不支援音訊擷取 API');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });

  const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm';

  return new Promise<CapturedAudioClip>((resolve, reject) => {
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: preferredMime });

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
      reject(new Error('錄製音訊樣本時發生錯誤'));
    };

    recorder.onstop = () => {
      cleanup();
      const blob = new Blob(chunks, { type: preferredMime });
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        resolve({
          base64: result,
          mimeType: preferredMime,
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
