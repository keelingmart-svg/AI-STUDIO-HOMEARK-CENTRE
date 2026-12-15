import React, {useEffect, useRef} from 'react';
import type {DatapadTheme} from '../types/homeark';

interface HolographicCoreProps {
  persona: 'ark' | 'nova';
  theme: DatapadTheme;
  state: 'idle' | 'listening' | 'thinking' | 'speaking' | 'locked';
  audioLevel?: number;
  size?: number;
}

const THEME_COLORS: Record<DatapadTheme, {primary: string; accent: string}> = {
  data: {primary: '#06b6d4', accent: '#f59e0b'},
  imperial: {primary: '#e11d48', accent: '#d97706'},
  scout: {primary: '#10b981', accent: '#14b8a6'},
};

export const HolographicCore: React.FC<HolographicCoreProps> = ({
  persona,
  theme,
  state,
  audioLevel = 0,
  size = 180,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    let rafId = 0;
    let phase = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const colors =
      persona === 'nova'
        ? {primary: '#818cf8', accent: '#c084fc'}
        : THEME_COLORS[theme];

    const drawHex = (cx: number, cy: number, r: number, rot: number) => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + rot;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    const render = () => {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const speed =
        state === 'thinking'
          ? 0.032
          : state === 'speaking'
            ? 0.024
            : state === 'listening'
              ? 0.018
              : state === 'locked'
                ? 0.002
                : 0.008;

      if (!reducedMotion) phase += speed;

      const energy =
        state === 'listening'
          ? Math.max(0.18, audioLevel)
          : state === 'speaking'
            ? 0.35 + Math.abs(Math.sin(phase * 4.5)) * 0.45
            : state === 'thinking'
              ? 0.25 + Math.abs(Math.sin(phase * 2.5)) * 0.2
              : 0.05;

      const baseR = size * 0.36;

      // Subtle radial depth halo
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
      grad.addColorStop(0, `${colors.primary}${state === 'locked' ? '14' : '30'}`);
      grad.addColorStop(0.65, `${colors.primary}08`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
      ctx.fill();

      if (persona === 'ark') {
        // Outer calibrated tick ring
        const ticks = 36;
        for (let i = 0; i < ticks; i++) {
          const a = (Math.PI * 2 * i) / ticks + phase * 0.25;
          const isMajor = i % 6 === 0;
          const r1 = baseR * 1.12;
          const r2 = r1 + (isMajor ? 8 : 4) + (state === 'listening' ? energy * 5 : 0);
          ctx.strokeStyle = isMajor ? colors.primary : `${colors.primary}55`;
          ctx.lineWidth = isMajor ? 1.5 : 1;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
          ctx.stroke();
        }

        // Primary angular hex frame
        drawHex(cx, cy, baseR * (0.95 + energy * 0.08), phase * 0.4 - Math.PI / 6);
        ctx.strokeStyle = state === 'locked' ? '#475569' : colors.primary;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Counter-rotating inner hex lattice
        drawHex(cx, cy, baseR * (0.64 + energy * 0.12), -phase * 0.75);
        ctx.strokeStyle = `${colors.accent}cc`;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // Audio-reactive waveform spokes
        const spokes = 12;
        for (let i = 0; i < spokes; i++) {
          const a = (Math.PI * 2 * i) / spokes - phase * 0.5;
          const wave = Math.sin(phase * 5 + i * 1.1) * energy * (baseR * 0.26);
          const inner = baseR * 0.24;
          const outer = baseR * 0.42 + Math.abs(wave);
          ctx.strokeStyle = `${colors.primary}aa`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
          ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
          ctx.stroke();
        }

        // Central core node
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(4, size * 0.048 + energy * 4), 0, Math.PI * 2);
        ctx.fillStyle = colors.primary;
        ctx.fill();
      } else {
        // N.O.V.A. distinct harmonic orbital rings
        for (let ring = 0; ring < 3; ring++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(phase * (ring % 2 === 0 ? 0.6 : -0.45) + (ring * Math.PI) / 3);
          ctx.scale(1, 0.48 + ring * 0.14);
          ctx.beginPath();
          ctx.arc(0, 0, baseR * (0.78 + ring * 0.14 + energy * 0.08), 0, Math.PI * 2);
          ctx.strokeStyle =
            state === 'locked'
              ? '#47556988'
              : ring === 1
                ? `${colors.accent}cc`
                : `${colors.primary}aa`;
          ctx.lineWidth = ring === 0 ? 1.8 : 1.2;
          ctx.stroke();
          ctx.restore();
        }

        // Outer precision dashed perimeter
        ctx.save();
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * 1.14, 0, Math.PI * 2);
        ctx.strokeStyle = state === 'locked' ? '#47556966' : `${colors.primary}66`;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();

        // Central diamond core
        const d = size * 0.085 + energy * 4;
        ctx.beginPath();
        ctx.moveTo(cx, cy - d);
        ctx.lineTo(cx + d, cy);
        ctx.lineTo(cx, cy + d);
        ctx.lineTo(cx - d, cy);
        ctx.closePath();
        ctx.fillStyle = state === 'locked' ? '#475569' : colors.primary;
        ctx.fill();
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => cancelAnimationFrame(rafId);
  }, [persona, theme, state, audioLevel, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{width: size, height: size}}
      aria-label={`${persona === 'ark' ? 'A.R.K.' : 'N.O.V.A.'} holographic core (${state})`}
      className="block shrink-0"
    />
  );
};
