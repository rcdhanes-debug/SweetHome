import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

// Auto-disables after tomorrow night (Jan 1, 2027 23:59:59 IST)
const NY_START_MS = new Date('2026-12-31T00:00:00+05:30').getTime();
const NY_END_MS = new Date('2027-01-01T23:59:59+05:30').getTime();
const DISMISS_KEY = 'homehq_ny2027_dismissed';

const CONFETTI_COLORS = ['#facc15', '#fde047', '#f59e0b', '#38bdf8', '#a78bfa', '#f8fafc'];

const PALETTES = [
  ['#fff4b8', '#ffd54f', '#f59e0b'], // warm gold / willow
  ['#ffe4e6', '#fb7185', '#f43f5e'], // crimson rose
  ['#e0f2fe', '#38bdf8', '#6366f1'], // electric sapphire
  ['#dcfce7', '#4ade80', '#facc15'], // emerald & gold
  ['#f3e8ff', '#c084fc', '#f472b6'], // royal violet
  ['#ffedd5', '#fb923c', '#ef4444']  // fiery amber
];

function createSpark(w, h, scatterY = false) {
  const isRibbon = Math.random() < 0.4;
  return {
    x: Math.random() * w,
    y: scatterY ? Math.random() * h : -12 - Math.random() * 40,
    size: isRibbon ? 3.5 + Math.random() * 3.5 : 1.8 + Math.random() * 2,
    isRibbon,
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    speedY: 0.3 + Math.random() * 0.45,
    swayAmp: 0.2 + Math.random() * 0.4,
    swayFreq: 0.009 + Math.random() * 0.011,
    phase: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.025,
    opacity: 0.16 + Math.random() * 0.2
  };
}

function createRocket(w, h) {
  const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
  const shellTypes = ['chrysanthemum', 'willow', 'ring'];
  const shell = shellTypes[Math.floor(Math.random() * shellTypes.length)];
  const startX = w * (0.14 + Math.random() * 0.72);
  const apexY = h * (0.15 + Math.random() * 0.26);
  const travel = h - apexY;
  // Choose realistic launch speed that naturally slows to near-zero at apex
  const speed = Math.sqrt(2 * 0.22 * travel) * (0.98 + Math.random() * 0.08);
  return {
    x: startX,
    y: h + 8,
    vx: (Math.random() - 0.5) * 1.9,
    vy: -speed,
    wobblePhase: Math.random() * Math.PI * 2,
    palette,
    shell,
    trail: []
  };
}

function createBurst(x, y, palette, shell) {
  const particles = [];
  const primary = palette[1];
  const core = palette[0];
  const deep = palette[2];

  if (shell === 'willow') {
    const count = 56;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
      const speed = (1.6 + Math.random() * 3.8);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 0.968,
        gravity: 0.09,
        life: 1,
        decay: 0.0085 + Math.random() * 0.006,
        size: 1.6 + Math.random() * 1.4,
        color: i % 4 === 0 ? '#fff4b8' : '#f59e0b',
        twinkle: true,
        trail: []
      });
    }
  } else if (shell === 'ring') {
    const outer = 40;
    for (let i = 0; i < outer; i += 1) {
      const angle = (Math.PI * 2 * i) / outer + (Math.random() - 0.5) * 0.05;
      const speed = 4.2 + (Math.random() - 0.5) * 0.35;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 0.962,
        gravity: 0.06,
        life: 1,
        decay: 0.013 + Math.random() * 0.007,
        size: 1.9 + Math.random() * 1.2,
        color: primary,
        twinkle: true,
        trail: []
      });
    }
    const inner = 22;
    for (let i = 0; i < inner; i += 1) {
      const angle = (Math.PI * 2 * i) / inner;
      const speed = 2.0 + Math.random() * 0.35;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 0.96,
        gravity: 0.05,
        life: 1,
        decay: 0.016 + Math.random() * 0.008,
        size: 1.6,
        color: core,
        twinkle: false,
        trail: []
      });
    }
  } else {
    // Chrysanthemum spherical burst with varied velocity layers
    const count = 68;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const layer = Math.random();
      const speed = layer < 0.3 ? 1.2 + Math.random() * 1.8 : 2.8 + Math.random() * 3.6;
      const color = layer < 0.25 ? core : layer < 0.7 ? primary : deep;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 0.958,
        gravity: 0.068,
        life: 1,
        decay: 0.011 + Math.random() * 0.009,
        size: 1.5 + Math.random() * 1.8,
        color,
        twinkle: Math.random() < 0.55,
        trail: []
      });
    }
  }

  return particles;
}

export default function NewYear2027() {
  const canvasRef = useRef(null);
  const rocketsRef = useRef([]);
  const burstsRef = useRef([]);
  const flashesRef = useRef([]);
  const embersRef = useRef([]);
  const lastLaunchRef = useRef(0);
  const sizeRef = useRef({ w: 1200, h: 800 });
  const burstTimerRef = useRef(null);
  const [burstTextKey, setBurstTextKey] = useState(0);

  const now = Date.now();
  const isActive = now >= NY_START_MS && now <= NY_END_MS;

  const [bannerOpen, setBannerOpen] = useState(() => {
    try {
      return !sessionStorage.getItem(DISMISS_KEY);
    } catch (_) {
      return true;
    }
  });

  const handleDismiss = (e) => {
    e.stopPropagation();
    setBannerOpen(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch (_) {}
  };

  const launchCrackers = useCallback((count = 3) => {
    const nowTs = Date.now();
    if (nowTs - lastLaunchRef.current < 320) return;
    lastLaunchRef.current = nowTs;
    setBurstTextKey((k) => k + 1);
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    // After 2s sharp display, turn "HAPPY 2027" into a giant center firework burst!
    burstTimerRef.current = setTimeout(() => {
      setBurstTextKey(0);
      const { w, h } = sizeRef.current;
      const cx = w / 2;
      const cy = h / 2;
      const offsets = [-120, 0, 120];
      offsets.forEach((dx, idx) => {
        const pal = PALETTES[Math.floor(Math.random() * PALETTES.length)];
        const shell = idx === 1 ? 'chrysanthemum' : idx === 0 ? 'ring' : 'willow';
        flashesRef.current.push({ x: cx + dx, y: cy, radius: 130, color: pal[1], life: 1 });
        burstsRef.current.push(...createBurst(cx + dx, cy, pal, shell));
      });
    }, 2000);
    for (let i = 0; i < count; i += 1) {
      setTimeout(() => {
        const { w, h } = sizeRef.current;
        rocketsRef.current.push(createRocket(w, h));
      }, i * 160);
    }
  }, []);

  useEffect(() => () => {
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
  }, []);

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
      sizeRef.current = { w: width, h: height };
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const count = width <= 640 ? 10 : 16;
    const sparks = Array.from({ length: count }, () => createSpark(width, height, true));

    let rafId = null;
    let paused = document.hidden;
    let tick = 0;

    const onVisibility = () => {
      paused = document.hidden;
      if (!paused && rafId === null) rafId = requestAnimationFrame(render);
    };

    const render = () => {
      if (paused) {
        rafId = null;
        return;
      }
      tick += 1;
      ctx.clearRect(0, 0, width, height);

      // 1. Subtle drifting confetti
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < sparks.length; i += 1) {
        const s = sparks[i];
        s.y += s.speedY;
        s.x += Math.sin(tick * s.swayFreq + s.phase) * s.swayAmp;
        s.rot += s.rotSpeed;

        if (s.y > height + 20) {
          sparks[i] = createSpark(width, height, false);
          continue;
        }
        if (s.x > width + 20) s.x = -20;
        else if (s.x < -20) s.x = width + 20;

        ctx.save();
        ctx.globalAlpha = s.opacity;
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.fillStyle = s.color;
        if (s.isRibbon) ctx.fillRect(-s.size / 2, -s.size * 0.25, s.size, s.size * 0.5);
        else {
          ctx.beginPath();
          ctx.arc(0, 0, s.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Additive blending for realistic bright firework glow
      ctx.globalCompositeOperation = 'lighter';

      // 2. Detonation flash halos
      const nextFlashes = [];
      for (const f of flashesRef.current) {
        f.life -= 0.08;
        if (f.life <= 0) continue;
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius * (1.25 - f.life * 0.3));
        grad.addColorStop(0, `rgba(255, 255, 240, ${f.life * 0.75})`);
        grad.addColorStop(0.35, `${f.color}${Math.round(f.life * 110).toString(16).padStart(2, '0')}`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * (1.25 - f.life * 0.3), 0, Math.PI * 2);
        ctx.fill();
        nextFlashes.push(f);
      }
      flashesRef.current = nextFlashes;

      // 3. Rocket exhaust embers
      const nextEmbers = [];
      for (const e of embersRef.current) {
        e.x += e.vx;
        e.y += e.vy;
        e.vy += 0.05;
        e.life -= e.decay;
        if (e.life <= 0) continue;
        ctx.globalAlpha = e.life * 0.65;
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size * e.life, 0, Math.PI * 2);
        ctx.fill();
        nextEmbers.push(e);
      }
      embersRef.current = nextEmbers;

      // 4. Rising rockets with realistic deceleration & wobble
      const nextRockets = [];
      for (const r of rocketsRef.current) {
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 14) r.trail.shift();

        r.wobblePhase += 0.35;
        r.x += r.vx + Math.sin(r.wobblePhase) * 0.35;
        r.y += r.vy;
        r.vy += 0.22; // real gravity slowing rocket toward apex

        // Shed glowing exhaust sparks
        for (let e = 0; e < 2; e += 1) {
          embersRef.current.push({
            x: r.x + (Math.random() - 0.5) * 2,
            y: r.y + 2,
            vx: (Math.random() - 0.5) * 1.1,
            vy: 0.5 + Math.random() * 1.4,
            life: 0.85,
            decay: 0.04 + Math.random() * 0.025,
            size: 1.5 + Math.random() * 1.2,
            color: e === 0 ? '#fde68a' : r.palette[1]
          });
        }

        // Smooth tapered trail line
        if (r.trail.length > 1) {
          for (let t = 1; t < r.trail.length; t += 1) {
            const frac = t / r.trail.length;
            ctx.globalAlpha = frac * 0.72;
            ctx.strokeStyle = t > r.trail.length - 4 ? '#fffbeb' : r.palette[1];
            ctx.lineWidth = frac * 2.8;
            ctx.beginPath();
            ctx.moveTo(r.trail[t - 1].x, r.trail[t - 1].y);
            ctx.lineTo(r.trail[t].x, r.trail[t].y);
            ctx.stroke();
          }
        }

        // Bright rocket nose
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2);
        ctx.fill();

        // Explode right at apex!
        if (r.vy >= -0.9) {
          flashesRef.current.push({ x: r.x, y: r.y, radius: 95, color: r.palette[1], life: 1 });
          burstsRef.current.push(...createBurst(r.x, r.y, r.palette, r.shell));
        } else {
          nextRockets.push(r);
        }
      }
      rocketsRef.current = nextRockets;

      // 5. Realistic firework burst particles with curved trails & twinkle
      const nextBursts = [];
      for (const p of burstsRef.current) {
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 7) p.trail.shift();

        p.x += p.vx;
        p.y += p.vy;
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.life -= p.decay;

        if (p.life <= 0) continue;

        const flicker = p.twinkle && p.life < 0.45 && Math.random() < 0.35 ? 0.25 : 1;

        if (p.trail.length > 1) {
          ctx.globalAlpha = p.life * 0.65 * flicker;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.8, p.size * p.life * 0.85);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.trail[0].x, p.trail[0].y);
          for (let t = 1; t < p.trail.length; t += 1) {
            ctx.lineTo(p.trail[t].x, p.trail[t].y);
          }
          ctx.stroke();
        }

        ctx.globalAlpha = Math.min(1, p.life * 1.15) * flicker;
        ctx.fillStyle = p.life > 0.72 ? '#ffffff' : p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.size * (0.4 + p.life * 0.6)), 0, Math.PI * 2);
        ctx.fill();

        nextBursts.push(p);
      }
      burstsRef.current = nextBursts;

      ctx.globalCompositeOperation = 'source-over';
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

  return (
    <>
      <canvas ref={canvasRef} className="ny2027-canvas" aria-hidden="true" />
      {burstTextKey > 0 && (
        <div key={burstTextKey} className="ny2027-burst" aria-hidden="true">
          <span className="ny2027-burst__ring" />
          <span className="ny2027-burst__ring ny2027-burst__ring--2" />
          <div className="ny2027-burst__text">
            <span className="ny2027-burst__happy">HAPPY</span>
            <span className="ny2027-burst__year">2027</span>
          </div>
        </div>
      )}
      {bannerOpen && (
        <div
          className="ny2027-pill"
          role="button"
          tabIndex={0}
          aria-label="Happy New Year 2027 — hover or tap to launch fireworks"
          style={{ cursor: 'pointer' }}
          onMouseEnter={() => launchCrackers(2)}
          onClick={() => launchCrackers(3)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              launchCrackers(3);
            }
          }}
        >
          <Sparkles size={13} className="ny2027-pill__icon" />
          <span>Happy New Year <strong>2027</strong></span>
          <button
            type="button"
            className="ny2027-fire-btn"
            onClick={(e) => {
              e.stopPropagation();
              launchCrackers(3);
            }}
            aria-label="Launch New Year fireworks"
          >
            <span className="ny2027-fire-btn__emoji" aria-hidden="true">🎆</span>
            <span>Fire</span>
          </button>
          <button
            type="button"
            className="ny2027-pill__close"
            onClick={handleDismiss}
            aria-label="Dismiss New Year banner"
          >
            <X size={12} />
          </button>
        </div>
      )}
    </>
  );
}
