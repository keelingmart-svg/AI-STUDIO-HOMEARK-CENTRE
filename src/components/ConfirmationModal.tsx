import React from 'react';
import {AlertTriangle, ShieldCheck, X} from 'lucide-react';

interface ConfirmationModalProps {
  open: boolean;
  title: string;
  description: string;
  risk: 'low' | 'medium' | 'high';
  previewPayload?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  open,
  title,
  description,
  risk,
  previewPayload,
  confirmLabel,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="datapad-panel w-full max-w-lg p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {risk === 'high' ? (
              <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
            ) : (
              <ShieldCheck className="h-5 w-5 hud-primary-text shrink-0" />
            )}
            <h3 id="confirm-modal-title" className="font-display text-lg font-semibold">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
            aria-label="Cancel action"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-300">{description}</p>

        {previewPayload && (
          <div className="mt-4">
            <div className="text-xs font-medium text-amber-300">
              Outbound Payload Preview (Inspect Before Approval)
            </div>
            <pre className="mt-1.5 max-h-44 overflow-auto border hud-border bg-black/50 p-3 font-mono text-xs text-slate-200 whitespace-pre-wrap">
              {previewPayload}
            </pre>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="border hud-border px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`datapad-chamfer-sm px-4 py-2 text-xs font-semibold cursor-pointer ${
              risk === 'high'
                ? 'border border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border hud-border-strong bg-white/10 hud-primary-text hover:bg-white/15'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
