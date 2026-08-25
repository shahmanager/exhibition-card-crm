'use client';

import { Camera, Check, Mic, RotateCcw, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { downscaleImage, HeldRecorder, photoLooksReadable, startSpeechRecognition, type Recording } from '@/lib/media/capture';
import { countQueuedLeads, discardQueuedLead, enqueueLead, newClientLeadId, startQueueWorker } from '@/lib/offline/queue';
import type { User } from '@/types';
import { SignOutButton } from '@/components/auth/SignOutButton';

const todayKey = () => `carddesk-leads-${new Date().toISOString().slice(0, 10)}`;

function confirmationSound() {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.18);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.2);
  } catch { /* sound is a bonus; the visual and vibration still confirm */ }
}

export default function CollectScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [transcript, setTranscript] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [queued, setQueued] = useState(0);
  const [leadsToday, setLeadsToday] = useState(0);
  const [qualityMessage, setQualityMessage] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [micHint, setMicHint] = useState(false);
  const [undoVisible, setUndoVisible] = useState(false);
  const lastSavedIdRef = useRef<string | null>(null);
  const recordingHeldRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef(new HeldRecorder());
  const stopSpeechRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
    try { setLeadsToday(Number(localStorage.getItem(todayKey()) || 0)); } catch { /* private browsing can deny storage */ }
    void fetch('/api/auth/me', { cache: 'no-store' }).then(async (response) => {
      if (response.status === 401 || response.status === 403) {
        window.location.replace('/login?next=%2Fcapture');
        return null;
      }
      return response.ok ? response.json() : null;
    }).then((data) => setUser(data?.user ?? data ?? null)).catch(() => undefined);
    void countQueuedLeads().then(setQueued);
    return startQueueWorker(setQueued);
  }, []);

  const takePhoto = async (file: File) => {
    const image = await downscaleImage(file);
    if (!(await photoLooksReadable(image))) {
      setQualityMessage(true);
      return;
    }
    setQualityMessage(false);
    setPhoto(image);
  };

  const save = async () => {
    if ((!photo && !recording) || saving) return;
    setSaving(true);
    try {
      const assets = [];
      if (photo) assets.push({ kind: 'CARD_IMAGE' as const, blob: photo, mimeType: photo.type || 'image/jpeg', bytes: photo.size });
      if (recording) assets.push({ kind: 'VOICE_NOTE' as const, blob: recording.blob, mimeType: recording.blob.type || 'audio/webm', bytes: recording.blob.size });
      const clientLeadId = newClientLeadId();
      await enqueueLead({ clientLeadId, capturedAt: new Date().toISOString(), noteTranscript: transcript || null, noteLanguage: transcript ? 'en-IN' : null, assets });
      lastSavedIdRef.current = clientLeadId;
      setUndoVisible(true);
      window.setTimeout(() => setUndoVisible(false), 10_000);
      const nextCount = leadsToday + 1;
      setLeadsToday(nextCount);
      setQueued((count) => count + 1);
      try { localStorage.setItem(todayKey(), String(nextCount)); } catch { /* counter remains visible for this session */ }
      navigator.vibrate?.(100);
      confirmationSound();
      setSaved(true);
      window.setTimeout(() => { setSaved(false); setPhoto(null); setRecording(null); setTranscript(''); }, 2000);
    } catch (error) {
      console.error('Capture was not saved.', error);
      window.alert(error instanceof Error ? error.message : 'This lead could not be saved. Please try again.');
    } finally { setSaving(false); }
  };

  const beginRecording = async () => {
    if (!micHint) {
      setMicHint(true);
      return;
    }
    try {
      await recorderRef.current.start(setSeconds, (result) => {
        stopSpeechRef.current?.();
        stopSpeechRef.current = null;
        setRecording(result);
        setSeconds(result?.seconds ?? 0);
      });
      if (!recordingHeldRef.current) recorderRef.current.stop();
      stopSpeechRef.current = startSpeechRecognition(setTranscript);
    } catch (error) {
      stopSpeechRef.current?.();
      stopSpeechRef.current = null;
      console.error('Microphone permission or recording failed.', error);
      window.alert('We could not use the microphone. You can still save a card photo.');
    }
  };

  const releaseRecording = () => { recordingHeldRef.current = false; recorderRef.current.stop(); };
  const undo = async () => {
    const clientLeadId = lastSavedIdRef.current;
    if (!clientLeadId) return;
    await discardQueuedLead(clientLeadId);
    lastSavedIdRef.current = null;
    setQueued((count) => Math.max(0, count - 1));
    setLeadsToday((count) => Math.max(0, count - 1));
    setUndoVisible(false);
  };
  const displayName = user?.name?.split(' ')[0] || 'Collector';

  if (saved) return <main className="flex min-h-screen flex-col items-center justify-center bg-success px-5 text-center text-accent-fg"><Check size={72} strokeWidth={1.5} /><h1 className="mt-6 text-title">Lead {leadsToday} saved</h1><p className="mt-2 text-body">Ready for the next visitor</p></main>;

  return <main className="min-h-screen bg-bg px-5 py-5 text-text">
    <header className="mx-auto flex max-w-xl items-center justify-between">
      <div><p className="text-card-title">{displayName} · <span className="tabular">{leadsToday}</span> leads today</p><p className="mt-1 text-label text-text-muted">COLLECT MODE</p></div>
      <div className="flex items-center gap-3"><div className="flex items-center gap-2 text-right text-label" aria-live="polite"><span className={`h-3 w-3 rounded-full ${queued ? 'bg-warm' : 'bg-success'}`} />{queued ? `${queued} waiting to send` : 'Everything sent'}</div><SignOutButton compact /></div>
    </header>

    <section className="mx-auto mt-5 flex max-w-xl flex-col items-center">
      {undoVisible && <button className="tap-target mb-2 w-full rounded-control bg-surface text-body shadow-card" onClick={() => void undo()}>UNDO</button>}
      <input ref={inputRef} className="hidden" type="file" accept="image/*" capture="environment" onChange={(event) => { const file = event.target.files?.[0]; if (file) void takePhoto(file); event.currentTarget.value = ''; }} />
      {photo ? <div className="relative w-full"><img src={URL.createObjectURL(photo)} alt="Visiting card preview" className="h-[40vh] w-full rounded-capture object-contain bg-surface-2" /><button className="absolute bottom-3 right-3 min-h-16 rounded-control bg-surface px-5 text-body text-accent shadow-card" onClick={() => inputRef.current?.click()}><RotateCcw className="mr-2 inline" size={20} />Retake</button></div> : <button className="flex h-[40vh] min-h-64 w-full flex-col items-center justify-center rounded-capture bg-accent text-accent-fg transition-transform active:scale-[0.97]" onClick={() => inputRef.current?.click()}><Camera size={56} strokeWidth={1.5} /><span className="mt-5 text-card-title">TAKE CARD PHOTO</span></button>}
      {qualityMessage && <div className="mt-4 w-full rounded-control bg-danger/12 p-5 text-center"><p className="text-card-title">Can’t read this card clearly — take the photo again?</p><button className="tap-target mt-4 rounded-control bg-danger px-6 text-body text-accent-fg" onClick={() => { setQualityMessage(false); inputRef.current?.click(); }}>Take photo again</button></div>}
      {micHint && <div className="mt-4 w-full rounded-control bg-surface p-4 text-center shadow-card"><p className="text-body">Allow the microphone so you can describe the conversation hands-free.</p><button className="tap-target mt-2 rounded-control bg-accent px-5 text-body text-accent-fg" onClick={() => { setMicHint(false); void beginRecording(); }}>Continue</button></div>}
      <button className={`tap-target mt-3 flex w-full flex-col items-center justify-center rounded-control ${recording ? 'bg-warm text-accent-fg' : 'bg-surface shadow-card'} transition-transform active:scale-[0.97]`} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); recordingHeldRef.current = true; if (!micHint) void beginRecording(); }} onPointerUp={releaseRecording} onPointerCancel={releaseRecording} aria-label="Hold to speak"><Mic size={30} /><span className="mt-1 text-card-title">{recording ? `${Math.min(90, Math.floor(seconds))}s` : 'HOLD TO SPEAK'}</span></button>
      {recording && <div className="mt-2 flex items-center gap-2 text-body"><Volume2 size={20} />Recorded {Math.round(recording.seconds)} seconds <button className="ml-2 underline" onClick={() => setRecording(null)}>Record again</button></div>}
      {transcript && <div className="mt-3 w-full rounded-control bg-surface p-4 text-body shadow-card" aria-label="Transcription">{transcript}</div>}
      <button className="tap-target mt-4 w-full rounded-control bg-success text-card-title text-accent-fg disabled:cursor-not-allowed disabled:opacity-40" disabled={!photo && !recording || saving} onClick={() => void save()}>{saving ? 'SAVING…' : 'SAVE'}</button>
    </section>
  </main>;
}
