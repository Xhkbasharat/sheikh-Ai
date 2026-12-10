import React, { useState } from 'react';
import { Mic, MicOff, Radio, Square, Volume2, X, ExternalLink, AlertCircle } from 'lucide-react';
import type { LiveAudioState } from '../services/liveAudio';
import type { NavigationTab } from '../types/database';
import { audioService } from '../services/audio';

interface FloatingVoiceWidgetProps {
  liveState: LiveAudioState;
  isListening: boolean;
  audioLevel: number;
  onToggleVoice: () => void;
  onEndVoice: () => void;
  onNavigate: (tab: NavigationTab) => void;
}

export const FloatingVoiceWidget: React.FC<FloatingVoiceWidgetProps> = ({
  liveState,
  isListening,
  audioLevel,
  onToggleVoice,
  onEndVoice,
  onNavigate,
}) => {
  const [expanded, setExpanded] = useState(false);
  const lastTranscript = liveState.transcript[liveState.transcript.length - 1];
  const levelPct = Math.min(100, Math.max(4, Math.round((audioLevel || 0) * 100)));

  const statusText =
    liveState.status === 'listening'
      ? 'LISTENING'
      : liveState.status === 'thinking' || liveState.status === 'connecting' || liveState.status === 'reconnecting'
      ? 'THINKING'
      : liveState.status === 'speaking'
      ? 'SPEAKING'
      : liveState.status === 'error'
      ? 'ERROR'
      : 'READY';

  return (
    <div className="fixed bottom-16 lg:bottom-5 right-4 z-40 flex flex-col items-end gap-2">
      {expanded && (
        <div className="w-72 sm:w-80 rounded-2xl titanium-panel-glow p-4 shadow-2xl space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-2.5">
            <div className="flex items-center gap-2">
              <Radio
                size={15}
                className={
                  isListening ? 'text-[var(--sheikh-accent)] animate-spin' : 'text-[var(--sheikh-text-muted)]'
                }
              />
              <div>
                <div className="text-xs font-mono font-semibold text-[var(--sheikh-text-strong)]">
                  SHEIKH VOICE HUD
                </div>
                <div className="text-[10px] font-mono text-[var(--sheikh-accent)] tabular-nums">
                  {statusText} · {liveState.activeVoice || 'Charon'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="p-1 rounded-md text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]"
              aria-label="Minimize voice widget"
            >
              <X size={14} />
            </button>
          </div>

          {/* Acoustic Energy Meter */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
              <span>Acoustic Gain</span>
              <span>{isListening ? `${levelPct}%` : 'Standby'}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] overflow-hidden">
              <div
                className="h-full bg-[var(--sheikh-accent)] transition-all duration-100"
                style={{ width: isListening ? `${levelPct}%` : '0%' }}
              />
            </div>
          </div>

          {liveState.error && (
            <div className="p-2.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-[11px] text-rose-200 flex items-start gap-2">
              <AlertCircle size={13} className="shrink-0 mt-0.5 text-rose-400" />
              <span>{liveState.error}</span>
            </div>
          )}

          {lastTranscript && (
            <div className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[11px]">
              <div className="text-[10px] font-mono text-[var(--sheikh-accent)] uppercase">
                {lastTranscript.role === 'user' ? 'You' : 'SHEIKH AI'}
              </div>
              <div className="text-[var(--sheikh-text)] line-clamp-3 mt-0.5">{lastTranscript.text}</div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                audioService.playClick();
                if (isListening) onEndVoice();
                else onToggleVoice();
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-mono font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                isListening
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-[var(--sheikh-accent)] hover:opacity-90 text-slate-950'
              }`}
            >
              {isListening ? (
                <>
                  <Square size={12} fill="currentColor" />
                  <span>Stop Voice</span>
                </>
              ) : (
                <>
                  <Mic size={13} />
                  <span>Start Voice</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => audioService.stopSpeaking()}
              className="p-2 rounded-xl border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)]"
              title="Stop spoken output"
              aria-label="Stop speech output"
            >
              <Volume2 size={14} />
            </button>

            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onNavigate('voice');
              }}
              className="p-2 rounded-xl border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]"
              title="Open Full Voice Studio"
              aria-label="Open Voice Studio"
            >
              <ExternalLink size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Floating Docked Trigger Button */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            audioService.playClick();
            setExpanded((prev) => !prev);
          }}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border shadow-2xl backdrop-blur-md transition-all ${
            isListening
              ? 'bg-[var(--sheikh-accent)] text-slate-950 border-[var(--sheikh-accent)] font-semibold'
              : liveState.status === 'error'
              ? 'bg-rose-950/90 text-rose-200 border-rose-500/50'
              : 'titanium-panel-glow text-[var(--sheikh-text-strong)] hover:border-[var(--sheikh-accent)]'
          }`}
          title="Open Floating Voice Assistant HUD"
        >
          {liveState.status === 'error' ? (
            <MicOff size={16} className="text-rose-400" />
          ) : (
            <Mic size={16} className={isListening ? 'text-slate-950 animate-pulse' : 'text-[var(--sheikh-accent)]'} />
          )}
          <span className="text-xs font-mono whitespace-nowrap">
            {isListening ? statusText : 'Voice HUD'}
          </span>
        </button>
      </div>
    </div>
  );
};
