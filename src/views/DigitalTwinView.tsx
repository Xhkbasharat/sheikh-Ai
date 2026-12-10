import React, { useEffect, useState } from 'react';
import {
  UserCheck,
  Sparkles,
  Plus,
  X,
  RotateCcw,
  ShieldCheck,
  ArrowRight,
  Save,
  Trash2,
} from 'lucide-react';
import type { DigitalTwinProfile, NavigationTab } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';
import { ConfirmActionModal } from '../components/ConfirmActionModal';

interface DigitalTwinViewProps {
  onNavigate: (tab: NavigationTab) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

type TwinListField =
  | 'recurringRoutines'
  | 'longTermProjects'
  | 'goals'
  | 'frequentWorkflows'
  | 'approvedPreferences';

const LIST_LABELS: Array<{ key: TwinListField; label: string; placeholder: string }> = [
  { key: 'recurringRoutines', label: 'Recurring Routines', placeholder: 'e.g. 07:30 Executive Market Scan' },
  { key: 'longTermProjects', label: 'Long-Term Projects', placeholder: 'e.g. SHEIKH OS Neural Mesh v2' },
  { key: 'goals', label: 'Strategic Goals', placeholder: 'e.g. Automate 80% of weekly reporting' },
  { key: 'frequentWorkflows', label: 'Frequent Workflows', placeholder: 'e.g. Research -> Vault -> Mission Plan' },
  { key: 'approvedPreferences', label: 'Approved Preferences', placeholder: 'e.g. Prefer bullet briefings under 250 words' },
];

export const DigitalTwinView: React.FC<DigitalTwinViewProps> = ({ onNavigate, onNotify }) => {
  const [profile, setProfile] = useState<DigitalTwinProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [observationText, setObservationText] = useState('');
  const [observing, setObserving] = useState(false);
  const [draftInputs, setDraftInputs] = useState<Record<TwinListField, string>>({
    recurringRoutines: '',
    longTermProjects: '',
    goals: '',
    frequentWorkflows: '',
    approvedPreferences: '',
  });
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const loadTwin = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await osModulesApi.getTwin();
      setProfile(res.profile);
    } catch (err: any) {
      setError(err?.message || 'Unable to load AI Digital Twin profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTwin();
  }, []);

  const handleSaveProfile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.updateTwin({
        preferredCommunicationStyle: profile.preferredCommunicationStyle,
        decisionStyle: profile.decisionStyle,
        workingHours: profile.workingHours,
        recurringRoutines: profile.recurringRoutines,
        longTermProjects: profile.longTermProjects,
        goals: profile.goals,
        frequentWorkflows: profile.frequentWorkflows,
        approvedPreferences: profile.approvedPreferences,
        learningEnabled: profile.learningEnabled,
      });
      setProfile(res.profile);
      audioService.playSuccess();
      onNotify?.('Digital Twin Updated', 'Authorized behavioral profile saved.', 'success');
    } catch (err: any) {
      setError(err?.message || 'Failed to update Digital Twin profile.');
      audioService.playAlert();
    } finally {
      setSaving(false);
    }
  };

  const handleAddListItem = (field: TwinListField) => {
    if (!profile) return;
    const val = draftInputs[field].trim();
    if (!val) return;
    if (profile[field].includes(val)) {
      setDraftInputs((prev) => ({ ...prev, [field]: '' }));
      return;
    }
    setProfile({ ...profile, [field]: [...profile[field], val] });
    setDraftInputs((prev) => ({ ...prev, [field]: '' }));
    audioService.playClick();
  };

  const handleRemoveListItem = (field: TwinListField, value: string) => {
    if (!profile) return;
    setProfile({ ...profile, [field]: profile[field].filter((item) => item !== value) });
    audioService.playClick();
  };

  const handleRecordObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!observationText.trim()) return;
    setObserving(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.observeTwin(observationText.trim());
      setProfile(res.profile);
      setObservationText('');
      audioService.playSuccess();
      onNotify?.(
        res.learned ? 'Pattern Absorbed' : 'Learning Disabled',
        res.addedNote || 'Observation processed respecting Digital Twin privacy controls.',
        'info'
      );
    } catch (err: any) {
      setError(err?.message || 'Observation processing failed.');
      audioService.playAlert();
    } finally {
      setObserving(false);
    }
  };

  const handleResetTwin = async () => {
    setConfirmResetOpen(false);
    setSaving(true);
    try {
      const res = await osModulesApi.resetTwin();
      setProfile(res.profile);
      audioService.playSuccess();
      onNotify?.('Digital Twin Reset', 'Profile cleared to clean defaults.', 'info');
    } catch (err: any) {
      setError(err?.message || 'Reset failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Header */}
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <UserCheck size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">AI Digital Twin</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Learns your authorized communication cadence, workflows, projects, and adaptive recommendations under full user inspection & reset control.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            disabled={loading || saving}
            className="px-3.5 py-2 rounded-lg border border-rose-500/35 bg-rose-950/30 hover:bg-rose-950/50 text-rose-300 text-xs font-mono flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 size={13} />
            <span>Reset Profile</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveProfile()}
            disabled={!profile || saving}
            className="px-4 py-2 rounded-lg bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save size={13} />
            <span>{saving ? 'Saving...' : 'Save Digital Twin'}</span>
          </button>
        </div>
      </div>

      {/* Privacy & Control Banner */}
      {profile && (
        <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-[var(--sheikh-text)]">
            <ShieldCheck size={16} className="text-emerald-400 shrink-0 mt-0.5" />
            <span>{profile.privacyNotice}</span>
          </div>
          <label className="flex items-center gap-2 font-mono text-[11px] shrink-0 cursor-pointer text-[var(--sheikh-text-strong)]">
            <input
              type="checkbox"
              checked={profile.learningEnabled}
              onChange={(e) => setProfile({ ...profile, learningEnabled: e.target.checked })}
              className="accent-cyan-400 w-4 h-4"
            />
            <span>Pattern Learning {profile.learningEnabled ? 'Active' : 'Paused'}</span>
          </label>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
      )}

      {loading || !profile ? (
        <div className="titanium-panel p-10 rounded-2xl text-center text-xs font-mono text-[var(--sheikh-text-muted)]">
          Loading authorized Digital Twin profile...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Core Cognitive Settings */}
            <form onSubmit={handleSaveProfile} className="titanium-panel p-5 rounded-2xl space-y-4">
              <div className="text-xs font-mono uppercase tracking-wider text-[var(--sheikh-accent)] pb-2 border-b border-[var(--sheikh-border)]">
                Communication & Decision Style
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">
                    Preferred Communication Style
                  </label>
                  <input
                    type="text"
                    value={profile.preferredCommunicationStyle}
                    onChange={(e) => setProfile({ ...profile, preferredCommunicationStyle: e.target.value })}
                    className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg p-2.5 text-[var(--sheikh-text-strong)] outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">
                    Decision Style
                  </label>
                  <input
                    type="text"
                    value={profile.decisionStyle}
                    onChange={(e) => setProfile({ ...profile, decisionStyle: e.target.value })}
                    className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg p-2.5 text-[var(--sheikh-text-strong)] outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">
                    Active Working Hours
                  </label>
                  <input
                    type="text"
                    value={profile.workingHours}
                    onChange={(e) => setProfile({ ...profile, workingHours: e.target.value })}
                    className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg p-2.5 text-[var(--sheikh-text-strong)] outline-hidden tabular-nums"
                  />
                </div>
              </div>

              {/* Record Authorized Pattern Observation */}
              <div className="pt-3 border-t border-[var(--sheikh-border)] space-y-2">
                <label className="block font-mono text-[11px] text-[var(--sheikh-accent)] uppercase">
                  Teach Working Pattern
                </label>
                <textarea
                  rows={3}
                  value={observationText}
                  onChange={(e) => setObservationText(e.target.value)}
                  placeholder="Describe a workflow habit, decision preference, or recurring priority to learn..."
                  className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg p-2.5 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
                />
                <button
                  type="button"
                  onClick={handleRecordObservation}
                  disabled={observing || !observationText.trim()}
                  className="w-full py-2 rounded-lg border border-[var(--sheikh-accent)]/40 bg-[var(--sheikh-accent)]/15 hover:bg-[var(--sheikh-accent)]/25 disabled:opacity-40 text-[var(--sheikh-accent)] text-xs font-mono font-semibold flex items-center justify-center gap-1.5"
                >
                  {observing ? <RotateCcw size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>{observing ? 'Extracting Pattern...' : 'Absorb Working Observation'}</span>
                </button>
              </div>
            </form>

            {/* Editable Behavioral Lists */}
            <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
              {LIST_LABELS.map((cfg) => (
                <div key={cfg.key} className="titanium-panel p-4 rounded-xl space-y-3 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-2">
                      <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{cfg.label}</span>
                      <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                        {profile[cfg.key].length}
                      </span>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {profile[cfg.key].length === 0 ? (
                        <div className="text-[11px] text-[var(--sheikh-text-muted)] italic">None recorded yet.</div>
                      ) : (
                        profile[cfg.key].map((item) => (
                          <div
                            key={item}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs"
                          >
                            <span className="text-[var(--sheikh-text)] truncate">{item}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveListItem(cfg.key, item)}
                              className="text-[var(--sheikh-text-muted)] hover:text-rose-400 shrink-0"
                              title="Remove"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1.5 pt-2">
                    <input
                      type="text"
                      value={draftInputs[cfg.key]}
                      onChange={(e) => setDraftInputs((prev) => ({ ...prev, [cfg.key]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddListItem(cfg.key);
                        }
                      }}
                      placeholder={cfg.placeholder}
                      className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddListItem(cfg.key)}
                      className="p-1.5 rounded-lg bg-[var(--sheikh-accent)]/20 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/30"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Contextual Adaptive Recommendations */}
          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--sheikh-border)]">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-[var(--sheikh-accent)]" />
                <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  Contextual Digital Twin Recommendations
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                Updated {new Date(profile.updatedAt).toLocaleString()}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(profile.recommendations || []).map((rec) => (
                <div
                  key={rec.id}
                  className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[var(--sheikh-accent)] tabular-nums">
                      <span>{rec.category}</span>
                      <span>{Math.round(rec.confidence * 100)}% fit</span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] mt-1">{rec.title}</div>
                    <p className="text-[11px] text-[var(--sheikh-text-muted)] mt-1 leading-relaxed">{rec.rationale}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(rec.suggestedTab)}
                    className="w-full py-1.5 px-3 rounded-lg bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] text-xs font-mono flex items-center justify-center gap-1.5 hover:bg-[var(--sheikh-accent)]/25"
                  >
                    <span>Launch Recommended Module</span>
                    <ArrowRight size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      <ConfirmActionModal
        isOpen={confirmResetOpen}
        title="Reset AI Digital Twin Profile"
        description="This permanently clears your learned routines, long-term projects, goals, and approved preferences back to clean defaults."
        confirmLabel="Reset Profile"
        danger
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={handleResetTwin}
      />
    </div>
  );
};
