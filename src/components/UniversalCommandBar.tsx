import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  AudioLines,
  Calendar,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  X,
} from 'lucide-react';
import type { UniversalCommandAttachment, UniversalTaskContext, VoicePipelineState } from '../types/database';

interface UniversalCommandBarProps {
  onSubmitCommand: (command: string, attachments: UniversalCommandAttachment[]) => Promise<void> | void;
  isProcessing: boolean;
  isListening: boolean;
  voicePipelineState?: VoicePipelineState;
  onToggleVoice: () => void;
  taskContext: UniversalTaskContext;
  onResetContext: () => void;
  followUpSuggestions?: string[];
  activeWorkspaceLabel?: string | null;
  onReturnToAvatar?: () => void;
  showTelemetryDeck?: boolean;
  micLabel?: string;
  micActive?: boolean;
  micDenied?: boolean;
  geminiOnline?: boolean;
  systemLabel?: string;
  isSystemError?: boolean;
  audioLevel?: number;
  frequencyData?: Uint8Array | null;
}

function classifyAttachment(file: File): UniversalCommandAttachment['kind'] {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (['csv', 'xlsx', 'xls', 'tsv'].includes(ext)) return 'spreadsheet';
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg'].includes(ext)) return 'audio';
  if (mime.startsWith('video/') || ['mp4', 'mov', 'webm'].includes(ext)) return 'video';
  if (['doc', 'docx', 'txt', 'md', 'json'].includes(ext)) return 'document';
  return 'other';
}

const WAVE_BAR_COUNT = 16;

export const UniversalCommandBar: React.FC<UniversalCommandBarProps> = ({
  onSubmitCommand,
  isProcessing,
  isListening,
  voicePipelineState = 'IDLE',
  onToggleVoice,
  taskContext,
  onResetContext,
  followUpSuggestions = [],
  activeWorkspaceLabel = null,
  onReturnToAvatar,
  showTelemetryDeck = false,
  micLabel = 'Idle',
  micActive = false,
  micDenied = false,
  geminiOnline = true,
  systemLabel = 'Ready',
  isSystemError = false,
  audioLevel = 0,
  frequencyData = null,
}) => {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<UniversalCommandAttachment[]>([]);
  const [now, setNow] = useState<Date>(() => new Date());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!showTelemetryDeck) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 10000);
    return () => window.clearInterval(id);
  }, [showTelemetryDeck]);

  const timeString = useMemo(() => {
    const hours = now.getHours();
    const mins = now.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const h12 = hours % 12 || 12;
    return {
      clock: `${String(h12).padStart(2, '0')}:${String(mins).padStart(2, '0')}`,
      ampm,
      date: now.toLocaleDateString('en-US', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
      }),
    };
  }, [now]);

  // Dual cyan waveform bar heights derived strictly from real mic/TTS audio telemetry
  const waveBars = useMemo(() => {
    const activeLevel = isListening || audioLevel > 0.02 ? Math.max(0.18, Math.min(1, audioLevel * 1.9)) : 0.14;
    return Array.from({ length: WAVE_BAR_COUNT }, (_, i) => {
      const symmetricEnvelope = Math.sin(((i + 1) / (WAVE_BAR_COUNT + 1)) * Math.PI);
      if (frequencyData && frequencyData.length > 0 && (isListening || audioLevel > 0.02)) {
        const idx = Math.min(frequencyData.length - 1, Math.floor((i / WAVE_BAR_COUNT) * 28));
        const freqNorm = frequencyData[idx] / 255;
        return Math.max(16, Math.min(100, Math.round((freqNorm * 0.72 + activeLevel * 0.28) * 100)));
      }
      const baseline = isListening ? 24 + symmetricEnvelope * activeLevel * 72 : 16 + symmetricEnvelope * 36;
      return Math.max(16, Math.min(100, Math.round(baseline)));
    });
  }, [frequencyData, audioLevel, isListening]);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: UniversalCommandAttachment[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      const kind = classifyAttachment(file);
      const previewUrl = kind === 'image' ? URL.createObjectURL(file) : null;
      next.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        kind,
        previewUrl,
        file,
      });
    }
    setAttachments((prev) => [...prev, ...next].slice(0, 5));
    if (fileInputRef.current) fileInputRef.current.value = '';
    inputRef.current?.focus();
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  };

  const submit = async (overrideText?: string) => {
    const text = (overrideText !== undefined ? overrideText : input).trim();
    if ((!text && attachments.length === 0) || isProcessing) return;
    const staged = [...attachments];
    setInput('');
    setAttachments([]);
    await onSubmitCommand(text, staged);
  };

  const hasContext = Boolean(taskContext.activeTopic || taskContext.turns.length > 0);

  const isStateSpeaking = voicePipelineState === 'SPEAKING';
  const isStateProcessing =
    voicePipelineState === 'PROCESSING' || voicePipelineState === 'TRANSCRIBING' || isProcessing;
  const isStateListening =
    isListening || voicePipelineState === 'LISTENING' || voicePipelineState === 'SPEECH_DETECTED';

  const resolvedMicStatusText = micDenied
    ? 'Blocked'
    : isStateSpeaking
    ? 'Speaking'
    : isStateProcessing
    ? 'Processing'
    : isStateListening
    ? 'Listening'
    : micLabel || 'Ready';

  const micDotClass = micDenied
    ? 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.7)]'
    : isStateSpeaking
    ? 'bg-sky-300 shadow-[0_0_6px_rgba(125,211,252,0.75)]'
    : isStateProcessing
    ? 'bg-[#d4b26a] shadow-[0_0_6px_rgba(212,178,106,0.7)]'
    : micActive || isStateListening
    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]'
    : 'bg-cyan-400/75';

  const geminiDotClass = geminiOnline
    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]'
    : 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.7)]';

  const systemDotClass = isSystemError
    ? 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.7)]'
    : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]';

  return (
    <div
      className={`w-full mx-auto px-3 sm:px-5 pb-2 sm:pb-2.5 pt-1 ${
        showTelemetryDeck ? 'max-w-[1440px]' : 'max-w-3xl'
      }`}
    >
      {/* Follow-up suggestions & active task context strip */}
      {(followUpSuggestions.length > 0 || hasContext || activeWorkspaceLabel) && (
        <div className="flex items-center justify-between gap-2 mb-1.5 px-1 overflow-x-auto no-scrollbar max-w-3xl mx-auto">
          <div className="flex items-center gap-2 min-w-0">
            {hasContext && taskContext.activeTopic && (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 whitespace-nowrap shrink-0 pr-2 border-r border-slate-400/20">
                <span className="truncate max-w-[170px]">{taskContext.activeTopic}</span>
                <button
                  type="button"
                  onClick={onResetContext}
                  className="p-0.5 rounded hover:bg-slate-400/15 text-slate-400 hover:text-slate-100 transition-colors"
                  title="Clear active context"
                  aria-label="Clear active context"
                >
                  <RotateCcw size={11} />
                </button>
              </span>
            )}
            {followUpSuggestions.slice(0, 3).map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={isProcessing}
                onClick={() => submit(suggestion)}
                className="px-2.5 py-0.5 rounded-lg text-[11px] text-slate-300 hover:text-slate-100 bg-[#0b0f16]/92 hover:bg-[#131a25] border border-slate-400/20 hover:border-cyan-400/45 whitespace-nowrap shrink-0 transition-colors"
              >
                {suggestion}
              </button>
            ))}
          </div>

          {activeWorkspaceLabel && onReturnToAvatar && (
            <button
              type="button"
              onClick={onReturnToAvatar}
              className="text-[11px] font-medium text-cyan-300/90 hover:text-slate-100 whitespace-nowrap shrink-0 transition-colors"
            >
              Return to Command Center
            </button>
          )}
        </div>
      )}

      {/* Staged file & image attachments */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-1.5 px-1 max-w-3xl mx-auto">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center gap-2 pl-2 pr-1.5 py-1 rounded-lg bg-[#0d121b] border border-slate-400/25 text-xs text-slate-200"
            >
              {att.previewUrl ? (
                <img src={att.previewUrl} alt={att.name} className="w-5 h-5 rounded object-cover" />
              ) : att.kind === 'image' ? (
                <ImageIcon size={13} className="text-cyan-300" />
              ) : (
                <FileText size={13} className="text-cyan-300" />
              )}
              <span className="max-w-[160px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() => removeAttachment(att.id)}
                className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white"
                aria-label={`Remove ${att.name}`}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 3-Zone Spaceship Bridge Bottom Deck */}
      <div className="flex items-center justify-between gap-3">
        {/* Zone 1 Left: Real-Time Telemetry Card (Desktop Command Center) */}
        {showTelemetryDeck && (
          <div
            className="hidden lg:flex flex-col justify-center gap-1 px-3.5 py-2 rounded-2xl bg-[#090c12]/95 border border-slate-400/20 min-w-[172px] shrink-0 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.92)]"
            aria-label="Live System Telemetry"
          >
            <div className="flex items-center gap-2 text-[11px] leading-tight">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${micDotClass}`} />
              <span className="text-slate-400">Mic:</span>
              <span data-mic-status="true" className="text-slate-100 font-medium truncate">
                {resolvedMicStatusText}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] leading-tight">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${geminiDotClass}`} />
              <span className="text-slate-400">Gemini:</span>
              <span className="text-slate-100 font-medium truncate">
                {geminiOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] leading-tight">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${systemDotClass}`} />
              <span className="text-slate-400">System:</span>
              <span className="text-slate-100 font-medium truncate">{systemLabel}</span>
            </div>
          </div>
        )}

        {/* Zone 2 Center: Machined Gunmetal Pill Command Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className={`flex-1 min-w-0 max-w-2xl mx-auto relative flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#0a0d13]/96 border transition-all duration-200 ${
            isListening
              ? 'border-cyan-400/65 shadow-[0_0_20px_-8px_rgba(56,189,248,0.45),0_14px_34px_-14px_rgba(0,0,0,0.96)]'
              : isProcessing
              ? 'border-[#d4b26a]/55 shadow-[0_0_18px_-8px_rgba(212,178,106,0.35),0_14px_34px_-14px_rgba(0,0,0,0.96)]'
              : 'border-slate-400/24 focus-within:border-cyan-400/55 shadow-[0_14px_34px_-14px_rgba(0,0,0,0.96)]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx,.txt,.md,.csv,.xlsx,.xls,.json,audio/*,video/*"
            onChange={(e) => handleFilesSelected(e.target.files)}
            className="hidden"
          />

          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isProcessing}
            placeholder={
              activeWorkspaceLabel
                ? 'Issue a follow-up command or switch workspace...'
                : 'Speak your command, Sir...'
            }
            className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-slate-100 placeholder:text-slate-400/80 focus:outline-none pl-1.5 sm:pl-2 py-1.5 italic sm:not-italic"
          />

          {/* Left Waveform Bars Flanking Central Circular Mic (Desktop / Tablet) */}
          {showTelemetryDeck && (
            <div className="hidden md:flex items-center gap-[2px] h-5 shrink-0" aria-hidden="true">
              {waveBars.slice(0, 12).map((pct, idx) => (
                <span
                  key={`wl-${idx}`}
                  className="w-[2px] rounded-full bg-cyan-300/65 transition-all duration-75"
                  style={{ height: `${pct}%` }}
                />
              ))}
            </div>
          )}

          {/* Single Primary Machined-Titanium Circular Microphone Button */}
          <button
            type="button"
            data-primary-mic-button="true"
            data-voice-state={voicePipelineState}
            onClick={onToggleVoice}
            className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all shrink-0 ${
              micDenied
                ? 'bg-rose-950/80 border-rose-400/65 text-rose-200 hover:border-rose-300 shadow-[0_0_12px_-4px_rgba(251,113,133,0.45)]'
                : isStateSpeaking
                ? 'bg-[#122030] border-cyan-300/75 text-cyan-100 shadow-[0_0_14px_-4px_rgba(125,211,252,0.5)]'
                : isStateProcessing
                ? 'bg-[#181510] border-[#d4b26a]/75 text-[#ebd29a] shadow-[0_0_14px_-4px_rgba(212,178,106,0.45)]'
                : isStateListening
                ? 'bg-cyan-400/20 border-cyan-400 text-cyan-100 shadow-[0_0_16px_-4px_rgba(56,189,248,0.55)]'
                : 'bg-[#111620] border-slate-400/45 text-cyan-300 hover:border-cyan-400/70 hover:bg-[#171e2b]'
            }`}
            title={
              micDenied
                ? 'Microphone blocked — click to retry or view permissions'
                : isStateSpeaking
                ? 'Speaking — click to interrupt response'
                : isStateProcessing
                ? 'Processing — click to cancel'
                : isStateListening
                ? 'Listening — click to stop'
                : 'Click to speak'
            }
            aria-label={
              isStateSpeaking
                ? 'Interrupt speaking response'
                : isStateProcessing
                ? 'Cancel active processing'
                : isStateListening
                ? 'Stop listening'
                : 'Start microphone listening'
            }
          >
            {micDenied ? (
              <MicOff size={17} />
            ) : isStateSpeaking ? (
              <AudioLines size={18} />
            ) : isStateProcessing ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Mic size={18} />
            )}
          </button>

          {/* Right Waveform Bars Flanking Central Circular Mic (Desktop / Tablet) */}
          {showTelemetryDeck && (
            <div className="hidden md:flex items-center gap-[2px] h-5 shrink-0" aria-hidden="true">
              {waveBars.slice(4, 16).reverse().map((pct, idx) => (
                <span
                  key={`wr-${idx}`}
                  className="w-[2px] rounded-full bg-cyan-300/65 transition-all duration-75"
                  style={{ height: `${pct}%` }}
                />
              ))}
            </div>
          )}

          {/* Attach Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-8 h-8 flex items-center justify-center rounded-full border border-slate-400/22 bg-[#111620] text-slate-300 hover:text-cyan-200 hover:border-cyan-400/45 transition-colors shrink-0"
            title="Attach images, PDFs, documents, or spreadsheets"
            aria-label="Attach files"
          >
            <Paperclip size={14} />
          </button>

          {/* Execute Submit Button */}
          <button
            type="submit"
            disabled={isProcessing || (!input.trim() && attachments.length === 0)}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-cyan-400/90 hover:bg-cyan-300 disabled:bg-[#121722] disabled:text-slate-500 text-slate-950 font-semibold transition-colors shrink-0"
            title="Execute command"
            aria-label="Execute command"
          >
            {isProcessing ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={15} />}
          </button>
        </form>

        {/* Zone 3 Right: Live System Clock & Date Card (Desktop Command Center) */}
        {showTelemetryDeck && (
          <div
            className="hidden lg:flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[#090c12]/95 border border-slate-400/20 min-w-[162px] shrink-0 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.92)]"
            aria-label="Current Local Time and Date"
          >
            <div className="w-8 h-8 rounded-xl bg-[#111620] border border-slate-400/22 flex items-center justify-center shrink-0">
              <Calendar size={15} className="text-[#d4b26a]" />
            </div>
            <div className="leading-tight">
              <div className="flex items-baseline gap-1">
                <span className="text-sm font-semibold text-slate-100 tabular-nums tracking-tight">
                  {timeString.clock}
                </span>
                <span className="text-[10px] font-medium text-[#d4b26a]/90">
                  {timeString.ampm}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 whitespace-nowrap">
                {timeString.date}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
