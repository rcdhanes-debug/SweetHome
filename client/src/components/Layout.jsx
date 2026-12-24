import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { House, Wallet, Receipt, CalendarDays, ClipboardList, ShieldCheck, Users, CalendarClock, CheckCircle2, HandCoins, Landmark, Trophy } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { greeting } from '../utils/format';
import NotificationBell from './NotificationBell';
import HangingSnowman from './HangingSnowman';

const NAV = [
  { to: '/dashboard', label: 'Home', icon: House },
  { to: '/collection', label: 'Collection', icon: Wallet },
  { to: '/expenses', label: 'Expenses', icon: Receipt },
  { to: '/redeem', label: 'Redeem', icon: HandCoins },
  { to: '/chores', label: 'Schedule', icon: CalendarDays },
  { to: '/noticeboard', label: 'Board', icon: ClipboardList },
  { to: '/calendar', label: 'Calendar', icon: CalendarClock },
  { to: '/scorecard', label: 'Scorecard', icon: Trophy },
  { to: '/members', label: 'Members', icon: Users }
];

const PARTICLES = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  left: `${(i * 83) % 100}%`,
  size: 2 + ((i * 3) % 5),
  duration: 15 + ((i * 5) % 13),
  delay: -((i * 7) % 18),
  drift: `${((i % 3) - 1) * 44}px`
}));

function NavItems({ renderItem, placement, hide = [] }) {
  return NAV.filter(({ to }) => !hide.includes(to)).map(({ to, label, icon: Icon }) =>
    renderItem ? renderItem(to, label, Icon, placement) : null
  );
}

export default function Layout() {
  const { isAdmin } = useAuth();
  const { funding } = useApp();
  const location = useLocation();
  const reduced = useReducedMotion();

  const pageTitles = {
    '/dashboard': 'Overview',
    '/collection': 'Collection',
    '/redeem': 'Redeem',
    '/dues': 'Dues & Payoff',
    '/print': 'Monthly Report',
    '/expenses': 'Expenses',
    '/chores': 'Schedule',
    '/noticeboard': 'Noticeboard',
    '/members': 'Members',
    '/calendar': 'Calendar',
    '/scorecard': 'Cricket Scorecard',
    '/bank': 'Bank Account & History',
    '/admin': 'Admin'
  };
  const title = pageTitles[location.pathname] || 'Sweet Home';

  const navLink = (to, label, Icon, cls, indicator) => (
    <NavLink key={to} to={to} className={({ isActive }) => `${cls} ${isActive ? 'is-active' : ''}`}>
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId={indicator}
              className="nav-indicator"
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            />
          )}
          <Icon size={20} />
          <span>{label}</span>
        </>
      )}
    </NavLink>
  );

  return (
    <div className="app-shell">
      <div className="bg-orbs" aria-hidden="true">
        <span className="orb orb--1" />
        <span className="orb orb--2" />
        <span className="orb orb--3" />
        <span className="orb orb--4" />
        {PARTICLES.map((p) => (
          <span
            key={p.id}
            className="particle"
            style={{
              left: p.left,
              width: p.size,
              height: p.size,
              animationDuration: `${p.duration}s`,
              animationDelay: `${p.delay}s`,
              '--drift': p.drift
            }}
          />
        ))}
      </div>
      <aside className="desktop-nav">
          <div className="desktop-nav__brand" style={{ position: 'relative' }}>
            <span className="brand-logo">SH</span>
            <div>
              <div className="brand-name">Sweet Home</div>
              <div className="brand-month">{funding?.monthLabel || ''}</div>
            </div>
            <HangingSnowman variant="brand" />
          </div>
        <NavItems renderItem={(to, label, Icon) => navLink(to, label, Icon, 'desktop-nav__item', 'desktop-nav-pill')} placement="desktop" />
        <div className="desktop-nav__admin">
          {navLink('/admin', isAdmin ? 'Admin Mode' : 'Admin', ShieldCheck, 'desktop-nav__item', 'desktop-nav-pill')}
          <div style={{ width: '100%', height: '1px', background: 'var(--border)', margin: '6px 0' }} />
          <div className="desktop-nav__item" style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', cursor: 'pointer' }}>
            <NotificationBell />
            <span style={{ fontSize: '14px', fontWeight: 700 }}>Notifications</span>
          </div>
        </div>
      </aside>

      <header className="topbar">
        <div className="topbar__inner">
          <div className="topbar__brand" style={{ position: 'relative' }}>
            <span className="brand-logo">SH</span>
            <div>
              <div className="brand-name">Sweet Home</div>
              <div className="brand-month">{funding?.monthLabel || ''}</div>
            </div>
            <HangingSnowman variant="mobile" />
          </div>

          <div className="topbar__right">
            {isAdmin && (
              <span className="admin-pill" title="Admin mode active">
                <ShieldCheck size={14} /> Admin
              </span>
            )}
            <Link to="/scorecard" className={`topbar__admin topbar__cricket ${location.pathname === '/scorecard' ? 'is-active' : ''}`} title="Cricket Scorecard" aria-label="Cricket Scorecard">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="cricket-svg">
                <defs>
                  <linearGradient id="cbBatGrad" x1="6" y1="18" x2="18" y2="4" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#fde047" />
                    <stop offset="55%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#b45309" />
                  </linearGradient>
                  <radialGradient id="cbBallGrad" cx="35%" cy="35%" r="65%">
                    <stop offset="0%" stopColor="#ff6b6b" />
                    <stop offset="55%" stopColor="#ef4444" />
                    <stop offset="100%" stopColor="#991b1b" />
                  </radialGradient>
                </defs>
                <g className="cricket-bat">
                  <path d="M13.6 4.2l5.2 5.2-8.2 8.2a1.8 1.8 0 0 1-2.5 0l-2.7-2.7a1.8 1.8 0 0 1 0-2.5l8.2-8.2z" fill="url(#cbBatGrad)" stroke="#78350f" strokeWidth="1.2" strokeLinejoin="round" />
                  <path d="M16.2 6.8l3.6-3.6" stroke="#22c55e" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M16.8 6.2l2.2-2.2" stroke="#0f172a" strokeWidth="1" strokeLinecap="round" strokeDasharray="1.2 1.2" />
                </g>
                <g className="cricket-ball">
                  <circle cx="18.6" cy="18.2" r="3" fill="url(#cbBallGrad)" stroke="#7f1d1d" strokeWidth="0.9" />
                  <path d="M16.6 16.9c1.1.8 2.4 1.6 3.7 2.4" stroke="#ffffff" strokeWidth="0.85" strokeLinecap="round" strokeDasharray="1 1" />
                </g>
              </svg>
            </Link>
            <Link to="/admin" className={`topbar__admin ${location.pathname === '/admin' ? 'is-active' : ''}`} title="Admin Mode">
              <ShieldCheck size={18} />
            </Link>
            <NotificationBell />
          </div>
        </div>
        <div className="topbar__greeting">
          {greeting()} 👋 <span className="topbar__page">{title}</span>
        </div>
      </header>

      <main className="content">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10, filter: 'blur(5px)' }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, filter: 'blur(5px)' }}
            transition={reduced ? { duration: 0.1 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      <nav className="bottomnav">
        <NavItems renderItem={(to, label, Icon) => navLink(to, label, Icon, 'bottomnav__item', 'bottom-nav-pill')} placement="bottom" hide={['/dues']} />
      </nav>
    </div>
  );
}
