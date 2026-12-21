// Auto-disables after 2 weeks (Dec 21, 2026 → Jan 4, 2027 23:59:59 IST)
const START_MS = new Date('2026-12-21T00:00:00+05:30').getTime();
const END_MS = new Date('2027-01-04T23:59:59+05:30').getTime();

export default function HangingSnowman({ variant = 'desktop' }) {
  const now = Date.now();
  if (now < START_MS || now > END_MS) return null;

  const isCompact = variant === 'mobile' || variant === 'brand';
  const width = isCompact ? 34 : 44;
  const height = isCompact ? 58 : 66;

  return (
    <div
      className={`hanging-snowman hanging-snowman--${variant}`}
      aria-hidden="true"
    >
      <svg
        width={width}
        height={height}
        viewBox="0 0 60 90"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id={`snowBody-${variant}`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="75%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </radialGradient>
        </defs>

        {/* Hanging string */}
        <line x1="30" y1="0" x2="30" y2="20" stroke="rgba(226, 232, 240, 0.55)" strokeWidth="1.5" strokeDasharray="2 2" />
        {/* Ornament ring */}
        <circle cx="30" cy="21" r="3" stroke="#fbbf24" strokeWidth="1.6" fill="none" />

        {/* Twig arms */}
        <path d="M16 56 L5 48 M8 50 L4 52" stroke="#92400e" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M44 56 L55 48 M52 50 L56 52" stroke="#92400e" strokeWidth="2.2" strokeLinecap="round" />

        {/* Bottom body */}
        <circle cx="30" cy="65" r="16" fill={`url(#snowBody-${variant})`} stroke="rgba(148, 163, 184, 0.35)" strokeWidth="1" />
        {/* Coal buttons */}
        <circle cx="30" cy="59" r="1.8" fill="#1e293b" />
        <circle cx="30" cy="66" r="1.8" fill="#1e293b" />
        <circle cx="30" cy="73" r="1.8" fill="#1e293b" />

        {/* Head */}
        <circle cx="30" cy="40" r="12" fill={`url(#snowBody-${variant})`} stroke="rgba(148, 163, 184, 0.35)" strokeWidth="1" />

        {/* Red scarf */}
        <path d="M19 49 Q30 55 41 49" stroke="#ef4444" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M35 51 L38 63" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
        <circle cx="38" cy="63" r="1.6" fill="#fef2f2" />

        {/* Santa hat */}
        <path d="M20 33 Q30 16 42 30 L40 34 Z" fill="#ef4444" />
        <rect x="19" y="30" width="22" height="5" rx="2.5" fill="#f8fafc" />
        <circle cx="43" cy="28" r="3.4" fill="#f8fafc" />

        {/* Eyes */}
        <circle cx="26" cy="39" r="1.5" fill="#0f172a" />
        <circle cx="34" cy="39" r="1.5" fill="#0f172a" />
        {/* Rosy cheeks */}
        <circle cx="23.5" cy="42.5" r="1.8" fill="rgba(248, 113, 113, 0.45)" />
        <circle cx="36.5" cy="42.5" r="1.8" fill="rgba(248, 113, 113, 0.45)" />
        {/* Carrot nose */}
        <path d="M30 40.5 L37.5 42.5 L30 43.2 Z" fill="#f97316" />
        {/* Smile */}
        <path d="M26.5 45 Q30 47.5 33.5 45" stroke="#1e293b" strokeWidth="1.2" strokeLinecap="round" fill="none" />
      </svg>
    </div>
  );
}
