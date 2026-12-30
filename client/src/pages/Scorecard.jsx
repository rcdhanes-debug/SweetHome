import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  RefreshCw,
  Radio,
  Search,
  ExternalLink,
  MapPin,
  ChevronRight,
  Activity,
  Flame,
  CalendarDays,
  Users,
  X,
  Sparkles
} from 'lucide-react';
import Skeleton from '../components/Skeleton';
import {
  getLiveScores,
  getLiveScorecard,
  getCskFocus
} from '../services/cricket';
import { analyzePlayerForm } from '../utils/playerForm';
import '../styles/scorecard.css';

const STATUS_FILTERS = ['All', 'Live', 'Upcoming', 'Past'];
const TYPE_FILTERS = ['All', 'International', 'League', 'Domestic', 'Women'];
const MATCHES_BATCH_SIZE = 10;
const PLAYERS_BATCH_SIZE = 8;

function formatMatchDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short'
  }) + ' • ' + d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function getIstDateKey(iso) {
  if (!iso) return 'tbc';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'tbc';
  // en-CA yields YYYY-MM-DD reliably
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getRelativeDayLabel(dateKey) {
  if (!dateKey || dateKey === 'tbc') return null;
  const now = new Date();
  const todayKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const yesterday = new Date(now.getTime() - 86400000);
  const tomorrow = new Date(now.getTime() + 86400000);
  const yesterdayKey = yesterday.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const tomorrowKey = tomorrow.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  if (dateKey === todayKey) return 'Today';
  if (dateKey === tomorrowKey) return 'Tomorrow';
  if (dateKey === yesterdayKey) return 'Yesterday';
  return null;
}

function formatDateHeader(dateKey) {
  if (!dateKey || dateKey === 'tbc') return 'Date TBC';
  const d = new Date(`${dateKey}T12:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return dateKey;
  const pretty = d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  });
  const rel = getRelativeDayLabel(dateKey);
  return rel ? `${rel.toUpperCase()} • ${pretty}` : pretty;
}

function formatShortDatePill(dateKey) {
  if (!dateKey || dateKey === 'tbc') return 'TBC';
  const rel = getRelativeDayLabel(dateKey);
  if (rel) return rel;
  const d = new Date(`${dateKey}T12:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short'
  });
}

function formatStartTimeOnly(iso) {
  if (!iso) return 'TBC';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBC';
  return `${d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  })} IST`;
}

function detectWinnerTeam(m) {
  if (!m || m.stateKind !== 'completed') return null;
  const st = String(m.status || '').toLowerCase();
  if (!st.includes('won')) return null;
  const idx = st.indexOf('won');
  const prefix = st.slice(0, idx).trim();
  if (!prefix) return null;
  const aName = String(m.teamA?.name || '').toLowerCase();
  const aShort = String(m.teamA?.shortName || '').toLowerCase();
  const bName = String(m.teamB?.name || '').toLowerCase();
  const bShort = String(m.teamB?.shortName || '').toLowerCase();
  if ((aName && prefix.includes(aName)) || (aShort && prefix === aShort)) return 'A';
  if ((bName && prefix.includes(bName)) || (bShort && prefix === bShort)) return 'B';
  return null;
}

function getIndiaPriority(m) {
  const names = [
    m?.teamA?.name,
    m?.teamB?.name,
    m?.teamA?.shortName,
    m?.teamB?.shortName
  ]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
  const series = String(m?.seriesName || '').toLowerCase();

  const hasIndiaTeam = names.some(
    (n) => /\bindia\b/.test(n) || /^ind(-?[awu]\d*)?$/.test(n)
  );
  if (hasIndiaTeam) return 0;

  const isIndianLeagueOrDomestic =
    /\b(ipl|wpl|indian premier|women'?s premier|ranji|vijay hazare|syed mushtaq|duleep|irani|deodhar)\b/.test(series) ||
    names.some((n) =>
      /\b(chennai super kings|mumbai indians|royal challengers|kolkata knight|delhi capitals|sunrisers hyderabad|rajasthan royals|punjab kings|lucknow super giants|gujarat titans|csk|rcb|kkr|srh|dc|rr|pbks|lsg|gt)\b/.test(n)
    );
  if (isIndianLeagueOrDomestic) return 1;

  return 2;
}

function sortMatchesByDate(list, filter = 'All') {
  const priority = { live: 0, upcoming: 1, completed: 2 };
  return [...list].sort((a, b) => {
    if (filter === 'All' || !['Live', 'Upcoming', 'Past'].includes(filter)) {
      const pDiff = (priority[a.stateKind] ?? 3) - (priority[b.stateKind] ?? 3);
      if (pDiff !== 0) return pDiff;
    }
    const indDiff = getIndiaPriority(a) - getIndiaPriority(b);
    if (indDiff !== 0) return indDiff;
    const tA = a.startTime ? Date.parse(a.startTime) : 0;
    const tB = b.startTime ? Date.parse(b.startTime) : 0;
    if (a.stateKind === 'upcoming' && b.stateKind === 'upcoming') {
      if (tA && tB) return tA - tB;
      return (tB ? 1 : 0) - (tA ? 1 : 0);
    }
    return tB - tA;
  });
}

const CSK_SUPPORT_STAFF = [
  {
    name: 'MS Dhoni',
    role: 'Team Mentor',
    tag: 'Mentor',
    country: 'IND',
    meta: '5× IPL Champion',
    photoUrl: 'https://static.cricbuzz.com/a/img/v1/152x152/i1/c170677/player.jpg',
    profileUrl: 'https://www.cricbuzz.com/profiles/265/ms-dhoni'
  },
  {
    name: 'Zaheer Khan',
    role: 'Head Coach',
    tag: 'Coach',
    country: 'IND',
    meta: '2011 WC Winner',
    photoUrl: 'https://upload.wikimedia.org/wikipedia/commons/2/27/Zaheer_Khan_at_the_CPAA_show_2018_%28cropped%29.jpg',
    profileUrl: 'https://en.wikipedia.org/wiki/Zaheer_Khan'
  },
  {
    name: 'Mohit Sharma',
    role: 'Bowling Coach',
    tag: 'Bowling',
    country: 'IND',
    meta: '2014 Purple Cap',
    photoUrl: '',
    profileUrl: 'https://en.wikipedia.org/wiki/Mohit_Sharma'
  },
  {
    name: 'Albie Morkel',
    role: 'Assistant Coach',
    tag: 'Assistant',
    country: 'SA',
    meta: 'CSK Legend',
    photoUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2c/Albie_Morkel_2.jpg/330px-Albie_Morkel_2.jpg',
    profileUrl: 'https://en.wikipedia.org/wiki/Albie_Morkel'
  },
  {
    name: 'Gareth Batty',
    role: 'Assistant Coach',
    tag: 'Assistant',
    country: 'ENG',
    meta: 'Spin Specialist',
    photoUrl: '',
    profileUrl: 'https://en.wikipedia.org/wiki/Gareth_Batty'
  },
  {
    name: 'Sridharan Sriram',
    role: 'Assistant Coach',
    tag: 'Assistant',
    country: 'IND',
    meta: 'Retained • Strategy',
    photoUrl: '',
    profileUrl: 'https://www.cricbuzz.com/profiles/3942/sridharan-sriram'
  },
  {
    name: 'James Foster',
    role: 'Fielding Coach',
    tag: 'Fielding',
    country: 'ENG',
    meta: 'Retained • Fielding',
    photoUrl: '',
    profileUrl: 'https://en.wikipedia.org/wiki/James_Foster_(cricketer)'
  }
];

const NATION_FLAG_CODES = {
  india: 'in',
  'sri lanka': 'lk',
  australia: 'au',
  england: 'gb-eng',
  'south africa': 'za',
  'new zealand': 'nz',
  pakistan: 'pk',
  bangladesh: 'bd',
  afghanistan: 'af',
  ireland: 'ie',
  zimbabwe: 'zw',
  netherlands: 'nl',
  scotland: 'gb-sct',
  namibia: 'na',
  nepal: 'np',
  'united states': 'us',
  usa: 'us',
  'united arab emirates': 'ae',
  uae: 'ae',
  oman: 'om',
  thailand: 'th',
  uzbekistan: 'uz',
  philippines: 'ph',
  singapore: 'sg',
  'hong kong': 'hk',
  kenya: 'ke',
  canada: 'ca',
  uganda: 'ug',
  'papua new guinea': 'pg',
  japan: 'jp',
  malaysia: 'my',
  kuwait: 'kw',
  bahrain: 'bh',
  qatar: 'qa',
  'saudi arabia': 'sa',
  maldives: 'mv',
  bhutan: 'bt',
  italy: 'it',
  jersey: 'je',
  bermuda: 'bm'
};

function getTeamFlagUrl(teamName = '') {
  const cleaned = String(teamName || '')
    .toLowerCase()
    .replace(/\s+(women|men|w|u19|a|xi|emerging)$/i, '')
    .trim();
  const code = NATION_FLAG_CODES[cleaned];
  if (!code) return '';
  return `https://flagcdn.com/w80/${code}.png`;
}

function TeamBadge({ name, shortName, alt = false }) {
  const [failed, setFailed] = useState(false);
  const flagUrl = getTeamFlagUrl(name);

  if (flagUrl && !failed) {
    return (
      <img
        src={flagUrl}
        alt={name}
        className="sc-flag-badge"
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    );
  }
  return <span className={`sc-monogram ${alt ? 'sc-monogram--alt' : ''}`}>{shortName || 'T'}</span>;
}

function fmtClass(fmt = '') {
  const f = String(fmt).toUpperCase();
  if (f.includes('ODI')) return 'sc-fmt sc-fmt--odi';
  if (f.includes('TEST')) return 'sc-fmt sc-fmt--test';
  return 'sc-fmt';
}

function roleLabel(role) {
  if (role === 'BAT') return 'Batter';
  if (role === 'AR') return 'All-Rounder';
  if (role === 'WK') return 'Wicket Keeper';
  return 'Bowler';
}

function PlayerCartoonAvatar({ name, photoUrl, isLive }) {
  const [failed, setFailed] = useState(false);
  const isPlaceholder = !photoUrl || /\/c182026\//.test(photoUrl);
  const initials = String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className="sc-avatar-wrap">
      {!isPlaceholder && !failed ? (
        <img
          src={photoUrl}
          alt={name}
          className={`sc-avatar ${isLive ? 'sc-avatar--live' : ''}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="sc-avatar-fallback">{initials}</div>
      )}
      {isLive && <span className="sc-avatar-dot" title="Playing Live Now" />}
    </div>
  );
}

const LiveMatchCard = memo(function LiveMatchCard({ match: m, cskNames, onOpen, hideSeries = false }) {
  const isUpcoming = m.stateKind === 'upcoming';
  const isCompleted = m.stateKind === 'completed';
  const winner = detectWinnerTeam(m);
  const startTimeLabel = formatStartTimeOnly(m.startTime);
  const dateLabel = formatMatchDateTime(m.startTime);

  return (
    <article
      className={`sc-card sc-card--${m.stateKind || 'upcoming'}`}
      onClick={() => onOpen(m)}
    >
      <div className="sc-card__header">
        <span className="sc-series">
          {hideSeries
            ? m.matchDesc || m.seriesName
            : `${m.seriesName}${m.matchDesc ? ` • ${m.matchDesc}` : ''}`}
        </span>
        <div className="sc-badges">
          {cskNames && (
            <span className="sc-csk-mini-tag" title={`CSK: ${cskNames.join(', ')}`}>
              CSK
            </span>
          )}
          {m.matchFormat && <span className={fmtClass(m.matchFormat)}>{m.matchFormat}</span>}
          {m.isLive ? (
            <span className="sc-live-tag">
              <span className="sc-dot sc-dot--live" /> Live
            </span>
          ) : isUpcoming ? (
            <span className="sc-state-tag sc-state-tag--upcoming">{startTimeLabel}</span>
          ) : (
            <span className="sc-state-tag sc-state-tag--done">Result</span>
          )}
        </div>
      </div>

      <div className="sc-card__body">
        {isUpcoming ? (
          <div className="sc-upcoming-vs">
            <div className="sc-upcoming-teams">
              <div className="sc-team-left">
                <TeamBadge name={m.teamA?.name} shortName={m.teamA?.shortName || 'T1'} />
                <span className="sc-team-name">{m.teamA?.name}</span>
              </div>
              <span className="sc-vs-divider">vs</span>
              <div className="sc-team-left">
                <TeamBadge name={m.teamB?.name} shortName={m.teamB?.shortName || 'T2'} alt />
                <span className="sc-team-name">{m.teamB?.name || 'TBC'}</span>
              </div>
            </div>
            <div className="sc-upcoming-time-box">
              <span className="sc-upcoming-time">{startTimeLabel}</span>
              <span className="sc-upcoming-date">{dateLabel ? dateLabel.split('•')[0].trim() : 'Scheduled'}</span>
            </div>
          </div>
        ) : (
          <>
            <div className={`sc-team-row ${winner === 'A' ? 'is-winner' : winner === 'B' ? 'is-loser' : ''}`}>
              <div className="sc-team-left">
                <TeamBadge name={m.teamA?.name} shortName={m.teamA?.shortName || 'T1'} />
                <span className={`sc-team-name ${m.teamA?.batting ? 'is-batting' : ''}`}>
                  {m.teamA?.name}
                  {m.teamA?.batting && <span className="sc-bat-dot" />}
                </span>
              </div>
              <div className="sc-team-score">
                {m.teamA?.innings?.length ? (
                  m.teamA.innings.map((inn, i) => (
                    <span key={i} style={{ marginLeft: i ? 8 : 0 }}>
                      <span className="sc-score-main">{inn.display}</span>
                      {inn.oversText && <span className="sc-score-overs">({inn.oversText})</span>}
                    </span>
                  ))
                ) : (
                  <span className="sc-score-main" style={{ color: 'var(--sc-muted)' }}>
                    {m.teamA?.score || '—'}
                  </span>
                )}
              </div>
            </div>

            {m.teamB?.name && (
              <div className={`sc-team-row ${winner === 'B' ? 'is-winner' : winner === 'A' ? 'is-loser' : ''}`}>
                <div className="sc-team-left">
                  <TeamBadge name={m.teamB?.name} shortName={m.teamB?.shortName || 'T2'} alt />
                  <span className={`sc-team-name ${m.teamB?.batting ? 'is-batting' : ''}`}>
                    {m.teamB?.name}
                    {m.teamB?.batting && <span className="sc-bat-dot" />}
                  </span>
                </div>
                <div className="sc-team-score">
                  {m.teamB?.innings?.length ? (
                    m.teamB.innings.map((inn, i) => (
                      <span key={i} style={{ marginLeft: i ? 8 : 0 }}>
                        <span className="sc-score-main">{inn.display}</span>
                        {inn.oversText && <span className="sc-score-overs">({inn.oversText})</span>}
                      </span>
                    ))
                  ) : (
                    <span className="sc-score-overs">{m.teamB?.score || 'Yet to bat'}</span>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        <div
          className={`sc-status-line ${
            m.isLive ? 'sc-status-line--live' : isCompleted ? 'sc-status-line--done' : ''
          }`}
        >
          {m.status}
        </div>
      </div>

      <div className="sc-card__footer">
        <span className="sc-venue">
          <MapPin size={12} /> {m.venue || m.source}
        </span>
        <span className="sc-view-link">
          {m.hasScorecard ? 'Scorecard' : 'Details'} <ChevronRight size={14} />
        </span>
      </div>
    </article>
  );
});

const CskPlayerRow = memo(function CskPlayerRow({ player: pl, onSelect, onOpenMatch }) {
  const ipl = pl.iplStats || {};
  const hasBat = pl.recentBatting?.length > 0;
  const hasBowl = pl.recentBowling?.length > 0;
  return (
    <article
      className={`sc-prow ${pl.isPlayingNow ? 'sc-prow--live' : ''}`}
      onClick={() => onSelect(pl)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(pl);
        }
      }}
    >
      <PlayerCartoonAvatar
        name={pl.name}
        photoUrl={pl.photoUrl}
        isLive={pl.isPlayingNow}
      />

      <div className="sc-prow__info">
        <div className="sc-prow__title-line">
          <h3 className="sc-prow__name">
            {pl.name}
            {pl.profileUrl && (
              <a
                href={pl.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open full Cricbuzz profile"
                style={{ color: 'var(--sc-muted)', display: 'inline-flex' }}
                onClick={(e) => e.stopPropagation()}
              >
                <ExternalLink size={12} />
              </a>
            )}
          </h3>
          <span className={`sc-csk-role sc-csk-role--${pl.role}`}>
            {roleLabel(pl.role)}
          </span>
          {pl.tag && (
            <span
              className={`sc-state-tag ${
                pl.tag === 'Captain'
                  ? 'sc-tag--captain'
                  : pl.tag.startsWith('Auction') || pl.tag.startsWith('Traded')
                  ? 'sc-tag--auction'
                  : 'sc-tag--retained'
              }`}
            >
              {pl.tag}
            </span>
          )}
          {pl.isPlayingNow && (
            <span className="sc-live-tag sc-live-tag--sm">
              <span className="sc-dot sc-dot--live" /> LIVE
            </span>
          )}
        </div>

        {pl.isPlayingNow && pl.liveMatch && (
          <div
            className="sc-prow__live-strip"
            onClick={(e) => {
              e.stopPropagation();
              onOpenMatch(pl.liveMatch);
            }}
          >
            <strong className="sc-live-strip-score">
              {pl.liveMatch.bat ? pl.liveMatch.bat : ''}
              {pl.liveMatch.bat && pl.liveMatch.bowl ? ' • ' : ''}
              {pl.liveMatch.bowl ? pl.liveMatch.bowl : ''}
              {!pl.liveMatch.bat && !pl.liveMatch.bowl ? (pl.liveMatch.yetToBat ? 'Yet to bat' : 'In XI') : ''}
            </strong>
            <span className="sc-prow__live-vs">
              {pl.liveMatch.teamA?.shortName} vs {pl.liveMatch.teamB?.shortName}
            </span>
            <span className="sc-prow__live-series">{pl.liveMatch.seriesName}</span>
            <ChevronRight size={13} />
          </div>
        )}

        {pl.iplStats && (
          <div className="sc-prow__ipl">
            <span>IPL M: <strong>{ipl.matches}</strong></span>
            <span>Runs: <strong>{ipl.runs}</strong></span>
            <span>Avg: <strong>{ipl.avg}</strong></span>
            <span>SR: <strong>{ipl.sr}</strong></span>
            {Number(ipl.wickets) > 0 && (
              <span>Wkts: <strong>{ipl.wickets}</strong></span>
            )}
          </div>
        )}
      </div>

      <div className="sc-prow__form">
        <div className={`sc-mini-grid ${hasBat && hasBowl ? 'sc-mini-grid--2' : ''}`}>
          {hasBat && (
            <div className="sc-mini-form">
              <div className="sc-mini-form__head">Recent Batting</div>
              <div className="sc-mini-form__rows">
                {pl.recentBatting.slice(0, 3).map((rb, idx) => (
                  <button
                    key={`rb-${pl.id}-${idx}`}
                    type="button"
                    className="sc-mini-row"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!rb.matchId) return;
                      onOpenMatch({
                        id: rb.matchId,
                        hasScorecard: true,
                        provider: 'cricbuzz',
                        seriesName: `${rb.format} vs ${rb.opponent}`,
                        matchFormat: rb.format,
                        teamA: { name: pl.name, innings: [] },
                        teamB: { name: rb.opponent, innings: [] },
                        status: rb.date,
                        link: rb.link
                      });
                    }}
                  >
                    <span className="sc-mini-row__score">{rb.score}</span>
                    <span className="sc-mini-row__opp">vs {rb.opponent}</span>
                    <span className="sc-mini-row__fmt">{rb.format}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {hasBowl && (
            <div className="sc-mini-form sc-mini-form--bowl">
              <div className="sc-mini-form__head">Recent Bowling</div>
              <div className="sc-mini-form__rows">
                {pl.recentBowling.slice(0, 3).map((rw, idx) => (
                  <button
                    key={`rw-${pl.id}-${idx}`}
                    type="button"
                    className="sc-mini-row"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!rw.matchId) return;
                      onOpenMatch({
                        id: rw.matchId,
                        hasScorecard: true,
                        provider: 'cricbuzz',
                        seriesName: `${rw.format} vs ${rw.opponent}`,
                        matchFormat: rw.format,
                        teamA: { name: pl.name, innings: [] },
                        teamB: { name: rw.opponent, innings: [] },
                        status: rw.date,
                        link: rw.link
                      });
                    }}
                  >
                    <span className="sc-mini-row__score sc-mini-row__score--bowl">{rw.figure}</span>
                    <span className="sc-mini-row__opp">vs {rw.opponent}</span>
                    <span className="sc-mini-row__fmt">{rw.format}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {!hasBat && !hasBowl && !pl.isPlayingNow && (
          <span style={{ fontSize: 12, color: 'var(--sc-muted)' }}>
            No recent scores listed yet.
          </span>
        )}
      </div>
    </article>
  );
});

export default function Scorecard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const urlTab = searchParams.get('tab') === 'csk' ? 'csk' : 'world';
  const urlMatchId = searchParams.get('match') || '';
  const urlPlayerId = searchParams.get('player') || '';

  const [hubMode, setHubModeState] = useState(urlTab); // 'world' | 'csk'
  const internalNavDepthRef = useRef(0);
  const lastMatchObjRef = useRef(null);

  // Sync hubMode when browser Back/Forward changes ?tab=
  useEffect(() => {
    setHubModeState(urlTab);
  }, [urlTab]);

  const setHubMode = useCallback((nextMode) => {
    setHubModeState(nextMode);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', nextMode);
      next.delete('match');
      next.delete('player');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // Progressive scroll-based batch rendering state
  const [visibleMatchCount, setVisibleMatchCount] = useState(MATCHES_BATCH_SIZE);
  const [visiblePlayerCount, setVisiblePlayerCount] = useState(PLAYERS_BATCH_SIZE);
  const matchSentinelRef = useRef(null);
  const playerSentinelRef = useRef(null);

  // Live API feed state
  const [liveFeed, setLiveFeed] = useState({
    matches: [],
    source: '',
    provider: 'auto',
    sourcesStatus: [],
    updatedAt: null
  });
  const [preferredSource, setPreferredSource] = useState('auto');
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveRefreshing, setLiveRefreshing] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [liveSearch, setLiveSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [selectedDateKey, setSelectedDateKey] = useState('all');

  // CSK Focus state
  const [cskData, setCskData] = useState(null);
  const [cskLoading, setCskLoading] = useState(true);
  const [cskError, setCskError] = useState('');
  const [cskRoleFilter, setCskRoleFilter] = useState('All');
  const [cskSearch, setCskSearch] = useState('');
  const [selectedPlayer, setSelectedPlayerState] = useState(null);

  // Full In-App Live Scorecard state
  const [selectedLiveMatch, setSelectedLiveMatchState] = useState(null);
  const [scorecardData, setScorecardData] = useState(null);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [scorecardError, setScorecardError] = useState('');
  const [activeInningsTab, setActiveInningsTab] = useState(0);

  const openPlayerModal = useCallback((player) => {
    setSelectedPlayerState(player);
    internalNavDepthRef.current += 1;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', hubMode);
      next.set('player', String(player.id));
      next.delete('match');
      return next;
    }, { replace: false });
  }, [hubMode, setSearchParams]);

  const closePlayerModal = useCallback(() => {
    setSelectedPlayerState(null);
    if (internalNavDepthRef.current > 0 && urlPlayerId) {
      internalNavDepthRef.current -= 1;
      navigate(-1);
    } else if (urlPlayerId) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('player');
        return next;
      }, { replace: true });
    }
  }, [navigate, setSearchParams, urlPlayerId]);

  const closeLiveScorecard = useCallback(() => {
    setSelectedLiveMatchState(null);
    setScorecardData(null);
    setScorecardError('');
    if (internalNavDepthRef.current > 0 && urlMatchId) {
      internalNavDepthRef.current -= 1;
      navigate(-1);
    } else if (urlMatchId) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('match');
        return next;
      }, { replace: true });
    }
  }, [navigate, setSearchParams, urlMatchId]);

  const loadLiveFeed = async ({ force = false, source = preferredSource } = {}) => {
    try {
      if (force) setLiveRefreshing(true);
      setLiveError('');
      const data = await getLiveScores({ force, source });
      setLiveFeed({
        matches: Array.isArray(data?.matches) ? data.matches : [],
        source: data?.source || 'Live Feed',
        provider: data?.provider || 'auto',
        sourcesStatus: Array.isArray(data?.sourcesStatus) ? data.sourcesStatus : [],
        updatedAt: data?.updatedAt || new Date().toISOString()
      });
    } catch (err) {
      setLiveError(err.message || 'Could not fetch live cricket scores.');
    } finally {
      setLiveLoading(false);
      setLiveRefreshing(false);
    }
  };

  const loadCsk = async (force = false) => {
    try {
      if (force) setLiveRefreshing(true);
      setCskError('');
      const data = await getCskFocus(force);
      setCskData(data);
    } catch (err) {
      setCskError(err.message || 'Could not load CSK data.');
    } finally {
      setCskLoading(false);
      setLiveRefreshing(false);
    }
  };

  const loadScorecardPayload = useCallback(async (match) => {
    setActiveInningsTab(0);
    setScorecardError('');
    setScorecardData(null);
    if (!match?.hasScorecard) {
      setScorecardLoading(false);
      return;
    }
    try {
      setScorecardLoading(true);
      const data = await getLiveScorecard(match.id);
      setScorecardData(data);
      if (Array.isArray(data?.innings) && data.innings.length > 0) {
        setActiveInningsTab(data.innings.length - 1);
      }
    } catch (err) {
      setScorecardError(err.message || 'Detailed scorecard unavailable for this match.');
      setScorecardData(null);
    } finally {
      setScorecardLoading(false);
    }
  }, []);

  const openLiveScorecard = useCallback((match, { fromModal = false } = {}) => {
    if (!match) return;
    lastMatchObjRef.current = match;
    setSelectedPlayerState(null);
    setSelectedLiveMatchState(match);

    if (fromModal) {
      // Replace the popup history entry so Back returns directly to the CSK player list (not a ghost popup or home page)
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', hubMode);
        next.delete('player');
        next.set('match', String(match.id));
        return next;
      }, { replace: true });
    } else {
      internalNavDepthRef.current += 1;
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', hubMode);
        next.delete('player');
        next.set('match', String(match.id));
        return next;
      }, { replace: false });
    }

    loadScorecardPayload(match);
  }, [hubMode, loadScorecardPayload, setSearchParams]);

  const refreshSelectedScorecard = async () => {
    if (!selectedLiveMatch?.hasScorecard) return;
    try {
      setLiveRefreshing(true);
      setScorecardError('');
      const data = await getLiveScorecard(selectedLiveMatch.id);
      setScorecardData(data);
    } catch (err) {
      setScorecardError(err.message || 'Failed to refresh scorecard.');
    } finally {
      setLiveRefreshing(false);
    }
  };

  useEffect(() => {
    loadLiveFeed({ force: false, source: 'auto' });
    loadCsk(false);
    const t = setInterval(() => {
      loadLiveFeed({ force: false });
    }, 10000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedLiveMatch?.hasScorecard || !selectedLiveMatch?.isLive) return undefined;
    const t = setInterval(() => {
      refreshSelectedScorecard();
    }, 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLiveMatch?.id, selectedLiveMatch?.isLive]);

  // Background silent refresh once CSK domestic form finishes warming on server
  useEffect(() => {
    if (cskData?.enrichmentStatus !== 'warming') return undefined;
    let attempts = 0;
    const poll = setInterval(async () => {
      attempts += 1;
      try {
        const next = await getCskFocus(false);
        setCskData(next);
        if (next?.enrichmentStatus === 'ready' || attempts >= 8) {
          clearInterval(poll);
        }
      } catch (_) {
        if (attempts >= 8) clearInterval(poll);
      }
    }, 8000);
    return () => clearInterval(poll);
  }, [cskData?.enrichmentStatus]);

  // Sync URL ?player= and ?match= with React state when user presses mobile/browser Back or Forward
  useEffect(() => {
    if (!urlPlayerId) {
      setSelectedPlayerState(null);
    } else if (cskData?.players?.length) {
      const found = cskData.players.find((p) => String(p.id) === String(urlPlayerId));
      if (found) setSelectedPlayerState(found);
    }
  }, [urlPlayerId, cskData?.players]);

  useEffect(() => {
    if (!urlMatchId) {
      setSelectedLiveMatchState(null);
      setScorecardData(null);
      setScorecardError('');
      return;
    }
    if (selectedLiveMatch && String(selectedLiveMatch.id) === String(urlMatchId)) {
      return;
    }
    const cachedObj = lastMatchObjRef.current && String(lastMatchObjRef.current.id) === String(urlMatchId)
      ? lastMatchObjRef.current
      : liveFeed.matches.find((m) => String(m.id) === String(urlMatchId)) ||
        (cskData?.form || []).find((m) => String(m.id) === String(urlMatchId)) ||
        (cskData?.upcoming || []).find((m) => String(m.id) === String(urlMatchId));
    const targetMatch = cachedObj || {
      id: urlMatchId,
      hasScorecard: true,
      provider: 'cricbuzz',
      seriesName: 'Match Scorecard',
      teamA: { name: 'Team A', innings: [] },
      teamB: { name: 'Team B', innings: [] },
      status: 'Loading scorecard...'
    };
    setSelectedLiveMatchState(targetMatch);
    loadScorecardPayload(targetMatch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlMatchId, liveFeed.matches, cskData?.form, cskData?.upcoming]);

  useEffect(() => {
    if (!selectedPlayer) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e) => {
      if (e.key === 'Escape') closePlayerModal();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [selectedPlayer, closePlayerModal]);

  const cskPlayersByMatchId = useMemo(() => {
    const map = new Map();
    for (const pl of cskData?.players || []) {
      if (pl.isPlayingNow && pl.liveMatch?.id) {
        const mid = String(pl.liveMatch.id);
        if (!map.has(mid)) map.set(mid, []);
        map.get(mid).push(pl.name);
      }
    }
    return map;
  }, [cskData?.players]);

  const baseFilteredLiveMatches = useMemo(() => {
    const q = liveSearch.trim().toLowerCase();
    const filtered = liveFeed.matches.filter((m) => {
      if (categoryFilter === 'Live' && !m.isLive && m.stateKind !== 'live') return false;
      if (categoryFilter === 'Upcoming' && m.stateKind !== 'upcoming') return false;
      if (categoryFilter === 'Past' && m.stateKind !== 'completed') return false;
      if (
        typeFilter !== 'All' &&
        String(m.category || '').toLowerCase() !== typeFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (m.seriesName || '').toLowerCase().includes(q) ||
        (m.teamA?.name || '').toLowerCase().includes(q) ||
        (m.teamA?.shortName || '').toLowerCase().includes(q) ||
        (m.teamB?.name || '').toLowerCase().includes(q) ||
        (m.teamB?.shortName || '').toLowerCase().includes(q) ||
        (m.venue || '').toLowerCase().includes(q) ||
        (m.status || '').toLowerCase().includes(q)
      );
    });
    return sortMatchesByDate(filtered, categoryFilter);
  }, [liveFeed.matches, liveSearch, categoryFilter, typeFilter]);

  const dateInputRef = useRef(null);

  const dateCountMap = useMemo(() => {
    const counts = new Map();
    for (const m of baseFilteredLiveMatches) {
      const k = getIstDateKey(m.startTime);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return counts;
  }, [baseFilteredLiveMatches]);

  const openCustomDatePicker = useCallback(() => {
    const el = dateInputRef.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch (_) {}
    }
    el.focus();
    el.click();
  }, []);

  const filteredLiveMatches = useMemo(() => {
    if (selectedDateKey === 'all') return baseFilteredLiveMatches;
    return baseFilteredLiveMatches.filter((m) => getIstDateKey(m.startTime) === selectedDateKey);
  }, [baseFilteredLiveMatches, selectedDateKey]);

  const upcomingCount = useMemo(
    () => liveFeed.matches.filter((m) => m.stateKind === 'upcoming').length,
    [liveFeed.matches]
  );
  const pastCount = useMemo(
    () => liveFeed.matches.filter((m) => m.stateKind === 'completed').length,
    [liveFeed.matches]
  );

  // Reset visible batch when filter/search/date changes
  useEffect(() => {
    setVisibleMatchCount(MATCHES_BATCH_SIZE);
  }, [categoryFilter, typeFilter, liveSearch, selectedDateKey, hubMode]);

  useEffect(() => {
    setVisiblePlayerCount(PLAYERS_BATCH_SIZE);
  }, [cskRoleFilter, cskSearch, hubMode]);

  // Background scroll-based progressive loading via IntersectionObserver
  useEffect(() => {
    if (hubMode !== 'world' || selectedLiveMatch) return undefined;
    const node = matchSentinelRef.current;
    if (!node || visibleMatchCount >= filteredLiveMatches.length) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleMatchCount((prev) => Math.min(prev + MATCHES_BATCH_SIZE, filteredLiveMatches.length));
        }
      },
      { rootMargin: '420px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hubMode, selectedLiveMatch, visibleMatchCount, filteredLiveMatches.length]);

  const visibleLiveMatches = useMemo(
    () => filteredLiveMatches.slice(0, visibleMatchCount),
    [filteredLiveMatches, visibleMatchCount]
  );

  // Group visible matches by Date -> Series (Google ICC Matches List style)
  const groupedVisibleMatches = useMemo(() => {
    const dateMap = new Map();
    for (const m of visibleLiveMatches) {
      const dKey = getIstDateKey(m.startTime);
      if (!dateMap.has(dKey)) {
        dateMap.set(dKey, {
          dateKey: dKey,
          dateLabel: formatDateHeader(dKey),
          total: 0,
          seriesMap: new Map()
        });
      }
      const dGroup = dateMap.get(dKey);
      dGroup.total += 1;
      const sKey = (m.seriesName || 'Other Matches').trim();
      if (!dGroup.seriesMap.has(sKey)) {
        dGroup.seriesMap.set(sKey, { seriesName: sKey, matches: [] });
      }
      dGroup.seriesMap.get(sKey).matches.push(m);
    }
    return Array.from(dateMap.values()).map((dg) => ({
      dateKey: dg.dateKey,
      dateLabel: dg.dateLabel,
      total: dg.total,
      seriesGroups: Array.from(dg.seriesMap.values())
    }));
  }, [visibleLiveMatches]);

  const liveCount = useMemo(
    () => liveFeed.matches.filter((m) => m.isLive).length,
    [liveFeed.matches]
  );

  const filteredCskPlayers = useMemo(() => {
    const q = cskSearch.trim().toLowerCase();
    return (cskData?.players || []).filter((pl) => {
      if (cskRoleFilter === 'Playing Now' && !pl.isPlayingNow) return false;
      if (cskRoleFilter === 'Batters' && pl.role !== 'BAT') return false;
      if (cskRoleFilter === 'All-Rounders' && pl.role !== 'AR') return false;
      if (cskRoleFilter === 'WKs' && pl.role !== 'WK') return false;
      if (cskRoleFilter === 'Bowlers' && pl.role !== 'BOWL') return false;
      if (!q) return true;
      return (
        pl.name.toLowerCase().includes(q) ||
        (pl.liveMatch?.seriesName || '').toLowerCase().includes(q)
      );
    });
  }, [cskData?.players, cskRoleFilter, cskSearch]);

  useEffect(() => {
    if (hubMode !== 'csk' || selectedLiveMatch) return undefined;
    const node = playerSentinelRef.current;
    if (!node || visiblePlayerCount >= filteredCskPlayers.length) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisiblePlayerCount((prev) => Math.min(prev + PLAYERS_BATCH_SIZE, filteredCskPlayers.length));
        }
      },
      { rootMargin: '420px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hubMode, selectedLiveMatch, visiblePlayerCount, filteredCskPlayers.length]);

  const visibleCskPlayers = useMemo(
    () => filteredCskPlayers.slice(0, visiblePlayerCount),
    [filteredCskPlayers, visiblePlayerCount]
  );

  // ─── FULL IN-APP SCORECARD DETAIL VIEW ────────────────────────────
  if (selectedLiveMatch) {
    const inningsList = scorecardData?.innings || [];
    const currentInn = inningsList[activeInningsTab] || inningsList[0] || null;
    const hdr = scorecardData?.header || {};

    return (
      <div className="page">
        <div className="sc-theme sc-fade-in">
          <div className="sc-detail-topbar">
            <button
              type="button"
              className="sc-btn sc-btn--outline"
              onClick={closeLiveScorecard}
            >
              <ArrowLeft size={15} /> Back
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              {selectedLiveMatch.hasScorecard && (
                <button
                  type="button"
                  className="sc-btn sc-btn--outline"
                  onClick={refreshSelectedScorecard}
                  disabled={liveRefreshing}
                >
                  <RefreshCw size={14} className={liveRefreshing ? 'sc-spin' : ''} /> Refresh
                </button>
              )}
              {selectedLiveMatch.link && (
                <a
                  href={selectedLiveMatch.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sc-btn sc-btn--primary"
                >
                  Full Commentary <ExternalLink size={14} />
                </a>
              )}
            </div>
          </div>

          {scorecardLoading ? (
            <div className="sc-loading-gate">
              <Skeleton height={150} />
              <Skeleton height={44} />
              <Skeleton height={240} />
              <Skeleton height={180} />
              <span className="sc-loading-note">Loading complete scorecard…</span>
            </div>
          ) : (
            <div className="sc-fade-in sc-detail-stack">
          <section className="sc-detail-hero">
            <div className="sc-detail-meta">
              {selectedLiveMatch.isLive && (
                <span className="sc-live-tag" style={{ background: '#dc2626', color: '#fff', borderColor: '#dc2626' }}>
                  <span className="sc-dot sc-dot--live" style={{ background: '#fff' }} /> LIVE
                </span>
              )}
              {selectedLiveMatch.matchFormat && (
                <span style={{ fontWeight: 800 }}>{selectedLiveMatch.matchFormat}</span>
              )}
              <span>{selectedLiveMatch.seriesName}</span>
              {selectedLiveMatch.matchDesc && <span>• {selectedLiveMatch.matchDesc}</span>}
            </div>

            <div className="sc-detail-scores">
              <div className="sc-detail-team">
                <span className="sc-detail-team__name">{selectedLiveMatch.teamA.name}</span>
                <span className="sc-detail-team__score">
                  {selectedLiveMatch.teamA.innings?.length
                    ? selectedLiveMatch.teamA.innings.map((i, idx) => (
                        <span key={idx} style={{ marginLeft: idx ? 10 : 0 }}>
                          {i.display}
                          {i.oversText && <span className="sc-detail-team__overs">({i.oversText})</span>}
                        </span>
                      ))
                    : selectedLiveMatch.teamA.score || '—'}
                </span>
              </div>
              <div className="sc-detail-team">
                <span className="sc-detail-team__name">{selectedLiveMatch.teamB.name}</span>
                <span className="sc-detail-team__score">
                  {selectedLiveMatch.teamB.innings?.length
                    ? selectedLiveMatch.teamB.innings.map((i, idx) => (
                        <span key={idx} style={{ marginLeft: idx ? 10 : 0 }}>
                          {i.display}
                          {i.oversText && <span className="sc-detail-team__overs">({i.oversText})</span>}
                        </span>
                      ))
                    : selectedLiveMatch.teamB.score || 'Yet to bat'}
                </span>
              </div>
            </div>

            <div className="sc-detail-status">{hdr.status || selectedLiveMatch.status}</div>

            <div className="sc-detail-meta">
              {selectedLiveMatch.venue && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={13} /> {selectedLiveMatch.venue}
                </span>
              )}
              {hdr.toss && <span>• Toss: {hdr.toss}</span>}
              {hdr.playerOfMatch && <span>• POTM: {hdr.playerOfMatch}</span>}
            </div>
          </section>

          {scorecardError ? (
            <div className="sc-empty">
              <strong>{scorecardError}</strong>
              {selectedLiveMatch.link && (
                <a
                  href={selectedLiveMatch.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sc-btn sc-btn--primary"
                >
                  Open External Scorecard <ExternalLink size={14} />
                </a>
              )}
            </div>
          ) : inningsList.length > 0 && currentInn ? (
            <>
              <div className="sc-inn-tabs">
                {inningsList.map((inn, idx) => (
                  <button
                    key={`inn-tab-${idx}`}
                    type="button"
                    className={`sc-inn-tab ${activeInningsTab === idx ? 'is-active' : ''}`}
                    onClick={() => setActiveInningsTab(idx)}
                  >
                    {inn.battingShortName || inn.battingTeam} {inn.runs}/{inn.wickets} ({inn.overs})
                  </button>
                ))}
              </div>

              <div className="sc-sheet">
                <div className="sc-sheet__head">
                  <span className="sc-sheet__title">{currentInn.battingTeam} Batting</span>
                  <span className="sc-sheet__sub">
                    {currentInn.runs}/{currentInn.wickets} ({currentInn.overs} ov) • CRR {currentInn.runRate}
                  </span>
                </div>
                <div className="sc-table-wrap">
                  <table className="sc-table">
                    <thead>
                      <tr>
                        <th>Batter</th>
                        <th className="num">R</th>
                        <th className="num">B</th>
                        <th className="num">4s</th>
                        <th className="num">6s</th>
                        <th className="num">SR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentInn.batters.map((b) => (
                        <tr key={`bat-${b.id || b.name}`}>
                          <td>
                            <div className={`sc-player-name ${b.isNotOut ? '' : 'sc-player-name--out'}`}>
                              {b.name}
                              {b.isCaptain ? ' (c)' : ''}
                              {b.isKeeper ? ' (wk)' : ''}
                            </div>
                            <div className="sc-dismissal">{b.outDesc}</div>
                          </td>
                          <td className="num"><strong>{b.runs}</strong></td>
                          <td className="num">{b.balls}</td>
                          <td className="num">{b.fours}</td>
                          <td className="num">{b.sixes}</td>
                          <td className="num">{Number(b.strikeRate || 0).toFixed(1)}</td>
                        </tr>
                      ))}
                      <tr className="sc-row-summary">
                        <td>
                          Extras
                          <div className="sc-dismissal">
                            (b {currentInn.extras.byes}, lb {currentInn.extras.legByes}, w {currentInn.extras.wides}, nb {currentInn.extras.noBalls}, p {currentInn.extras.penalty})
                          </div>
                        </td>
                        <td className="num" colSpan={5}>{currentInn.extras.total}</td>
                      </tr>
                      <tr className="sc-row-summary">
                        <td>Total</td>
                        <td className="num" colSpan={5}>
                          {currentInn.runs}/{currentInn.wickets}
                          {currentInn.declared ? ' d' : ''} ({currentInn.overs} ov, RR {currentInn.runRate})
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {currentInn.yetToBat?.length > 0 && (
                  <div className="sc-ytb">
                    <strong>Yet to bat:</strong> {currentInn.yetToBat.join(', ')}
                  </div>
                )}
              </div>

              <div className="sc-sheet">
                <div className="sc-sheet__head">
                  <span className="sc-sheet__title">{currentInn.bowlingTeam || 'Bowling'} Figures</span>
                  <span className="sc-sheet__sub">{currentInn.overs} overs bowled</span>
                </div>
                <div className="sc-table-wrap">
                  <table className="sc-table">
                    <thead>
                      <tr>
                        <th>Bowler</th>
                        <th className="num">O</th>
                        <th className="num">M</th>
                        <th className="num">R</th>
                        <th className="num">W</th>
                        <th className="num">NB</th>
                        <th className="num">WD</th>
                        <th className="num">ECO</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentInn.bowlers.map((bw) => (
                        <tr key={`bw-${bw.id || bw.name}`}>
                          <td><div className="sc-player-name">{bw.name}</div></td>
                          <td className="num">{bw.overs}</td>
                          <td className="num">{bw.maidens}</td>
                          <td className="num">{bw.runs}</td>
                          <td className="num"><strong>{bw.wickets}</strong></td>
                          <td className="num">{bw.noBalls}</td>
                          <td className="num">{bw.wides}</td>
                          <td className="num">{Number(bw.economy || 0).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {currentInn.fallOfWickets?.length > 0 && (
                <div className="sc-sheet">
                  <div className="sc-sheet__head">
                    <span className="sc-sheet__title">Fall of Wickets</span>
                  </div>
                  <div className="sc-fow">
                    {currentInn.fallOfWickets.map((w) => (
                      <div key={`fow-${w.number}`} className="sc-fow-pill">
                        <strong>{w.runs}-{w.number}</strong> ({w.player}, {w.over} ov)
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="sc-empty">
              <strong>Detailed scorecard not started yet</strong>
              <p>This match is from a backup feed or hasn&apos;t begun innings play yet.</p>
            </div>
          )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ─── MAIN COMPACT STADIUM HUB ─────────────────────────────────────
  return (
    <div className="page">
      <div className="sc-theme">
        {/* Compact Top Bar */}
        <header className="sc-masthead">
          <div className="sc-masthead__left">
            <h1 className="sc-masthead__title">Cricket Scorecard</h1>
            <span className="sc-masthead__kicker">
              <Activity size={11} /> Live
            </span>
          </div>
          <div className="sc-masthead__actions">
            <button
              type="button"
              className="sc-btn sc-btn--light"
              style={{ padding: '6px 11px', fontSize: 12 }}
              onClick={() => (hubMode === 'world' ? loadLiveFeed({ force: true }) : loadCsk(true))}
            >
              <RefreshCw size={13} className={liveRefreshing ? 'sc-spin' : ''} /> Refresh
            </button>
          </div>
        </header>

        {/* Mode Switch + Search */}
        <div className="sc-tabs-bar">
          <div className="sc-mode-tabs">
            <button
              type="button"
              className={`sc-mode-tab ${hubMode === 'world' ? 'is-active' : ''}`}
              onClick={() => setHubMode('world')}
            >
              <Radio size={15} /> Live World ({liveCount})
            </button>
            <button
              type="button"
              className={`sc-mode-tab sc-mode-tab--csk ${hubMode === 'csk' ? 'is-active' : ''}`}
              onClick={() => setHubMode('csk')}
            >
              <Flame size={15} /> CSK Focus
            </button>
          </div>

          {hubMode === 'world' && (
            <div className="sc-search-box">
              <Search size={15} />
              <input
                placeholder="Search team, series, city..."
                value={liveSearch}
                onChange={(e) => setLiveSearch(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* ─── TAB 1: LIVE WORLD SCORES ─────────────────────────────── */}
        {hubMode === 'world' ? (
          <>
            <div className="sc-sources-bar">
              <div className="sc-sources-list">
                <span className="sc-sources-label">APIs:</span>
                <button
                  type="button"
                  className={`sc-source-pill ${preferredSource === 'auto' ? 'is-active' : ''}`}
                  onClick={() => {
                    setPreferredSource('auto');
                    loadLiveFeed({ force: true, source: 'auto' });
                  }}
                >
                  Auto
                </button>
                {(liveFeed.sourcesStatus || []).map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    className={`sc-source-pill ${s.active ? 'is-active' : ''} ${s.ok === false ? 'is-down' : ''}`}
                    disabled={s.needsKey}
                    onClick={() => {
                      if (s.needsKey) return;
                      setPreferredSource(s.key);
                      loadLiveFeed({ force: true, source: s.key });
                    }}
                  >
                    <span className={`sc-dot ${s.active ? 'sc-dot--ok' : s.ok === false ? 'sc-dot--down' : ''}`} />
                    {s.label}
                    {s.needsKey ? ' (Key)' : s.active ? ' • On' : ''}
                  </button>
                ))}
              </div>
              {liveFeed.updatedAt && (
                <span className="sc-updated">
                  {new Date(liveFeed.updatedAt).toLocaleTimeString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: true
                  })}{' '}
                  IST
                </span>
              )}
            </div>

            {/* Unified Single-Line Filter Bar: Status | Category | Date */}
            <div className="sc-filter-bar" role="toolbar" aria-label="Filter matches">
              <div className="sc-filter-group">
                {STATUS_FILTERS.map((st) => {
                  const count =
                    st === 'All' ? liveFeed.matches.length
                    : st === 'Live' ? liveCount
                    : st === 'Upcoming' ? upcomingCount
                    : pastCount;
                  return (
                    <button
                      key={st}
                      type="button"
                      className={`sc-chip ${categoryFilter === st ? 'is-active' : ''}`}
                      onClick={() => setCategoryFilter(st)}
                    >
                      {st}
                      {!liveLoading ? ` (${count})` : ''}
                    </button>
                  );
                })}
              </div>

              <span className="sc-filter-sep" aria-hidden="true" />

              <div className="sc-filter-controls">
                <select
                  className={`sc-filter-select ${typeFilter !== 'All' ? 'is-active' : ''}`}
                  aria-label="Filter by match category"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  {TYPE_FILTERS.map((t) => (
                    <option key={t} value={t}>
                      {t === 'All' ? 'All types' : t}
                    </option>
                  ))}
                </select>

                <div className={`sc-date-picker-pill ${selectedDateKey !== 'all' ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="sc-date-picker-trigger"
                    onClick={openCustomDatePicker}
                  >
                    <CalendarDays size={13} />
                    <span>
                      {selectedDateKey !== 'all' ? formatShortDatePill(selectedDateKey) : 'Date'}
                    </span>
                    {selectedDateKey !== 'all' && (
                      <span className="sc-date-pill__count">
                        {dateCountMap.get(selectedDateKey) || 0}
                      </span>
                    )}
                  </button>
                  {selectedDateKey !== 'all' && (
                    <button
                      type="button"
                      className="sc-date-picker-clear"
                      aria-label="Clear selected date"
                      onClick={() => setSelectedDateKey('all')}
                    >
                      <X size={12} />
                    </button>
                  )}
                  <input
                    ref={dateInputRef}
                    type="date"
                    className="sc-date-native-input"
                    aria-label="Select custom date"
                    value={selectedDateKey !== 'all' ? selectedDateKey : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedDateKey(val || 'all');
                    }}
                  />
                </div>
              </div>
            </div>

            {liveError ? (
              <div className="sc-empty">
                <strong>Live score feeds unavailable</strong>
                <p>{liveError}</p>
                <button type="button" className="sc-btn sc-btn--primary" onClick={() => loadLiveFeed({ force: true })}>
                  <RefreshCw size={14} /> Retry All APIs
                </button>
              </div>
            ) : liveLoading ? (
              <div className="sc-grid">
                <Skeleton height={160} />
                <Skeleton height={160} />
              </div>
            ) : filteredLiveMatches.length === 0 ? (
              <div className="sc-empty">
                <Radio size={28} />
                <strong>
                  {selectedDateKey !== 'all'
                    ? `No matches found on ${formatShortDatePill(selectedDateKey)}`
                    : 'No matches found'}
                </strong>
                <p>
                  {selectedDateKey !== 'all'
                    ? 'Try picking another date or clear the date filter.'
                    : 'Try clearing your search or switching filters.'}
                </p>
                {selectedDateKey !== 'all' && (
                  <button
                    type="button"
                    className="sc-btn sc-btn--outline"
                    onClick={() => setSelectedDateKey('all')}
                  >
                    Show all dates
                  </button>
                )}
              </div>
            ) : (
              <div className="sc-fade-in sc-grouped-feed">
                {groupedVisibleMatches.map((dg) => (
                  <section key={dg.dateKey} className="sc-date-group">
                    <div className="sc-date-header">
                      <span className="sc-date-header__label">
                        <CalendarDays size={13} /> {dg.dateLabel}
                      </span>
                      <span className="sc-date-header__count">
                        {dg.total} {dg.total === 1 ? 'match' : 'matches'}
                      </span>
                    </div>

                    {dg.seriesGroups.map((sg) => (
                      <div key={`${dg.dateKey}-${sg.seriesName}`} className="sc-series-group">
                        <div className="sc-series-banner">
                          <span className="sc-series-banner__title">{sg.seriesName}</span>
                          {sg.matches.length > 1 && (
                            <span className="sc-series-banner__count">{sg.matches.length}</span>
                          )}
                        </div>
                        <div className={sg.matches.length > 1 ? 'sc-series-carousel' : 'sc-series-single'}>
                          {sg.matches.map((m) => (
                            <LiveMatchCard
                              key={`${m.provider}-${m.id}`}
                              match={m}
                              cskNames={cskPlayersByMatchId.get(String(m.id))}
                              onOpen={openLiveScorecard}
                              hideSeries
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </section>
                ))}
                {visibleMatchCount < filteredLiveMatches.length && (
                  <div ref={matchSentinelRef} className="sc-scroll-sentinel">
                    Loading more matches ({visibleMatchCount}/{filteredLiveMatches.length})…
                  </div>
                )}
              </div>
            )}
          </>
        ) : cskLoading ? (
          <div className="stack">
            <Skeleton height={160} />
            <Skeleton height={120} />
            <Skeleton height={220} />
          </div>
        ) : cskError ? (
          <div className="sc-empty">
            <strong>Could not load CSK Focus</strong>
            <p>{cskError}</p>
            <button type="button" className="sc-btn sc-btn--primary" onClick={() => loadCsk(true)}>
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        ) : (
          /* ─── TAB 2: CSK PLAYERS FOCUS ───────────────────────────── */
          <>
            {/* Player Search + Filter Pills */}
            <div className="sc-tabs-bar">
              <div className="sc-chips">
                {['All', 'Playing Now', 'Batters', 'All-Rounders', 'WKs', 'Bowlers'].map((rf) => (
                  <button
                    key={rf}
                    type="button"
                    className={`sc-chip ${cskRoleFilter === rf ? 'is-active' : ''}`}
                    onClick={() => setCskRoleFilter(rf)}
                  >
                    {rf}
                    {rf === 'Playing Now' && cskData?.playingNowCount > 0
                      ? ` (${cskData.playingNowCount})`
                      : ''}
                  </button>
                ))}
              </div>
              <div className="sc-search-box" style={{ maxWidth: 260 }}>
                <Search size={15} />
                <input
                  placeholder="Search CSK player..."
                  value={cskSearch}
                  onChange={(e) => setCskSearch(e.target.value)}
                />
              </div>
            </div>

            {cskData?.enrichmentStatus === 'warming' && (
              <div className="sc-warming-pill">
                <RefreshCw size={12} className="sc-spin" /> Syncing latest domestic &amp; league form in background…
              </div>
            )}

            {/* Horizontal CSK Player Row Cards (scroll-based progressive loading) */}
            <div className="sc-prow-list sc-fade-in">
              {visibleCskPlayers.map((pl) => (
                <CskPlayerRow
                  key={`pcard-${pl.id}`}
                  player={pl}
                  onSelect={openPlayerModal}
                  onOpenMatch={openLiveScorecard}
                />
              ))}
            </div>

            {visiblePlayerCount < filteredCskPlayers.length && (
              <div ref={playerSentinelRef} className="sc-scroll-sentinel">
                Loading more CSK players ({visiblePlayerCount}/{filteredCskPlayers.length})…
              </div>
            )}

            {filteredCskPlayers.length === 0 && (
              <div className="sc-empty">
                <Users size={28} />
                <strong>No players match this filter</strong>
                <p>Try switching back to &ldquo;All&rdquo; or clearing the search.</p>
              </div>
            )}

            {/* CSK Recent Team Form */}
            <div className="sc-sheet">
              <div className="sc-sheet__head">
                <span className="sc-sheet__title">CSK Team Recent Form</span>
                <span className="sc-sheet__sub">Last {cskData?.form?.length || 0} matches</span>
              </div>
              {cskData?.form?.length ? (
                <>
                  <div className="sc-form-strip">
                    <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--sc-muted)', marginRight: 4 }}>FORM:</span>
                    {cskData.form.map((m) => (
                      <button
                        key={`form-${m.id}`}
                        type="button"
                        className={`sc-form-dot sc-form-dot--${m.outcome}`}
                        title={`${m.opponentName}: ${m.status}`}
                        onClick={() => openLiveScorecard(m)}
                      >
                        {m.outcome}
                      </button>
                    ))}
                  </div>
                  <div className="sc-csk-recent-list">
                    {cskData.form.map((m) => (
                      <div
                        key={`rec-${m.id}`}
                        className="sc-csk-recent-row"
                        onClick={() => openLiveScorecard(m)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <span className={`sc-form-dot sc-form-dot--${m.outcome}`} style={{ width: 28, height: 28, fontSize: 11, flexShrink: 0 }}>
                            {m.outcome}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--sc-ink)' }}>
                              CSK vs {m.opponentShort || m.opponentName}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--sc-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {m.status}
                            </div>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--sc-ink)' }}>{m.cskScore || '—'}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--sc-muted)' }}>{m.oppScore || '—'}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div style={{ padding: 18, fontSize: 13, color: 'var(--sc-muted)' }}>No recent CSK results found.</div>
              )}
            </div>

            {/* Upcoming Matches */}
            <div className="sc-sheet">
              <div className="sc-sheet__head">
                <span className="sc-sheet__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <CalendarDays size={14} /> Upcoming CSK Matches
                </span>
                <span className="sc-sheet__sub">{cskData?.upcoming?.length || 0} scheduled</span>
              </div>
              {cskData?.upcoming?.length ? (
                <div className="sc-csk-recent-list">
                  {cskData.upcoming.map((m) => (
                    <div key={`up-${m.id}`} className="sc-csk-recent-row" onClick={() => openLiveScorecard(m)}>
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--sc-ink)' }}>
                          {m.teamA.name} vs {m.teamB.name}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--sc-muted)' }}>
                          {m.seriesName}{m.venue ? ` • ${m.venue}` : ''}
                        </div>
                      </div>
                      <span className="sc-fmt">
                        {m.startTime
                          ? `${new Date(m.startTime).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' })} • ${new Date(m.startTime).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true })} IST`
                          : 'TBC'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: 18, fontSize: 13, color: 'var(--sc-muted)' }}>
                  No upcoming CSK matches are currently scheduled on Cricbuzz (next IPL fixture list will appear automatically once announced).
                </div>
              )}
            </div>

            {/* Support Staff — Horizontal Scroll Cards */}
            <div className="sc-sheet">
              <div className="sc-sheet__head">
                <span className="sc-sheet__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Users size={14} /> CSK Support Staff
                </span>
                <span className="sc-sheet__sub">{CSK_SUPPORT_STAFF.length} members</span>
              </div>
              <div className="sc-staff-strip">
                {CSK_SUPPORT_STAFF.map((st) => (
                  <a
                    key={st.name}
                    href={st.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`sc-staff-card sc-staff-card--${st.tag.toLowerCase()}`}
                  >
                    <div className="sc-staff-card__top">
                      <span className="sc-staff-country">{st.country}</span>
                      <ExternalLink size={11} style={{ color: 'var(--sc-muted)' }} />
                    </div>
                    <PlayerCartoonAvatar name={st.name} photoUrl={st.photoUrl} isLive={false} />
                    <div className="sc-staff-card__name">{st.name}</div>
                    <span className={`sc-staff-card__role sc-staff-role--${st.tag.toLowerCase()}`}>{st.role}</span>
                    <span className="sc-staff-card__meta">{st.meta}</span>
                  </a>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* CSK Player Detail Popup + AI Analyzed Form Meter (portaled to body) */}
      {selectedPlayer && (() => {
        const pl = selectedPlayer;
        const ipl = pl.iplStats || {};
        const formAnalysis = analyzePlayerForm(pl);
        return createPortal(
          <div
            className="sc-modal-backdrop"
            onClick={closePlayerModal}
            role="dialog"
            aria-modal="true"
            aria-label={`${pl.name} details`}
          >
            <div className="sc-modal" onClick={(e) => e.stopPropagation()}>
              <div className="sc-modal__hero">
                <div className="sc-modal__hero-left">
                  <PlayerCartoonAvatar
                    name={pl.name}
                    photoUrl={pl.photoUrl}
                    isLive={pl.isPlayingNow}
                  />
                  <div style={{ minWidth: 0 }}>
                    <h2 className="sc-modal__name">
                      {pl.name}
                      {pl.isPlayingNow && (
                        <span className="sc-live-tag sc-live-tag--sm" style={{ background: '#dc2626', color: '#fff', borderColor: '#dc2626' }}>
                          <span className="sc-dot sc-dot--live" style={{ background: '#fff' }} /> LIVE
                        </span>
                      )}
                    </h2>
                    <div className="sc-modal__sub">
                      <span className={`sc-csk-role sc-csk-role--${pl.role}`}>{roleLabel(pl.role)}</span>
                      {pl.tag && (
                        <span className="sc-state-tag" style={{ background: 'rgba(255,255,255,0.18)', color: '#fff' }}>
                          {pl.tag}
                        </span>
                      )}
                      {pl.profileUrl && (
                        <a
                          href={pl.profileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#fef08a', fontSize: 11.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                        >
                          Profile <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="sc-modal__close"
                  onClick={closePlayerModal}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="sc-modal__body">
                {pl.isPlayingNow && pl.liveMatch && (
                  <div
                    className="sc-prow__live-strip"
                    style={{ width: '100%', justifyContent: 'space-between', padding: '9px 12px' }}
                    onClick={() => openLiveScorecard(pl.liveMatch, { fromModal: true })}
                  >
                    <span>
                      <strong>
                        {pl.liveMatch.bat ? `Bat: ${pl.liveMatch.bat}` : ''}
                        {pl.liveMatch.bat && pl.liveMatch.bowl ? ' • ' : ''}
                        {pl.liveMatch.bowl ? `Bowl: ${pl.liveMatch.bowl}` : ''}
                        {!pl.liveMatch.bat && !pl.liveMatch.bowl ? (pl.liveMatch.yetToBat ? 'In XI • Yet to bat' : 'In Playing XI') : ''}
                      </strong>
                      {'  •  '}
                      {pl.liveMatch.teamA?.shortName} vs {pl.liveMatch.teamB?.shortName} ({pl.liveMatch.seriesName})
                    </span>
                    <span style={{ fontWeight: 800 }}>Scorecard →</span>
                  </div>
                )}

                {pl.iplStats && (
                  <div>
                    <div className="sc-modal-sec-title">IPL Career Stats</div>
                    <div className="sc-modal-stats">
                      <div className="sc-modal-stat">
                        <div className="sc-modal-stat__label">Matches</div>
                        <div className="sc-modal-stat__value">{ipl.matches}</div>
                      </div>
                      <div className="sc-modal-stat">
                        <div className="sc-modal-stat__label">Runs</div>
                        <div className="sc-modal-stat__value">{ipl.runs}</div>
                      </div>
                      <div className="sc-modal-stat">
                        <div className="sc-modal-stat__label">Average</div>
                        <div className="sc-modal-stat__value">{ipl.avg}</div>
                      </div>
                      <div className="sc-modal-stat">
                        <div className="sc-modal-stat__label">SR</div>
                        <div className="sc-modal-stat__value">{ipl.sr}</div>
                      </div>
                      <div className="sc-modal-stat">
                        <div className="sc-modal-stat__label">Highest</div>
                        <div className="sc-modal-stat__value">{ipl.highest}</div>
                      </div>
                      {Number(ipl.wickets) > 0 && (
                        <>
                          <div className="sc-modal-stat">
                            <div className="sc-modal-stat__label">Wickets</div>
                            <div className="sc-modal-stat__value">{ipl.wickets}</div>
                          </div>
                          <div className="sc-modal-stat">
                            <div className="sc-modal-stat__label">Eco</div>
                            <div className="sc-modal-stat__value">{ipl.eco}</div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {pl.recentBatting?.length > 0 && (
                  <div>
                    <div className="sc-modal-sec-title">Detailed Recent Batting</div>
                    <table className="sc-modal-table">
                      <thead>
                        <tr>
                          <th>Score</th>
                          <th>Opponent</th>
                          <th>Format</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pl.recentBatting.map((rb, idx) => (
                          <tr
                            key={`mb-${idx}`}
                            onClick={() => {
                              if (!rb.matchId) return;
                              openLiveScorecard({
                                id: rb.matchId,
                                hasScorecard: true,
                                provider: 'cricbuzz',
                                seriesName: `${rb.format} vs ${rb.opponent}`,
                                matchFormat: rb.format,
                                teamA: { name: pl.name, innings: [] },
                                teamB: { name: rb.opponent, innings: [] },
                                status: rb.date,
                                link: rb.link
                              }, { fromModal: true });
                            }}
                          >
                            <td><strong style={{ color: '#5eead4' }}>{rb.score}</strong></td>
                            <td>vs {rb.opponent}</td>
                            <td><span className="sc-mini-row__fmt">{rb.format}</span></td>
                            <td style={{ color: '#a1a1aa' }}>{rb.date}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {pl.recentBowling?.length > 0 && (
                  <div>
                    <div className="sc-modal-sec-title">Detailed Recent Bowling</div>
                    <table className="sc-modal-table">
                      <thead>
                        <tr>
                          <th>Figures</th>
                          <th>Opponent</th>
                          <th>Format</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pl.recentBowling.map((rw, idx) => (
                          <tr
                            key={`mw-${idx}`}
                            onClick={() => {
                              if (!rw.matchId) return;
                              openLiveScorecard({
                                id: rw.matchId,
                                hasScorecard: true,
                                provider: 'cricbuzz',
                                seriesName: `${rw.format} vs ${rw.opponent}`,
                                matchFormat: rw.format,
                                teamA: { name: pl.name, innings: [] },
                                teamB: { name: rw.opponent, innings: [] },
                                status: rw.date,
                                link: rw.link
                              }, { fromModal: true });
                            }}
                          >
                            <td><strong style={{ color: '#a5b4fc' }}>{rw.figure}</strong></td>
                            <td>vs {rw.opponent}</td>
                            <td><span className="sc-mini-row__fmt">{rw.format}</span></td>
                            <td style={{ color: '#a1a1aa' }}>{rw.date}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* AI Analyzed Form Meter */}
                <section className="sc-form-meter">
                  <div className="sc-form-meter__top">
                    <span className="sc-form-meter__title">
                      <Sparkles size={14} /> AI Analyzed Form Meter
                    </span>
                    <div className="sc-form-meter__score-wrap">
                      <span className="sc-form-meter__score">
                        {formAnalysis.score !== null ? `${formAnalysis.score}/100` : '—'}
                      </span>
                      <span className={`sc-form-meter__tier sc-form-meter__tier--${formAnalysis.tone}`}>
                        {formAnalysis.tier}
                      </span>
                    </div>
                  </div>

                  {formAnalysis.score !== null && (
                    <div>
                      <div className="sc-meter-track">
                        <span
                          className="sc-meter-marker"
                          style={{ left: `${formAnalysis.score}%` }}
                        />
                      </div>
                      <div className="sc-meter-scale">
                        <span>Cold</span>
                        <span>Mixed</span>
                        <span>Steady</span>
                        <span>Hot</span>
                        <span>On Fire</span>
                      </div>
                    </div>
                  )}

                  {formAnalysis.chips.length > 0 && (
                    <div className="sc-form-meter__chips">
                      {formAnalysis.chips.map((c) => (
                        <span key={c.label} className="sc-form-meter__chip">
                          {c.label}: <strong>{c.value}</strong>
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="sc-form-meter__insight">{formAnalysis.insight}</p>
                </section>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
}
