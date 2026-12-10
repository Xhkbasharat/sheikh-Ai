import React from 'react';
import { AlertTriangle, ShieldCheck, X } from 'lucide-react';

interface ConfirmActionModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  impactSummary?: string;
  confirmLabel?: string;
  danger?: boolean;
  isProcessing?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  isOpen,
  title,
  description,
  impactSummary,
  confirmLabel = 'Confirm Action',
  danger = false,
  isProcessing = false,
  onCancel,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div onClick={onCancel} className="fixed inset-0 bg-black/75 backdrop-blur-xs" />
      <div className="relative z-10 w-full max-w-md rounded-2xl bg-[#0B101B] border border-slate-700/80 shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`p-2 rounded-lg border ${
                danger
                  ? 'bg-rose-950/60 border-rose-500/40 text-rose-400'
                  : 'bg-amber-950/50 border-amber-500/40 text-amber-300'
              }`}
            >
              {danger ? <AlertTriangle size={18} /> : <ShieldCheck size={18} />}
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
              <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Explicit Operator Confirmation
              </p>
            </div>
          </div>
          <button
            onClick={onCancel}
            disabled={isProcessing}
            className="text-slate-400 hover:text-slate-200 p-1 rounded hover:bg-slate-800 transition-colors"
            aria-label="Close confirmation dialog"
          >
            <X size={16} />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">{description}</p>

        {impactSummary && (
          <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
            {impactSummary}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isProcessing}
            className="px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isProcessing}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all disabled:opacity-50 ${
              danger
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
            }`}
          >
            {isProcessing ? 'Executing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
