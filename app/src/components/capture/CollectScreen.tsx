'use client';

import { Camera, Check, Images, Mic, Square, Trash2, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { downscaleImage, HeldRecorder, photoLooksReadable, startSpeechRecognition, type Recording } from '@/lib/media/capture';
import { groupCaptureAssets } from '@/lib/media/batch';
import { countQueuedLeads, discardQueuedLead, drainQueue, enqueueLead, newClientLeadId, startQueueWorker, type QueuedAsset } from '@/lib/offline/queue';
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
  const [photos, setPhotos] = useState<Blob[]>([]);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [recordingActive, setRecordingActive] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [queued, setQueued] = useState(0);
  const [leadsToday, setLeadsToday] = useState(0);
  const [qualityMessage, setQualityMessage] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [undoVisible, setUndoVisible] = useState(false);
  const lastSavedIdsRef = useRef<string[]>([]);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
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

  const preparePhoto = async (file: File) => {
    const image = await downscaleImage(file);
    if (!(await photoLooksReadable(image))) {
      setQualityMessage(true);
      return null;
    }
    setQualityMessage(false);
    return image;
  };

  const takePhoto = async (file: File) => {
    const image = await preparePhoto(file);
    if (image) setPhotos([image]);
  };

  const choosePhotos = async (files: FileList) => {
    setStatusMessage('Preparing photos…');
    const prepared: Blob[] = [];
    for (const file of Array.from(files).slice(0, 30)) {
      const photo = await preparePhoto(file);
      if (photo) prepared.push(photo);
    }
    if (prepared.length) {
      setPhotos(prepared);
      if (prepared.length > 1) {
        setRecording(null);
        setTranscript('');
        setStatusMessage(`${prepared.length} cards ready. Each photo will become one CRM lead.`);
      } else setStatusMessage('1 card ready.');
    } else setStatusMessage('No readable photos were selected.');
  };

  const save = async () => {
    if ((!photos.length && !recording) || saving || recordingActive) return;
    setSaving(true);
    try {
      const cardAssets: QueuedAsset[] = photos.map((photo) => ({
        kind: 'CARD_IMAGE', blob: photo, mimeType: photo.type || 'image/jpeg', bytes: photo.size,
      }));
      const voiceAsset: QueuedAsset | null = recording ? {
        kind: 'VOICE_NOTE', blob: recording.blob,
        mimeType: recording.blob.type || 'audio/webm', bytes: recording.blob.size,
      } : null;
      const captures = groupCaptureAssets(cardAssets, voiceAsset);
      const clientLeadIds: string[] = [];
      for (const assets of captures) {
        const clientLeadId = newClientLeadId();
        clientLeadIds.push(clientLeadId);
        const singleConversation = captures.length === 1;
        await enqueueLead({
          clientLeadId,
          capturedAt: new Date().toISOString(),
          noteTranscript: singleConversation && transcript ? transcript : null,
          noteLanguage: singleConversation && transcript ? 'en-IN' : null,
          assets,
        });
      }
      lastSavedIdsRef.current = clientLeadIds;
      const remaining = await drainQueue(8_000);
      setQueued(remaining);
      setUndoVisible(remaining > 0);
      if (remaining > 0) window.setTimeout(() => setUndoVisible(false), 10_000);
      setStatusMessage(remaining ? `${remaining} saved on this device and waiting to sync.` : `${captures.length} saved to the CRM.`);
      const nextCount = leadsToday + captures.length;
      setLeadsToday(nextCount);
      try { localStorage.setItem(todayKey(), String(nextCount)); } catch { /* counter remains visible for this session */ }
      navigator.vibrate?.(100);
      confirmationSound();
      setSaved(true);
      window.setTimeout(() => { setSaved(false); setPhotos([]); setRecording(null); setTranscript(''); setStatusMessage(''); }, 2200);
    } catch (error) {
      console.error('Capture was not saved.', error);
      window.alert(error instanceof Error ? error.message : 'This lead could not be saved. Please try again.');
    } finally { setSaving(false); }
  };

  const beginRecording = async () => {
    if (photos.length > 1) return;
    try {
      setRecording(null);
      setTranscript('');
      await recorderRef.current.start(setSeconds, (result) => {
        stopSpeechRef.current?.();
        stopSpeechRef.current = null;
        setRecording(result);
        setSeconds(result?.seconds ?? 0);
        setRecordingActive(false);
      });
      setRecordingActive(true);
      stopSpeechRef.current = startSpeechRecognition(setTranscript);
    } catch (error) {
      stopSpeechRef.current?.();
      stopSpeechRef.current = null;
      setRecordingActive(false);
      console.error('Microphone permission or recording failed.', error);
      window.alert('We could not use the microphone. You can still save a card photo.');
    }
  };

  const stopRecording = () => {
    stopSpeechRef.current?.();
    stopSpeechRef.current = null;
    recorderRef.current.stop();
  };
  const undo = async () => {
    const clientLeadIds = lastSavedIdsRef.current;
    if (!clientLeadIds.length) return;
    await Promise.all(clientLeadIds.map(discardQueuedLead));
    lastSavedIdsRef.current = [];
    const remaining = await countQueuedLeads();
    setQueued(remaining);
    setLeadsToday((count) => Math.max(0, count - clientLeadIds.length));
    setUndoVisible(false);
  };
  const displayName = user?.name?.split(' ')[0] || 'Collector';

  if (saved) return <main className="flex min-h-screen flex-col items-center justify-center bg-success px-5 text-center text-accent-fg"><Check size={72} strokeWidth={1.5} /><h1 className="mt-6 text-title">Capture saved</h1><p className="mt-2 text-body">{statusMessage}</p></main>;

  return <main className="min-h-screen bg-bg px-5 py-5 text-text">
    <header className="mx-auto flex max-w-xl items-center justify-between">
      <div><p className="text-card-title">{displayName} · <span className="tabular">{leadsToday}</span> leads today</p><p className="mt-1 text-label text-text-muted">COLLECT MODE</p></div>
      <div className="flex items-center gap-3"><div className="flex items-center gap-2 text-right text-label" aria-live="polite"><span className={`h-3 w-3 rounded-full ${queued ? 'bg-warm' : 'bg-success'}`} />{queued ? `${queued} waiting to send` : 'Everything sent'}</div><SignOutButton compact /></div>
    </header>

    <section className="mx-auto mt-5 flex max-w-xl flex-col items-center">
      {undoVisible && <button className="tap-target mb-2 w-full rounded-control bg-surface text-body shadow-card" onClick={() => void undo()}>UNDO</button>}
      <input ref={cameraInputRef} className="hidden" type="file" accept="image/*" capture="environment" onChange={(event) => { const file = event.target.files?.[0]; if (file) void takePhoto(file); event.currentTarget.value = ''; }} />
      <input ref={galleryInputRef} className="hidden" type="file" accept="image/*" multiple onChange={(event) => { const files = event.target.files; if (files?.length) void choosePhotos(files); event.currentTarget.value = ''; }} />
      {photos.length ? <div className="relative w-full"><img src={URL.createObjectURL(photos[0])} alt="Visiting card preview" className="h-[40vh] w-full rounded-capture object-contain bg-surface-2" /><div className="absolute bottom-3 left-3 rounded-control bg-text/80 px-4 py-3 text-body text-white">{photos.length} {photos.length === 1 ? 'card' : 'cards'} ready</div><button className="absolute bottom-3 right-3 min-h-14 rounded-control bg-surface px-4 text-body text-danger shadow-card" onClick={() => setPhotos([])}><Trash2 className="mr-2 inline" size={20} />Clear</button></div> : <button className="flex h-[34vh] min-h-56 w-full flex-col items-center justify-center rounded-capture bg-accent text-accent-fg transition-transform active:scale-[0.97]" onClick={() => cameraInputRef.current?.click()}><Camera size={56} strokeWidth={1.5} /><span className="mt-5 text-card-title">TAKE CARD PHOTO</span></button>}
      <div className="mt-3 grid w-full grid-cols-2 gap-3"><button className="tap-target rounded-control bg-surface text-body shadow-card" onClick={() => cameraInputRef.current?.click()}><Camera className="mr-2 inline" size={21} />TAKE PHOTO</button><button className="tap-target rounded-control bg-surface text-body shadow-card" onClick={() => galleryInputRef.current?.click()}><Images className="mr-2 inline" size={21} />CHOOSE PHOTOS</button></div>
      {qualityMessage && <div className="mt-4 w-full rounded-control bg-danger/12 p-5 text-center"><p className="text-card-title">One photo could not be read clearly. Try that card again.</p></div>}
      <button className={`tap-target mt-3 flex w-full flex-col items-center justify-center rounded-control ${recordingActive ? 'bg-danger text-accent-fg' : 'bg-surface shadow-card'} transition-transform active:scale-[0.97] disabled:opacity-40`} disabled={photos.length > 1} onClick={() => recordingActive ? stopRecording() : void beginRecording()} aria-label={recordingActive ? 'Stop recording' : 'Start voice note'}>{recordingActive ? <Square size={28} fill="currentColor" /> : <Mic size={30} />}<span className="mt-1 text-card-title">{recordingActive ? `STOP RECORDING · ${Math.min(90, Math.floor(seconds))}s` : 'START VOICE NOTE'}</span></button>
      {photos.length > 1 && <p className="mt-2 text-center text-label text-text-muted">Voice notes are available when capturing one visitor at a time.</p>}
      {recording && <div className="mt-2 flex items-center gap-2 text-body"><Volume2 size={20} />Recorded {Math.round(recording.seconds)} seconds <button className="ml-2 underline" onClick={() => setRecording(null)}>Record again</button></div>}
      {transcript && <div className="mt-3 w-full rounded-control bg-surface p-4 text-body shadow-card" aria-label="Transcription">{transcript}</div>}
      {statusMessage && !saved && <p className="mt-3 text-center text-body" aria-live="polite">{statusMessage}</p>}
      <button className="tap-target mt-4 w-full rounded-control bg-success text-card-title text-accent-fg disabled:cursor-not-allowed disabled:opacity-40" disabled={!photos.length && !recording || saving || recordingActive} onClick={() => void save()}>{saving ? 'SENDING TO CRM…' : photos.length > 1 ? `SAVE ${photos.length} LEADS` : 'SAVE TO CRM'}</button>
    </section>
  </main>;
}
