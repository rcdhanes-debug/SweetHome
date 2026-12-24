import { useEffect, useRef } from 'react';

// Auto-disables after 2 weeks (Dec 21, 2026 → Jan 4, 2027 23:59:59 IST)
const SNOW_START_MS = new Date('2026-12-21T00:00:00+05:30').getTime();
const SNOW_END_MS = new Date('2027-01-04T23:59:59+05:30').getTime();

function createCrystalSprite(variant) {
  const size = 48;
  const half = size / 2;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  ctx.translate(half, half);
  ctx.strokeStyle = 'rgba(248, 252, 255, 0.95)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(186, 230, 253, 0.65)';
  ctx.shadowBlur = 4;

  const armLen = 17;
  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);

    // Main arm
    ctx.lineWidth = variant === 0 ? 1.8 : 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -armLen);
    ctx.stroke();

    // Upper chevron branches
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -armLen * 0.62);
    ctx.lineTo(-5.5, -armLen * 0.85);
    ctx.moveTo(0, -armLen * 0.62);
    ctx.lineTo(5.5, -armLen * 0.85);
    ctx.stroke();

    if (variant === 0) {
      // Lower secondary branches for detailed crystal
      ctx.beginPath();
      ctx.moveTo(0, -armLen * 0.34);
      ctx.lineTo(-4.2, -armLen * 0.5);
      ctx.moveTo(0, -armLen * 0.34);
      ctx.lineTo(4.2, -armLen * 0.5);
      ctx.stroke();
    } else {
      // Tiny diamond tips
      ctx.beginPath();
      ctx.arc(0, -armLen, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Soft center star
  ctx.beginPath();
  ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();

  return off;
}

function createFlake(w, h, scatterY = false) {
  const isCrystal = Math.random() < 0.62;
  const depth = isCrystal ? 0.35 + Math.random() * 0.65 : Math.random() * 0.45;
  const size = isCrystal ? 9 + depth * 11 : 2 + depth * 3.5;
  return {
    x: Math.random() * w,
    y: scatterY ? Math.random() * h : -size - Math.random() * 30,
    size,
    depth,
    isCrystal,
    variant: Math.random() < 0.5 ? 0 : 1,
    speedY: 0.3 + depth * 0.65 + Math.random() * 0.15,
    swayAmp: 0.25 + depth * 0.45,
    swayFreq: 0.008 + Math.random() * 0.01,
    phase: Math.random() * Math.PI * 2,
    rotation: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.012,
    opacity: isCrystal ? 0.1 + depth * 0.16 : 0.08 + depth * 0.12
  };
}

export default function Snowfall() {
  const canvasRef = useRef(null);
  const now = Date.now();
  const isActive = now >= SNOW_START_MS && now <= SNOW_END_MS;

  useEffect(() => {
    if (!isActive || typeof window === 'undefined') return undefined;

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;

    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const sprites = [createCrystalSprite(0), createCrystalSprite(1)];
    const flakeCount = width <= 640 ? 10 : 18;
    const flakes = Array.from({ length: flakeCount }, () => createFlake(width, height, true));

    let rafId = null;
    let paused = document.hidden;
    let tick = 0;

    const onVisibility = () => {
      paused = document.hidden;
      if (!paused && rafId === null) {
        rafId = requestAnimationFrame(render);
      }
    };

    const render = () => {
      if (paused) {
        rafId = null;
        return;
      }

      tick += 1;
      const wind = Math.sin(tick * 0.004) * 0.4 + Math.sin(tick * 0.011) * 0.15;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.y += f.speedY;
        f.x += Math.sin(tick * f.swayFreq + f.phase) * f.swayAmp + wind * (0.4 + f.depth * 0.7);
        f.rotation += f.rotSpeed;

        if (f.y > height + f.size * 2) {
          flakes[i] = createFlake(width, height, false);
          continue;
        }
        if (f.x > width + f.size * 2) f.x = -f.size * 2;
        else if (f.x < -f.size * 2) f.x = width + f.size * 2;

        ctx.globalAlpha = f.opacity;
        if (f.isCrystal) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rotation);
          ctx.drawImage(sprites[f.variant], -f.size / 2, -f.size / 2, f.size, f.size);
          ctx.restore();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(render);
    };

    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(render);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isActive]);

  if (!isActive) return null;

  return <canvas ref={canvasRef} className="snowfall-layer" aria-hidden="true" />;
}
