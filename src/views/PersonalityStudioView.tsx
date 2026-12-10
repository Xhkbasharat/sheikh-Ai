import React, { useState } from 'react';
import {
  Activity,
  HeartHandshake,
  Info,
  Languages,
  Loader2,
  Sliders,
  Sparkles,
  Square,
  Volume2,
  Wand2,
} from 'lucide-react';
import { AIOrb } from '../components/AIOrb';
import { AI_EXPRESSION_MOODS, getMoodMeta } from '../config/themes';
import { audioService } from '../services/audio';
import { intelligenceApi } from '../services/intelligenceApi';
import type {
  AIExpressionMood,
  AIOrbState,
  LiveVoiceName,
  MoodAnalysisResult,
  UserConfig,
  VoiceLanguageCode,
  VoiceSpeakingStyle,
} from '../types/database';

interface PersonalityStudioViewProps {
  userConfig: UserConfig;
  aiMood: AIExpressionMood;
  orbState: AIOrbState;
  audioLevel?: number;
  frequencyData?: Uint8Array | null;
  onSelectMood: (mood: AIExpressionMood) => void;
  onUpdateConfig: (updates: Partial<UserConfig>) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const VOICE_OPTIONS: Array<{ id: LiveVoiceName; label: string; character: string }> = [
  { id: 'Charon', label: 'Charon', character: 'Calm, composed executive baritone' },
  { id: 'Fenrir', label: 'Fenrir', character: 'Deep, authoritative tactical presence' },
  { id: 'Zephyr', label: 'Zephyr', character: 'Clear, balanced natural cadence' },
  { id: 'Puck', label: 'Puck', character: 'Crisp, agile conversational energy' },
  { id: 'Kore', label: 'Kore', character: 'Warm, articulate executive clarity' },
];

const SPEAKING_STYLES: Array<{ id: VoiceSpeakingStyle; label: string; desc: string }> = [
  { id: 'professional', label: 'Professional', desc: 'Crisp executive clarity, measured authority' },
  { id: 'casual', label: 'Casual', desc: 'Warm, natural, relaxed conversational flow' },
  { id: 'focused', label: 'Focused', desc: 'Compact, high-signal technical precision' },
];

const LANGUAGE_OPTIONS: Array<{ code: VoiceLanguageCode; label: string; native: string }> = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
  { code: 'ks', label: 'Kashmiri', native: 'Koshur' },
];

export const PersonalityStudioView: React.FC<PersonalityStudioViewProps> = ({
  userConfig,
  aiMood,
  orbState,
  audioLevel = 0,
  frequencyData = null,
  onSelectMood,
  onUpdateConfig,
  onNotify,
}) => {
  const [auditionText, setAuditionText] = useState(
    'Systems nominal. All universal intelligence modules, theme telemetry, and expressive voice pipelines are standing by for your directive.'
  );
  const [isAuditioning, setIsAuditioning] = useState(false);
  const [lastTtsProvider, setLastTtsProvider] = useState<string | null>(null);

  const [probeInput, setProbeInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<MoodAnalysisResult | null>(null);

  const activeMoodMeta = getMoodMeta(aiMood);
  const speakingStyle: VoiceSpeakingStyle = userConfig.voiceSpeakingStyle || activeMoodMeta.defaultStyle || 'professional';

  const handleAuditionVoice = async () => {
    const trimmed = auditionText.trim();
    if (!trimmed) return;
    setIsAuditioning(true);
    try {
      const res = await audioService.speakWithGeminiTTS({
        text: trimmed,
        voiceName: userConfig.liveVoiceName || 'Charon',
        speakingStyle,
        mood: aiMood,
        language: userConfig.voiceLanguage || 'en',
        rate: userConfig.voiceRate ?? 1.0,
        pitch: userConfig.voicePitch ?? 0.95,
        volume: userConfig.voiceOutputVolume ?? 0.9,
        voiceUri: userConfig.selectedVoiceUri,
      });
      setLastTtsProvider(res.provider === 'gemini_tts' ? `Gemini Expressive TTS (${res.modelUsed || '3.8'})` : 'Web Speech Fallback');
      onNotify?.('Voice Audition Active', `Speaking in ${activeMoodMeta.label} mood (${speakingStyle} style).`, 'info');
    } catch {
      onNotify?.('Voice Audition Warning', 'Unable to synthesize speech audition.', 'alert');
    } finally {
      setIsAuditioning(false);
    }
  };

  const handleAnalyzeMood = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = probeInput.trim();
    if (!trimmed || isAnalyzing) return;
    setIsAnalyzing(true);
    try {
      const res = await intelligenceApi.analyzeMood({ text: trimmed, useModel: true });
      setAnalysisResult(res);
      onSelectMood(res.mood);
      onUpdateConfig({ aiMood: res.mood });
      audioService.playClick();
    } catch (err: any) {
      onNotify?.('Mood Analysis Failed', err?.message || 'Unable to analyze context.', 'alert');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="titanium-panel rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)]">
            <HeartHandshake size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">
              AI Emotional Intelligence & Personality Studio
            </h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-1 max-w-2xl">
              Calibrate SHEIKH AI&apos;s 12 expressive orb moods, speaking style, voice persona, and context-aware cadence.
            </p>
          </div>
        </div>
        <div className="text-xs font-mono text-[var(--sheikh-text-muted)]">
          ACTIVE MOOD: <span className="text-[var(--sheikh-accent)] font-semibold uppercase">{activeMoodMeta.label}</span>
          {' · '}
          STYLE: <span className="text-[var(--sheikh-text-strong)] uppercase">{speakingStyle}</span>
        </div>
      </div>

      {/* Live Expressive Orb & Audition Deck */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 titanium-panel rounded-2xl p-6 flex flex-col items-center justify-between space-y-5 relative overflow-hidden">
          <div className="w-full flex items-center justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)]">
            <span>EXPRESSIVE CORE PREVIEW</span>
            <span className="text-[var(--sheikh-accent)]">{activeMoodMeta.pulseSpeed.toFixed(2)}x CADENCE</span>
          </div>

          <AIOrb
            state={orbState}
            mood={aiMood}
            audioLevel={audioLevel}
            frequencyData={frequencyData}
            size={255}
            onOrbClick={handleAuditionVoice}
            showStatusLabel
          />

          <div className="w-full p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-2">
            <div className="text-[11px] font-mono text-[var(--sheikh-accent)] uppercase">
              Response Directive Cue ({activeMoodMeta.label})
            </div>
            <p className="text-xs text-[var(--sheikh-text)] leading-relaxed">{activeMoodMeta.promptCue}</p>
          </div>

          <div className="w-full p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-[var(--sheikh-text)] flex items-start gap-2">
            <Info size={14} className="text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>Honest AI Boundary:</strong> Emotional intelligence tunes tone, pacing, and visual expression to serve you better. SHEIKH AI never claims human consciousness or simulated personal feelings.
            </span>
          </div>
        </div>

        {/* 12 Moods Selector + Context Mood Analyzer */}
        <div className="xl:col-span-7 titanium-panel rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sheikh-border)] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                12 Expressive Mood Matrices
              </h3>
              <p className="text-[11px] text-[var(--sheikh-text-muted)]">
                Click any mood to immediately reshape the orb aurora, particle kinetics, and response framing.
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--sheikh-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={userConfig.autoDetectMood !== false}
                onChange={(e) => onUpdateConfig({ autoDetectMood: e.target.checked })}
                className="w-4 h-4 accent-[var(--sheikh-accent)] rounded cursor-pointer"
              />
              <span>Auto-detect mood from conversation</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {AI_EXPRESSION_MOODS.map((m) => {
              const selected = aiMood === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    audioService.playClick();
                    onSelectMood(m.id);
                    onUpdateConfig({ aiMood: m.id });
                  }}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    selected
                      ? 'border-[var(--sheikh-accent)] bg-[var(--sheikh-accent)]/12'
                      : 'border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-[var(--sheikh-accent)]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
                      {m.label}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{
                        background: `linear-gradient(135deg, rgb(${m.primaryRgb}), rgb(${m.secondaryRgb}))`,
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-[var(--sheikh-text-muted)] mt-1 line-clamp-2 leading-snug">
                    {m.summary}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Live Context Mood Detector */}
          <form onSubmit={handleAnalyzeMood} className="pt-3 border-t border-[var(--sheikh-border)] space-y-2.5">
            <label className="text-xs font-medium text-[var(--sheikh-text-strong)] flex items-center gap-1.5">
              <Wand2 size={13} className="text-[var(--sheikh-accent)]" />
              <span>Test Context-Aware Mood Detection</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={probeInput}
                onChange={(e) => setProbeInput(e.target.value)}
                placeholder="e.g. 'We just shipped the v10 release!' or 'I am stressed about a security outage'"
                className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--sheikh-text-strong)] placeholder:text-[var(--sheikh-text-muted)] outline-hidden"
              />
              <button
                type="submit"
                disabled={!probeInput.trim() || isAnalyzing}
                className="px-4 py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 shrink-0"
              >
                {isAnalyzing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>Analyze & Apply Mood</span>
              </button>
            </div>
            {analysisResult && (
              <div className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs space-y-1">
                <div className="font-mono text-[11px] text-[var(--sheikh-accent)]">
                  DETECTED: {analysisResult.mood.toUpperCase()} · SUGGESTED STYLE: {analysisResult.suggestedSpeakingStyle.toUpperCase()} · CONFIDENCE: {Math.round((analysisResult.confidence || 0) * 100)}%
                </div>
                <div className="text-[var(--sheikh-text)]">{analysisResult.reason}</div>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Expressive Voice & Persona Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Voice Persona */}
        <div className="titanium-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[var(--sheikh-border)]">
            <Volume2 size={16} className="text-[var(--sheikh-accent)]" />
            <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Voice Persona</h3>
          </div>
          <div className="space-y-2">
            {VOICE_OPTIONS.map((v) => {
              const selected = (userConfig.liveVoiceName || 'Charon') === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    audioService.playClick();
                    onUpdateConfig({ liveVoiceName: v.id });
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between ${
                    selected
                      ? 'border-[var(--sheikh-accent)] bg-[var(--sheikh-accent)]/12'
                      : 'border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-[var(--sheikh-accent)]/40'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{v.label}</div>
                    <div className="text-[11px] text-[var(--sheikh-text-muted)]">{v.character}</div>
                  </div>
                  {selected && (
                    <span className="text-[10px] font-mono text-[var(--sheikh-accent)]">ACTIVE</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Speaking Style & Conversational Tone */}
        <div className="titanium-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[var(--sheikh-border)]">
            <Sliders size={16} className="text-[var(--sheikh-accent)]" />
            <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Speaking Style & Tone</h3>
          </div>

          <div className="space-y-2">
            {SPEAKING_STYLES.map((st) => {
              const selected = speakingStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    audioService.playClick();
                    onUpdateConfig({ voiceSpeakingStyle: st.id });
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-all ${
                    selected
                      ? 'border-[var(--sheikh-accent)] bg-[var(--sheikh-accent)]/12'
                      : 'border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{st.label}</div>
                  <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-0.5">{st.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[var(--sheikh-border)]">
            <label className="text-xs font-medium text-[var(--sheikh-text-strong)]">Executive Persona Tone</label>
            <select
              value={userConfig.tone}
              onChange={(e) => onUpdateConfig({ tone: e.target.value as UserConfig['tone'] })}
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-xl px-3 py-2 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
            >
              <option value="jarvis">JARVIS Classic (Calm & Poised)</option>
              <option value="executive">Executive Strategist (Crisp & Strategic)</option>
              <option value="tactical">Tactical (Ultra-Concise)</option>
              <option value="creative">Visionary (Expressive)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--sheikh-text)]">
              <span className="flex items-center gap-1.5">
                <Languages size={13} className="text-[var(--sheikh-accent)]" /> Language
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {LANGUAGE_OPTIONS.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onUpdateConfig({ voiceLanguage: lang.code })}
                  className={`px-3 py-2 rounded-lg border text-xs text-left ${
                    (userConfig.voiceLanguage || 'en') === lang.code
                      ? 'border-[var(--sheikh-accent)] bg-[var(--sheikh-accent)]/12 text-[var(--sheikh-text-strong)] font-semibold'
                      : 'border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] text-[var(--sheikh-text-muted)]'
                  }`}
                >
                  {lang.label} · {lang.native}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Expressive Gemini TTS Audition Console */}
        <div className="titanium-panel rounded-2xl p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-[var(--sheikh-border)]">
              <Activity size={16} className="text-[var(--sheikh-accent)]" />
              <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Expressive Gemini TTS Audition</h3>
            </div>

            <textarea
              rows={4}
              value={auditionText}
              onChange={(e) => setAuditionText(e.target.value)}
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-xl p-3 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
              placeholder="Enter sample speech to audition Gemini Expressive TTS..."
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--sheikh-text)]">
                <span>Playback Speed</span>
                <span className="font-mono text-[var(--sheikh-accent)] tabular-nums">
                  {(userConfig.voiceRate ?? 1.0).toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min="0.75"
                max="1.4"
                step="0.05"
                value={userConfig.voiceRate ?? 1.0}
                onChange={(e) => onUpdateConfig({ voiceRate: parseFloat(e.target.value) })}
                className="w-full accent-[var(--sheikh-accent)] cursor-pointer"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--sheikh-text)]">
                <span>Output Volume</span>
                <span className="font-mono text-[var(--sheikh-accent)] tabular-nums">
                  {Math.round((userConfig.voiceOutputVolume ?? 0.9) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={userConfig.voiceOutputVolume ?? 0.9}
                onChange={(e) => onUpdateConfig({ voiceOutputVolume: parseFloat(e.target.value) })}
                className="w-full accent-[var(--sheikh-accent)] cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleAuditionVoice}
                disabled={isAuditioning || !auditionText.trim()}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {isAuditioning ? <Loader2 size={14} className="animate-spin" /> : <Volume2 size={14} />}
                <span>Audition Expressive Voice</span>
              </button>
              <button
                type="button"
                onClick={() => audioService.stopSpeaking()}
                className="px-3.5 py-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs text-[var(--sheikh-text)] hover:text-rose-400 flex items-center gap-1"
                title="Stop Audio"
              >
                <Square size={13} />
                <span>Stop</span>
              </button>
            </div>
            {lastTtsProvider && (
              <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">
                Last output: {lastTtsProvider}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
