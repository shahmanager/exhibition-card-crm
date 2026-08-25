const MAX_IMAGE_EDGE = 1800;

export async function downscaleImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This phone cannot prepare the card photo.');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The card photo could not be prepared.')), 'image/jpeg', 0.82);
  });
}

/** Permissive variance-of-Laplacian check: uncertain photos are allowed through. */
export async function photoLooksReadable(file: Blob): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const width = 160;
    canvas.width = width;
    canvas.height = Math.max(1, Math.round((bitmap.height / bitmap.width) * width));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return true;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let mean = 0;
    for (let i = 0; i < data.length; i += 4) mean += (data[i] + data[i + 1] + data[i + 2]) / 3;
    mean /= data.length / 4;
    if (mean < 18 || mean > 248) return false;
    // Only reject a very low-contrast image; a false reject is worse at the booth.
    let variance = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luminance = (data[i] + data[i + 1] + data[i + 2]) / 3;
      variance += (luminance - mean) ** 2;
    }
    return variance / (data.length / 4) > 90;
  } catch {
    return true;
  }
}

export interface Recording {
  blob: Blob;
  seconds: number;
}

export class HeldRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private stopTimer: number | undefined;
  private stream: MediaStream | null = null;

  async start(onTick: (seconds: number) => void, onStop: (recording: Recording | null) => void) {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.chunks = [];
    this.startedAt = Date.now();
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(MediaRecorder.isTypeSupported);
    this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.recorder.ondataavailable = (event) => { if (event.data.size) this.chunks.push(event.data); };
    this.recorder.onstop = () => {
      const seconds = (Date.now() - this.startedAt) / 1000;
      const blob = new Blob(this.chunks, { type: this.recorder?.mimeType || 'audio/webm' });
      this.stream?.getTracks().forEach((track) => track.stop());
      this.stream = null;
      this.recorder = null;
      onStop(seconds < 1 ? null : { blob, seconds });
    };
    this.recorder.start();
    onTick(0);
    this.stopTimer = window.setInterval(() => onTick((Date.now() - this.startedAt) / 1000), 250);
    window.setTimeout(() => this.stop(), 90_000);
  }

  stop() {
    if (this.stopTimer) window.clearInterval(this.stopTimer);
    this.stopTimer = undefined;
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }
}

type SpeechRecognitionLike = new () => {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  start: () => void;
  stop: () => void;
};

export function startSpeechRecognition(onText: (text: string) => void) {
  const Recognition = (window as Window & { webkitSpeechRecognition?: SpeechRecognitionLike; SpeechRecognition?: SpeechRecognitionLike }).SpeechRecognition
    || (window as Window & { webkitSpeechRecognition?: SpeechRecognitionLike }).webkitSpeechRecognition;
  if (!Recognition) return () => undefined;
  const recognition = new Recognition();
  recognition.lang = 'en-IN';
  recognition.interimResults = true;
  recognition.continuous = true;
  recognition.onresult = (event) => onText(Array.from(event.results).map((result) => result[0].transcript).join(' '));
  try { recognition.start(); } catch { /* Another browser prompt is not allowed to block capture. */ }
  return () => { try { recognition.stop(); } catch { /* already stopped */ } };
}
