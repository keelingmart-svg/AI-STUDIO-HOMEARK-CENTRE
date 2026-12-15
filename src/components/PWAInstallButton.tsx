import React, {useState} from 'react';
import {Download, Monitor, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Automatically suppress when running in installed standalone PWA window
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong px-3.5 py-2 text-xs font-semibold tracking-wide hud-primary-text transition-colors hover:bg-white/5 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{isInstallable ? 'Install Windows App' : 'Install PWA'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="datapad-panel w-full max-w-md p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Monitor className="h-5 w-5 hud-primary-text" />
                <h3 id="pwa-install-guide-title" className="font-display text-lg font-semibold">
                  Install HomeArk Command on Windows 11
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close installation guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-4 space-y-2 text-sm text-slate-300">
                <p>1. Open HomeArk Command in Safari directly.</p>
                <p>2. Tap the Share button and choose Add to Home Screen.</p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-slate-300">
                <p>
                  Browser direct-install prompts activate when HomeArk Command is opened in its own
                  top-level Edge or Chrome tab (not inside an embedded preview frame).
                </p>
                <ol className="list-decimal space-y-1.5 pl-5 text-slate-200">
                  <li>Open the app URL directly in Microsoft Edge or Google Chrome on Windows 11.</li>
                  <li>
                    Click the <strong className="text-white">Install HomeArk Command</strong> icon in
                    the address bar, or open menu → Apps → Install this site as an app.
                  </li>
                  <li>
                    Enable <strong className="text-white">Pin to taskbar</strong> and{' '}
                    <strong className="text-white">Auto-start on device login</strong> for dedicated
                    HUD recovery.
                  </li>
                </ol>
              </div>
            )}

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="datapad-chamfer-sm border hud-border-strong px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/5 cursor-pointer"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
