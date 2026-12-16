import React from 'react';
import {Minus, Monitor, Square, X} from 'lucide-react';

interface Win32DesktopButtonProps {
  version?: string;
}

export const Win32DesktopButton: React.FC<Win32DesktopButtonProps> = ({version = '1.4.0'}) => {
  const win32 = typeof window !== 'undefined' ? window.homearkWin32 : undefined;

  // Inside the native Windows 11 C# WebView2 host: render version + window controls
  if (win32?.isWin32Desktop) {
    return (
      <div
        className="flex items-center gap-1.5 shrink-0"
        style={{WebkitAppRegion: 'no-drag'} as React.CSSProperties}
      >
        <span className="font-mono text-[11px] hud-muted-text pr-1.5">v{version}</span>
        <button
          type="button"
          onClick={() => win32.windowControl('minimize')}
          className="p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label="Minimize window"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => win32.windowControl('maximize')}
          className="p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label="Maximize or restore window"
        >
          <Square className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => win32.windowControl('close')}
          className="p-1.5 text-slate-300 hover:bg-rose-600/80 hover:text-white cursor-pointer"
          aria-label="Close HomeArk Command"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  // Cloud preview runtime: honest desktop-required badge (zero clipboard or browser-deploy modal)
  return (
    <div className="inline-flex items-center gap-2 border hud-border px-3 py-1.5 text-xs text-slate-300 whitespace-nowrap shrink-0">
      <Monitor className="h-3.5 w-3.5 hud-primary-text" />
      <span>Requires Windows desktop</span>
      <span className="font-mono text-[11px] hud-muted-text">v{version}</span>
    </div>
  );
};
