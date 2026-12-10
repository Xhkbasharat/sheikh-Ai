import React, { useState } from 'react';
import { Lock, ShieldCheck, Unlock, KeyRound, Loader2, AlertTriangle } from 'lucide-react';
import { authorityApi, AuthorityStatusPayload } from '../services/authorityApi';

interface OwnerLockOverlayProps {
  authorityStatus: AuthorityStatusPayload;
  onUnlocked: (status: AuthorityStatusPayload) => void;
  onFirebaseSignIn?: () => void;
}

export const OwnerLockOverlay: React.FC<OwnerLockOverlayProps> = ({
  authorityStatus,
  onUnlocked,
  onFirebaseSignIn,
}) => {
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!authorityStatus.isLocked) return null;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await authorityApi.unlock(passcode.trim() || undefined);
      setPasscode('');
      onUnlocked(res.status);
    } catch (err: any) {
      setError(err?.message || 'Unable to verify owner credentials.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#02050e]/94 backdrop-blur-md p-4">
      <div className="w-full max-w-md rounded-2xl border border-sky-400/25 bg-[#060f22] p-6 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-sky-500/12 border border-sky-400/30 flex items-center justify-center text-sky-300">
            <Lock size={20} />
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-sky-300">
              Master Authority Lock
            </div>
            <h2 className="text-base font-semibold text-slate-100">
              SHEIKH AI Is Locked
            </h2>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          All system commands, device integrations, and modifications are suspended until verified by the owner.
        </p>

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
            <AlertTriangle size={14} className="shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleUnlock} className="space-y-3">
          {authorityStatus.passcodeConfigured && (
            <div>
              <label className="text-[11px] font-mono text-slate-400 block mb-1.5">
                Owner Master Passcode
              </label>
              <div className="relative">
                <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter owner passcode..."
                  autoFocus
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#030916] border border-sky-400/25 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || (authorityStatus.passcodeConfigured && !passcode.trim() && !authorityStatus.isFirebaseOwner)}
            className="w-full py-2.5 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-45 transition-colors"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Unlock size={14} />}
            <span>Unlock SHEIKH AI</span>
          </button>
        </form>

        {!authorityStatus.isFirebaseOwner && onFirebaseSignIn && (
          <button
            type="button"
            onClick={onFirebaseSignIn}
            className="w-full py-2 px-3 rounded-xl border border-slate-700 hover:border-sky-400/40 text-xs text-slate-300 flex items-center justify-center gap-2 transition-colors"
          >
            <ShieldCheck size={14} className="text-sky-400" />
            <span>Verify with Owner Google Account</span>
          </button>
        )}
      </div>
    </div>
  );
};
