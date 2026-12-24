import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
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

const CATEGORY_FILTERS = ['All', 'Live', 'International', 'League', 'Domestic', 'Women'];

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

export default function Scorecard() {
  const [hubMode, setHubMode] = useState('world'); // 'world' | 'csk'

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

  // CSK Focus state
  const [cskData, setCskData] = useState(null);
  const [cskLoading, setCskLoading] = useState(true);
  const [cskError, setCskError] = useState('');
  const [cskRoleFilter, setCskRoleFilter] = useState('All');
  const [cskSearch, setCskSearch] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState(null);

  // Full In-App Live Scorecard state
  const [selectedLiveMatch, setSelectedLiveMatch] = useState(null);
  const [scorecardData, setScorecardData] = useState(null);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [scorecardError, setScorecardError] = useState('');
  const [activeInningsTab, setActiveInningsTab] = useState(0);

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

  const openLiveScorecard = async (match) => {
    setSelectedLiveMatch(match);
    setActiveInningsTab(0);
    setScorecardError('');
    if (!match?.hasScorecard) {
      setScorecardData(null);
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
  };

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
    }, 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedLiveMatch?.hasScorecard || !selectedLiveMatch?.isLive) return undefined;
    const t = setInterval(() => {
      refreshSelectedScorecard();
    }, 20000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLiveMatch?.id, selectedLiveMatch?.isLive]);

  useEffect(() => {
    if (!selectedPlayer) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Push a history entry so mobile Back closes the popup instead of leaving the page
    const pushed = { scPlayerModal: true };
    window.history.pushState(pushed, '');
    let closedByPop = false;

    const onPopState = () => {
      closedByPop = true;
      setSelectedPlayer(null);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedPlayer(null);
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKey);
      if (!closedByPop && window.history.state?.scPlayerModal) {
        window.history.back();
      }
    };
  }, [selectedPlayer]);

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

  const filteredLiveMatches = useMemo(() => {
    const q = liveSearch.trim().toLowerCase();
    return liveFeed.matches.filter((m) => {
      if (categoryFilter === 'Live' && !m.isLive) return false;
      if (
        categoryFilter !== 'All' &&
        categoryFilter !== 'Live' &&
        String(m.category || '').toLowerCase() !== categoryFilter.toLowerCase()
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
  }, [liveFeed.matches, liveSearch, categoryFilter]);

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

  // ─── FULL IN-APP SCORECARD DETAIL VIEW ────────────────────────────
  if (selectedLiveMatch) {
    const inningsList = scorecardData?.innings || [];
    const currentInn = inningsList[activeInningsTab] || inningsList[0] || null;
    const hdr = scorecardData?.header || {};

    return (
      <div className="page">
        <div className="sc-theme">
          <div className="sc-detail-topbar">
            <button
              type="button"
              className="sc-btn sc-btn--outline"
              onClick={() => {
                setSelectedLiveMatch(null);
                setScorecardData(null);
                setScorecardError('');
              }}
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

          {scorecardLoading ? (
            <div className="stack">
              <Skeleton height={240} />
              <Skeleton height={180} />
            </div>
          ) : scorecardError ? (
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

            <div className="sc-chips">
              {CATEGORY_FILTERS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`sc-chip ${categoryFilter === cat ? 'is-active' : ''}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat}
                </button>
              ))}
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
                <strong>No matches found</strong>
                <p>Try clearing your search or switching category filter.</p>
              </div>
            ) : (
              <div className="sc-grid">
                {filteredLiveMatches.map((m) => (
                  <article
                    key={`${m.provider}-${m.id}`}
                    className={`sc-card sc-card--${m.stateKind || 'upcoming'}`}
                    onClick={() => openLiveScorecard(m)}
                  >
                    <div className="sc-card__header">
                      <span className="sc-series">
                        {m.seriesName}
                        {m.matchDesc ? ` • ${m.matchDesc}` : ''}
                      </span>
                      <div className="sc-badges">
                        {cskPlayersByMatchId.has(String(m.id)) && (
                          <span
                            className="sc-csk-mini-tag"
                            title={`CSK: ${cskPlayersByMatchId.get(String(m.id)).join(', ')}`}
                          >
                            CSK
                          </span>
                        )}
                        {m.matchFormat && <span className={fmtClass(m.matchFormat)}>{m.matchFormat}</span>}
                        {m.isLive ? (
                          <span className="sc-live-tag">
                            <span className="sc-dot sc-dot--live" /> Live
                          </span>
                        ) : (
                          <span className="sc-state-tag">{m.state || m.stateKind}</span>
                        )}
                      </div>
                    </div>

                    <div className="sc-card__body">
                      <div className="sc-team-row">
                        <div className="sc-team-left">
                          <TeamBadge name={m.teamA?.name} shortName={m.teamA?.shortName || 'T1'} />
                          <span className="sc-team-name">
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
                        <div className="sc-team-row">
                          <div className="sc-team-left">
                            <TeamBadge name={m.teamB?.name} shortName={m.teamB?.shortName || 'T2'} alt />
                            <span className="sc-team-name">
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

                      <div
                        className={`sc-status-line ${
                          m.isLive ? 'sc-status-line--live' : m.stateKind === 'completed' ? 'sc-status-line--done' : ''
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
                ))}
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

            {/* Horizontal CSK Player Row Cards */}
            <div className="sc-prow-list">
              {filteredCskPlayers.map((pl) => {
                const ipl = pl.iplStats || {};
                const hasBat = pl.recentBatting?.length > 0;
                const hasBowl = pl.recentBowling?.length > 0;
                return (
                  <article
                    key={`pcard-${pl.id}`}
                    className={`sc-prow ${pl.isPlayingNow ? 'sc-prow--live' : ''}`}
                    onClick={() => setSelectedPlayer(pl)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedPlayer(pl);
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
                            >
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </h3>
                        <span className={`sc-csk-role sc-csk-role--${pl.role}`}>
                          {roleLabel(pl.role)}
                        </span>
                        {pl.tag && (
                          <span className="sc-state-tag" style={{ background: pl.tag === 'Captain' ? '#fef08a' : pl.tag.startsWith('Auction') || pl.tag.startsWith('Traded') ? '#e0f2fe' : '#f1f5f9', color: pl.tag === 'Captain' ? '#854d0e' : pl.tag.startsWith('Auction') || pl.tag.startsWith('Traded') ? '#075985' : '#475569' }}>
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
                            openLiveScorecard(pl.liveMatch);
                          }}
                        >
                          <strong style={{ color: '#991b1b' }}>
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
              })}
            </div>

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
            onClick={() => setSelectedPlayer(null)}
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
                  onClick={() => setSelectedPlayer(null)}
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
                    onClick={() => {
                      const lm = pl.liveMatch;
                      setSelectedPlayer(null);
                      openLiveScorecard(lm);
                    }}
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
                              setSelectedPlayer(null);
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
                              });
                            }}
                          >
                            <td><strong style={{ color: '#0b5d3b' }}>{rb.score}</strong></td>
                            <td>vs {rb.opponent}</td>
                            <td><span className="sc-mini-row__fmt">{rb.format}</span></td>
                            <td style={{ color: '#64748b' }}>{rb.date}</td>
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
                              setSelectedPlayer(null);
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
                              });
                            }}
                          >
                            <td><strong style={{ color: '#3730a3' }}>{rw.figure}</strong></td>
                            <td>vs {rw.opponent}</td>
                            <td><span className="sc-mini-row__fmt">{rw.format}</span></td>
                            <td style={{ color: '#64748b' }}>{rw.date}</td>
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
