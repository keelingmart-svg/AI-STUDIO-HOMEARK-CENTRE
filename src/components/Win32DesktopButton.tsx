import React, {useState} from 'react';
import {Check, Copy, Download, Minus, Monitor, Square, X} from 'lucide-react';

const BUILD_COMMAND = '.\\scripts\\build-win32.ps1';

export const Win32DesktopButton: React.FC = () => {
  const [showModal, setShowModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const win32 = typeof window !== 'undefined' ? window.homearkWin32 : undefined;

  // Inside the native Win32 Electron shell: render native frameless window controls
  if (win32?.isWin32Desktop) {
    return (
      <div
        className="flex items-center gap-1 shrink-0"
        style={{WebkitAppRegion: 'no-drag'} as React.CSSProperties}
      >
        <button
          type="button"
          onClick={() => win32.windowControl('minimize')}
          className="p-2 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label="Minimize window"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => win32.windowControl('maximize')}
          className="p-2 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label="Maximize or restore window"
        >
          <Square className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => win32.windowControl('close')}
          className="p-2 text-slate-300 hover:bg-rose-600/80 hover:text-white cursor-pointer"
          aria-label="Close HomeArk Command"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(BUILD_COMMAND);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong px-3.5 py-2 text-xs font-semibold tracking-wide hud-primary-text transition-colors hover:bg-white/5 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Build Win32 .exe</span>
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="win32-build-title"
        >
          <div className="datapad-panel w-full max-w-lg p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Monitor className="h-5 w-5 hud-primary-text" />
                <h3 id="win32-build-title" className="font-display text-lg font-semibold">
                  Build Windows 11 Win32 Installer (.exe)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close Win32 build instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-300">
              <p>
                HomeArk Command includes a hardened Win32 Electron shell (
                <span className="font-mono text-slate-100">electron/main.cjs</span>,{' '}
                <span className="font-mono text-slate-100">electron/preload.cjs</span>,{' '}
                <span className="font-mono text-slate-100">electron-builder.yml</span>) with native
                system tray, always-on-top Desktop Overlay mode, multi-monitor DPI awareness,
                Windows startup toggle, and direct <span className="font-mono text-slate-100">H:\</span>{' '}
                Explorer launch.
              </p>

              <ol className="list-decimal space-y-1.5 pl-5 text-slate-200">
                <li>Download or export this project onto your Windows 11 workstation (Node.js 22+).</li>
                <li>Open PowerShell in the project folder and run the Win32 build script:</li>
              </ol>

              <div className="border hud-border bg-black/50 p-3 flex items-center justify-between gap-3">
                <code className="font-mono text-xs hud-primary-text">{BUILD_COMMAND}</code>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 border hud-border px-2.5 py-1 text-xs text-slate-200 hover:bg-white/5 shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-slate-400">
                Output installer:{' '}
                <span className="font-mono text-slate-200">
                  release\HomeArk-Command-Setup-0.0.0-win32-x64.exe
                </span>
              </p>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="datapad-chamfer-sm border hud-border-strong px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/5 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
