import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileAudio,
  Loader2,
  Mic,
  Square,
  Trash2,
  UploadCloud,
} from 'lucide-react';

interface AudioTranscriberPanelProps {
  onTranscriptReady?: (text: string) => void;
}

export const AudioTranscriberPanel: React.FC<AudioTranscriberPanelProps> = ({ onTranscriptReady }) => {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioName, setAudioName] = useState<string>('');
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [meta, setMeta] = useState<{ model: string; latencyMs: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  const setNewAudio = (blob: Blob, name: string) => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlob(blob);
    setAudioName(name);
    setAudioPreviewUrl(URL.createObjectURL(blob));
    setError(null);
  };

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        const recorded = new Blob(chunksRef.current, { type: mimeType });
        setNewAudio(recorded, `mic_recording_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.webm`);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setElapsedSec(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      setError(err?.message || 'Microphone access was denied or unavailable.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNewAudio(file, file.name);
    e.target.value = '';
  };

  const handleTranscribe = async () => {
    if (!audioBlob || isTranscribing) return;
    setIsTranscribing(true);
    setError(null);

    try {
      const formData = new FormData();
      const file = new File([audioBlob], audioName || 'recording.webm', {
        type: audioBlob.type || 'audio/webm',
      });
      formData.append('audio', file);

      const res = await fetch('/api/gemini/transcribe', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Transcription failed (${res.status})`);
      }

      const text = String(data.transcript || '').trim();
      setTranscript(text);
      setMeta({ model: data.model || 'gemini-3.5-transcribe', latencyMs: Number(data.latencyMs || 0) });
      if (text) onTranscriptReady?.(text);
    } catch (err: any) {
      setError(err?.message || 'Unable to transcribe audio.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleCopy = () => {
    if (!transcript) return;
    navigator.clipboard.writeText(transcript).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadTxt = () => {
    if (!transcript) return;
    const blob = new Blob([transcript], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sheikh_transcript_${Date.now()}.txt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="titanium-panel rounded-2xl border border-slate-800/80 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-400">
            Audio Transcription · Gemini 3.5 Transcribe
          </div>
          <h3 className="text-base font-semibold text-slate-100 mt-0.5">
            Record Microphone or Upload Audio
          </h3>
        </div>
        {meta && (
          <span className="text-[11px] font-mono text-slate-400">
            {meta.model} · {meta.latencyMs}ms
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {!isRecording ? (
          <button
            type="button"
            onClick={startRecording}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors"
          >
            <Mic size={14} />
            <span>Record Microphone</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold text-xs transition-colors"
          >
            <Square size={13} className="fill-slate-950" />
            <span>Stop Recording ({formatTimer(elapsedSec)})</span>
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.webm,.m4a,.ogg,.flac"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isRecording}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#070B14] border border-slate-700 hover:border-cyan-400/60 text-slate-200 text-xs font-medium transition-colors"
        >
          <UploadCloud size={14} className="text-cyan-400" />
          <span>Upload Audio File</span>
        </button>

        {audioBlob && (
          <button
            type="button"
            onClick={handleTranscribe}
            disabled={isTranscribing || isRecording}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition-colors"
          >
            {isTranscribing ? <Loader2 size={14} className="animate-spin" /> : <FileAudio size={14} />}
            <span>{isTranscribing ? 'Transcribing...' : 'Transcribe Audio'}</span>
          </button>
        )}
      </div>

      {audioPreviewUrl && (
        <div className="rounded-xl bg-[#060A14] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileAudio size={16} className="text-cyan-400 shrink-0" />
            <span className="text-xs font-mono text-slate-300 truncate">{audioName}</span>
          </div>
          <div className="flex items-center gap-2">
            <audio controls src={audioPreviewUrl} className="h-8 max-w-[260px]" />
            <button
              type="button"
              onClick={() => {
                setAudioBlob(null);
                setAudioName('');
                if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
                setAudioPreviewUrl(null);
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
              aria-label="Clear audio"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {transcript && (
        <div className="rounded-xl bg-[#060A14] border border-cyan-500/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
              Transcript Output
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-[11px] font-mono text-slate-200"
              >
                {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-[11px] font-mono text-slate-200"
              >
                <Download size={12} />
                <span>.TXT</span>
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">{transcript}</p>
        </div>
      )}
    </div>
  );
};
