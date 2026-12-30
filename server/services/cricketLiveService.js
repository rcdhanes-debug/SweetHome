const CACHE_TTL_MS = 8 * 1000;
const SCORECARD_TTL_MS = 6 * 1000;

function getCricApiKey() {
  if (process.env.CRICAPI_KEY) return String(process.env.CRICAPI_KEY).trim();
  try {
    require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
  } catch (_) {}
  return String(process.env.CRICAPI_KEY || '').trim();
}

let feedCache = { ts: 0, payload: null };
let feedInFlight = null;
const scorecardCache = new Map();
const scorecardInFlight = new Map();

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function decodeXml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function makeShortName(name) {
  const clean = String(name || '').replace(/[^A-Za-z0-9\s]/g, '').trim();
  if (!clean) return 'TBC';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  if (words.length === 2) return (words[0][0] + words[1].slice(0, 2)).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}

function extractRscText(html) {
  const pushes = [];
  const re = /self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      pushes.push(JSON.parse(`"${m[1]}"`));
    } catch (_) {
      // skip malformed chunk
    }
  }
  return pushes.join('\n');
}

function extractJsonValue(text, key, fromIndex = 0) {
  const needle = `"${key}":`;
  const idx = text.indexOf(needle, fromIndex);
  if (idx === -1) return null;
  let start = idx + needle.length;
  while (start < text.length && /\s/.test(text[start])) start += 1;
  const openChar = text[start];
  if (openChar !== '{' && openChar !== '[') return null;
  const closeChar = openChar === '{' ? '}' : ']';

  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        const raw = text.slice(start, i + 1);
        try {
          return JSON.parse(raw);
        } catch (_) {
          return null;
        }
      }
    }
  }
  return null;
}

function formatCricbuzzScore(teamScore) {
  if (!teamScore || typeof teamScore !== 'object') return { text: '', innings: [] };
  const innings = [];
  for (const k of ['inngs1', 'inngs2']) {
    const inn = teamScore[k];
    if (!inn) continue;
    const runs = inn.runs ?? 0;
    const wkts = inn.wickets !== undefined ? `/${inn.wickets}` : '/0';
    const overs = inn.overs !== undefined ? `${inn.overs}` : '';
    const dec = inn.isDeclared ? ' d' : '';
    innings.push({
      runs,
      wickets: inn.wickets ?? 0,
      overs: inn.overs ?? 0,
      declared: Boolean(inn.isDeclared),
      display: `${runs}${wkts}${dec}`,
      oversText: overs ? `${overs} ov` : ''
    });
  }
  const text = innings.map((i) => (i.oversText ? `${i.display} (${i.oversText})` : i.display)).join(' & ');
  return { text, innings };
}

function convertGmtToIst(text) {
  if (!text) return '';
  const str = String(text);
  // Matches e.g. "Dec 24, 13:30 GMT" or "Dec 24, 13:30 UTC"
  const full = str.replace(
    /\b([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{1,2}):(\d{2})\s*(?:GMT|UTC)\b/g,
    (_, mon, day, hh, mm) => {
      const year = new Date().getUTCFullYear();
      const parsed = Date.parse(`${mon} ${day}, ${year} ${hh.padStart(2, '0')}:${mm}:00 UTC`);
      if (Number.isNaN(parsed)) return `${mon} ${day}, ${hh}:${mm} GMT`;
      const d = new Date(parsed);
      const datePart = d.toLocaleDateString('en-US', {
        timeZone: 'Asia/Kolkata',
        month: 'short',
        day: 'numeric'
      });
      const timePart = d.toLocaleTimeString('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
      return `${datePart}, ${timePart} IST`;
    }
  );
  // Fallback for bare "13:30 GMT"
  return full.replace(/\b(\d{1,2}):(\d{2})\s*(?:GMT|UTC)\b/g, (_, hh, mm) => {
    const totalMin = Number(hh) * 60 + Number(mm) + 330;
    const istMin = ((totalMin % 1440) + 1440) % 1440;
    const h24 = Math.floor(istMin / 60);
    const m = istMin % 60;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period} IST`;
  });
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

function compareMatches(a, b, priority) {
  const pDiff = (priority[a.stateKind] ?? 3) - (priority[b.stateKind] ?? 3);
  if (pDiff !== 0) return pDiff;
  const indDiff = getIndiaPriority(a) - getIndiaPriority(b);
  if (indDiff !== 0) return indDiff;
  const tA = a.startTime ? Date.parse(a.startTime) : 0;
  const tB = b.startTime ? Date.parse(b.startTime) : 0;
  if (a.stateKind === 'upcoming') {
    if (tA && tB) return tA - tB;
    return (tB ? 1 : 0) - (tA ? 1 : 0);
  }
  return tB - tA;
}

function normalizeState(state = '') {
  const s = String(state).toLowerCase();
  if (s.includes('progress') || s.includes('live') || s.includes('break') || s.includes('lunch') || s.includes('tea') || s.includes('stumps') || s.includes('rain') || s.includes('delay') || s.includes('toss')) {
    return 'live';
  }
  if (s.includes('complete') || s.includes('abandon') || s.includes('draw') || s.includes('no result')) {
    return 'completed';
  }
  return 'upcoming';
}

// ─── PROVIDER 1: Cricbuzz Rich Live Feed ────────────────────────────
async function fetchFromCricbuzz() {
  const res = await fetch('https://www.cricbuzz.com/cricket-match/live-scores', {
    headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(9000)
  });
  if (!res.ok) throw new Error(`Cricbuzz HTTP ${res.status}`);
  const html = await res.text();
  const rsc = extractRscText(html);

  const typeMatches = extractJsonValue(rsc, 'typeMatches');
  if (!Array.isArray(typeMatches) || typeMatches.length === 0) {
    throw new Error('Cricbuzz payload missing typeMatches');
  }

  const seen = new Set();
  const matches = [];

  for (const tm of typeMatches) {
    const category = tm.matchType || 'Other';
    for (const sm of tm.seriesMatches || []) {
      const wrapper = sm.seriesAdWrapper;
      if (!wrapper || !Array.isArray(wrapper.matches)) continue;
      for (const m of wrapper.matches) {
        const info = m.matchInfo;
        if (!info || !info.matchId) continue;
        const id = String(info.matchId);
        if (seen.has(id)) continue;
        seen.add(id);

        const s1 = formatCricbuzzScore(m.matchScore?.team1Score);
        const s2 = formatCricbuzzScore(m.matchScore?.team2Score);
        const stateKind = normalizeState(info.state);
        const isLive = stateKind === 'live';

        const venueParts = [info.venueInfo?.ground, info.venueInfo?.city].filter(Boolean);
        const lastStart = info.startDate ? Number(info.startDate) : null;

        matches.push({
          id,
          provider: 'cricbuzz',
          hasScorecard: true,
          category,
          seriesName: info.seriesName || wrapper.seriesName || '',
          matchDesc: info.matchDesc || '',
          matchFormat: info.matchFormat || '',
          state: info.state || '',
          stateKind,
          isLive,
          status: convertGmtToIst(info.status || info.state || 'Live'),
          startTime: lastStart ? new Date(lastStart).toISOString() : null,
          venue: venueParts.join(', '),
          teamA: {
            id: info.team1?.teamId || null,
            name: info.team1?.teamName || 'Team A',
            shortName: info.team1?.teamSName || makeShortName(info.team1?.teamName),
            score: s1.text,
            innings: s1.innings,
            batting: isLive && Boolean(m.matchScore?.team1Score) && (!m.matchScore?.team2Score || s1.innings.length > s2.innings.length)
          },
          teamB: {
            id: info.team2?.teamId || null,
            name: info.team2?.teamName || 'Team B',
            shortName: info.team2?.teamSName || makeShortName(info.team2?.teamName),
            score: s2.text,
            innings: s2.innings,
            batting: isLive && Boolean(m.matchScore?.team2Score) && s2.innings.length >= s1.innings.length
          },
          link: `https://www.cricbuzz.com/live-cricket-scorecard/${id}/match`,
          source: 'Cricbuzz Live'
        });
      }
    }
  }

  if (matches.length === 0) throw new Error('Cricbuzz returned 0 matches');

  const priority = { live: 0, upcoming: 1, completed: 2 };
  matches.sort((a, b) => compareMatches(a, b, priority));

  return {
    source: 'Cricbuzz Live',
    provider: 'cricbuzz',
    matches
  };
}

// ─── PROVIDER 2: CricketData.org / CricAPI (optional key) ───────────
async function fetchFromCricApi(apiKey) {
  const url = `https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(apiKey)}&offset=0`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`CricketData HTTP ${res.status}`);
  const data = await res.json();
  if (data.status !== 'success' || !Array.isArray(data.data)) {
    throw new Error(data.reason || 'Invalid CricketData response');
  }

  const matches = data.data.map((m) => {
    const tA = m.teams?.[0] || 'Team A';
    const tB = m.teams?.[1] || 'Team B';
    const iA = (m.score || [])
      .filter((s) => (s.inning || '').toLowerCase().startsWith(tA.toLowerCase()))
      .map((s) => ({
        runs: s.r,
        wickets: s.w,
        overs: s.o,
        display: `${s.r}/${s.w}`,
        oversText: `${s.o} ov`
      }));
    const iB = (m.score || [])
      .filter((s) => (s.inning || '').toLowerCase().startsWith(tB.toLowerCase()))
      .map((s) => ({
        runs: s.r,
        wickets: s.w,
        overs: s.o,
        display: `${s.r}/${s.w}`,
        oversText: `${s.o} ov`
      }));
    const isLive = Boolean(m.matchStarted && !m.matchEnded);
    const stateKind = isLive ? 'live' : m.matchEnded ? 'completed' : 'upcoming';

    return {
      id: m.id,
      provider: 'cricapi',
      hasScorecard: false,
      category: m.matchType ? m.matchType.toUpperCase() : 'International',
      seriesName: m.name || '',
      matchDesc: '',
      matchFormat: (m.matchType || '').toUpperCase(),
      state: isLive ? 'In Progress' : m.matchEnded ? 'Complete' : 'Upcoming',
      stateKind,
      isLive,
      status: convertGmtToIst(m.status || (isLive ? 'Live' : 'Scheduled')),
      startTime: m.dateTimeGMT || null,
      venue: m.venue || '',
      teamA: {
        name: tA,
        shortName: makeShortName(tA),
        score: iA.map((i) => `${i.display} (${i.oversText})`).join(' & '),
        innings: iA,
        batting: isLive
      },
      teamB: {
        name: tB,
        shortName: makeShortName(tB),
        score: iB.map((i) => `${i.display} (${i.oversText})`).join(' & '),
        innings: iB,
        batting: false
      },
      link: '',
      source: 'CricketData.org'
    };
  });

  const priority = { live: 0, upcoming: 1, completed: 2 };
  matches.sort((a, b) => compareMatches(a, b, priority));
  return {
    source: 'CricketData.org',
    provider: 'cricapi',
    matches
  };
}

// ─── PROVIDER 3: ESPNcricinfo Public RSS (keyless backup) ───────────
function parseRssTeam(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  const batting = /\*/.test(cleaned);
  const noStar = cleaned.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  const m = noStar.match(/^(.*?)\s+(\d+(?:\/\d+)?(?:\s*&\s*\d+(?:\/\d+)?)?(?:\s*d)?)$/);
  if (m) {
    const score = m[2].trim();
    const parts = score.split('/');
    return {
      name: m[1].trim(),
      shortName: makeShortName(m[1].trim()),
      score,
      innings: [{ display: score, oversText: '', runs: Number(parts[0]) || 0, wickets: Number(parts[1]) || 0 }],
      batting
    };
  }
  return {
    name: noStar,
    shortName: makeShortName(noStar),
    score: '',
    innings: [],
    batting
  };
}

async function fetchFromEspnRss() {
  const res = await fetch('https://static.cricinfo.com/rss/livescores.xml', {
    headers: { 'User-Agent': 'SweetHomeHQ/1.0' },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) throw new Error(`ESPNcricinfo RSS HTTP ${res.status}`);
  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

  const matches = items
    .map((chunk, idx) => {
      const title = decodeXml((chunk.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
      const link = decodeXml((chunk.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '');
      if (!title) return null;
      const parts = title.split(/\s+v\s+/i);
      const teamA = parseRssTeam(parts[0] || title);
      const teamB = parseRssTeam(parts[1] || '');
      const isLive = title.includes('*');
      const id = (link.match(/\/match\/(\d+)/) || [])[1] || `espn-${idx}`;

      return {
        id,
        provider: 'espncricinfo',
        hasScorecard: false,
        category: 'Live Feed',
        seriesName: 'ESPNcricinfo Live Scores',
        matchDesc: '',
        matchFormat: '',
        state: isLive ? 'In Progress' : 'Update',
        stateKind: isLive ? 'live' : 'upcoming',
        isLive,
        status: isLive ? 'Match in progress' : teamA.score || teamB.score ? 'Score update' : 'Scheduled',
        startTime: null,
        venue: '',
        teamA,
        teamB,
        link: link ? link.replace(/^http:\/\//i, 'https://') : '',
        source: 'ESPNcricinfo RSS'
      };
    })
    .filter(Boolean);

  matches.sort((a, b) => Number(b.isLive) - Number(a.isLive));
  return {
    source: 'ESPNcricinfo RSS',
    provider: 'espncricinfo',
    matches
  };
}

// ─── Public: Multi-API Fallback Chain ───────────────────────────────
async function refreshLiveScores(prefer = 'auto') {
  const now = Date.now();
  const cricApiKey = getCricApiKey();
  const providers = [
    { key: 'cricbuzz', label: 'Cricbuzz Live', fn: fetchFromCricbuzz },
    ...(cricApiKey
      ? [{ key: 'cricapi', label: 'CricketData.org', fn: () => fetchFromCricApi(cricApiKey) }]
      : []),
    { key: 'espncricinfo', label: 'ESPNcricinfo RSS', fn: fetchFromEspnRss }
  ];

  // Reorder if user asked for a specific backup source
  if (prefer && prefer !== 'auto') {
    providers.sort((a, b) => (a.key === prefer ? -1 : b.key === prefer ? 1 : 0));
  }

  const sourcesStatus = [];
  let winner = null;

  for (const p of providers) {
    try {
      const result = await p.fn();
      sourcesStatus.push({
        key: p.key,
        label: p.label,
        ok: true,
        count: result.matches.length,
        active: !winner
      });
      if (!winner) {
        winner = result;
        // Don't slow down response waiting for backups once primary succeeds
        if (prefer === 'auto') break;
      }
    } catch (err) {
      sourcesStatus.push({
        key: p.key,
        label: p.label,
        ok: false,
        error: err.message,
        active: false
      });
    }
  }

  if (!winner) {
    throw new Error('All live cricket APIs are temporarily unavailable.');
  }

  // Mark remaining untested backup sources as standby
  for (const p of providers) {
    if (!sourcesStatus.some((s) => s.key === p.key)) {
      sourcesStatus.push({ key: p.key, label: p.label, ok: null, active: false, standby: true });
    }
  }

  if (!cricApiKey) {
    sourcesStatus.push({
      key: 'cricapi',
      label: 'CricketData.org',
      ok: null,
      active: false,
      needsKey: true
    });
  }

  const payload = {
    ...winner,
    sourcesStatus,
    updatedAt: new Date().toISOString()
  };

  if (prefer === 'auto') {
    feedCache = { ts: now, payload };
  }
  return { ...payload, cached: false };
}

async function getLiveScores({ force = false, prefer = 'auto' } = {}) {
  const now = Date.now();
  const isFresh = feedCache.payload && now - feedCache.ts < CACHE_TTL_MS;
  if (!force && prefer === 'auto' && isFresh) {
    return { ...feedCache.payload, cached: true };
  }

  // Stale-while-revalidate: serve cached feed immediately while refreshing in background
  if (!force && prefer === 'auto' && feedCache.payload) {
    if (!feedInFlight) {
      feedInFlight = refreshLiveScores('auto')
        .catch(() => {})
        .finally(() => {
          feedInFlight = null;
        });
    }
    return { ...feedCache.payload, cached: true, stale: true };
  }

  if (prefer === 'auto' && feedInFlight) {
    return feedInFlight;
  }

  const job = refreshLiveScores(prefer);
  if (prefer === 'auto') {
    feedInFlight = job.finally(() => {
      feedInFlight = null;
    });
    return feedInFlight;
  }
  return job;
}

// ─── Full In-App Scorecard (from Cricbuzz) ──────────────────────────
async function getMatchScorecard(matchId) {
  const safeId = String(matchId || '').replace(/[^0-9]/g, '');
  if (!safeId) throw new Error('Invalid match ID.');

  const now = Date.now();
  const cached = scorecardCache.get(safeId);
  if (cached && now - cached.ts < SCORECARD_TTL_MS) {
    return { ...cached.payload, cached: true };
  }
  if (scorecardInFlight.has(safeId)) {
    return scorecardInFlight.get(safeId);
  }

  const job = (async () => {
  const url = `https://www.cricbuzz.com/live-cricket-scorecard/${safeId}/match`;
  const res = await fetch(url, {
    headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(9000)
  });
  if (!res.ok) throw new Error(`Scorecard HTTP ${res.status}`);
  const html = await res.text();
  const rsc = extractRscText(html);

  const rawCards = extractJsonValue(rsc, 'scoreCard');
  const matchHeader = extractJsonValue(rsc, 'matchHeader') || {};

  if (!Array.isArray(rawCards)) {
    throw new Error('Detailed scorecard not available yet for this match.');
  }

  const innings = rawCards.map((card, idx) => {
    const batDetails = card.batTeamDetails || {};
    const bowlDetails = card.bowlTeamDetails || {};
    const scoreDetails = card.scoreDetails || {};
    const extras = card.extrasData || {};

    const batters = Object.values(batDetails.batsmenData || {})
      .filter((b) => b && b.batName && (b.balls > 0 || b.runs > 0 || b.outDesc))
      .map((b) => ({
        id: b.batId,
        name: b.batName,
        isCaptain: Boolean(b.isCaptain),
        isKeeper: Boolean(b.isKeeper),
        runs: b.runs ?? 0,
        balls: b.balls ?? 0,
        fours: b.fours ?? 0,
        sixes: b.sixes ?? 0,
        strikeRate: b.strikeRate ?? 0,
        outDesc: b.outDesc || 'not out',
        isNotOut: !b.outDesc || String(b.outDesc).toLowerCase().includes('batting') || String(b.outDesc).toLowerCase() === 'not out'
      }));

    const yetToBat = Object.values(batDetails.batsmenData || {})
      .filter((b) => b && b.batName && b.balls === 0 && b.runs === 0 && !b.outDesc)
      .map((b) => b.batName);

    const bowlers = Object.values(bowlDetails.bowlersData || {})
      .filter((bw) => bw && bw.bowlName)
      .map((bw) => ({
        id: bw.bowlerId,
        name: bw.bowlName,
        overs: bw.overs ?? 0,
        maidens: bw.maidens ?? 0,
        runs: bw.runs ?? 0,
        wickets: bw.wickets ?? 0,
        economy: bw.economy ?? 0,
        wides: bw.wides ?? 0,
        noBalls: bw.no_balls ?? 0
      }));

    const fallOfWickets = Object.values(card.wicketsData || {})
      .filter((w) => w && w.batName)
      .sort((a, b) => (a.wktNbr ?? 0) - (b.wktNbr ?? 0))
      .map((w) => ({
        number: w.wktNbr,
        player: w.batName,
        runs: w.wktRuns,
        over: w.wktOver
      }));

    return {
      inningsNumber: card.inningsId || idx + 1,
      battingTeam: batDetails.batTeamName || `Innings ${idx + 1}`,
      battingShortName: batDetails.batTeamShortName || '',
      bowlingTeam: bowlDetails.bowlTeamName || '',
      runs: scoreDetails.runs ?? 0,
      wickets: scoreDetails.wickets ?? 0,
      overs: scoreDetails.overs ?? 0,
      runRate: scoreDetails.runRate ?? 0,
      declared: Boolean(scoreDetails.isDeclared),
      extras: {
        total: extras.total ?? 0,
        wides: extras.wides ?? 0,
        noBalls: extras.noBalls ?? 0,
        byes: extras.byes ?? 0,
        legByes: extras.legByes ?? 0,
        penalty: extras.penalty ?? 0
      },
      batters,
      yetToBat,
      bowlers,
      fallOfWickets
    };
  });

  const toss = matchHeader.tossResults?.tossWinnerName
    ? `${matchHeader.tossResults.tossWinnerName} opted to ${matchHeader.tossResults.decision || 'bat'}`
    : '';

  const payload = {
    matchId: safeId,
    source: 'Cricbuzz Live Scorecard',
    updatedAt: new Date().toISOString(),
    header: {
      matchDesc: matchHeader.matchDescription || '',
      matchFormat: matchHeader.matchFormat || '',
      state: matchHeader.state || '',
      status: convertGmtToIst(matchHeader.status || ''),
      toss,
      playerOfMatch: (matchHeader.playersOfTheMatch || []).map((p) => p.name).filter(Boolean).join(', ')
    },
    innings,
    externalUrl: url
  };

  scorecardCache.set(safeId, { ts: now, payload });
  return { ...payload, cached: false };
  })();

  scorecardInFlight.set(safeId, job);
  try {
    return await job;
  } finally {
    scorecardInFlight.delete(safeId);
  }
}

// ─── CSK FOCUS (Chennai Super Kings — teamId 58) ────────────────────
let cskCache = { ts: 0, payload: null };
let cskInFlight = null;
let domesticInFlight = null;
const CSK_CACHE_TTL_MS = 3 * 60 * 1000;
const PLAYER_CACHE_TTL_MS = 15 * 60 * 1000;
const playerCache = new Map();
const CSK_TEAM_ID = 58;

function isCskMatch(m) {
  const names = [m?.teamA?.name, m?.teamB?.name, m?.teamA?.shortName, m?.teamB?.shortName]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
  return names.some((n) => n.includes('chennai') || n === 'csk');
}

function parseMatchEntry(m, fallbackSeries = '') {
  const info = m?.matchInfo;
  if (!info?.matchId) return null;
  const s1 = formatCricbuzzScore(m.matchScore?.team1Score);
  const s2 = formatCricbuzzScore(m.matchScore?.team2Score);
  const stateKind = normalizeState(info.state);
  const status = convertGmtToIst(String(info.status || info.state || ''));
  const statusLower = status.toLowerCase();
  const isCskTeam1 = String(info.team1?.teamName || '').toLowerCase().includes('chennai');
  const opponent = isCskTeam1 ? info.team2 : info.team1;
  const cskScore = isCskTeam1 ? s1 : s2;
  const oppScore = isCskTeam1 ? s2 : s1;

  let outcome = 'NR';
  if (stateKind === 'completed') {
    if (statusLower.includes('chennai') && statusLower.includes('won')) outcome = 'W';
    else if (statusLower.includes('won')) outcome = 'L';
    else if (statusLower.includes('tie') || statusLower.includes('draw')) outcome = 'T';
  } else if (stateKind === 'live') {
    outcome = 'LIVE';
  }

  return {
    id: String(info.matchId),
    provider: 'cricbuzz',
    hasScorecard: true,
    category: 'League',
    seriesName: info.seriesName || fallbackSeries || 'Indian Premier League',
    matchDesc: info.matchDesc || '',
    matchFormat: info.matchFormat || 'T20',
    state: info.state || '',
    stateKind,
    isLive: stateKind === 'live',
    status,
    outcome,
    startTime: info.startDate ? new Date(Number(info.startDate)).toISOString() : null,
    venue: [info.venueInfo?.ground, info.venueInfo?.city].filter(Boolean).join(', '),
    teamA: {
      id: info.team1?.teamId || null,
      name: info.team1?.teamName || 'Team A',
      shortName: info.team1?.teamSName || makeShortName(info.team1?.teamName),
      score: s1.text,
      innings: s1.innings
    },
    teamB: {
      id: info.team2?.teamId || null,
      name: info.team2?.teamName || 'Team B',
      shortName: info.team2?.teamSName || makeShortName(info.team2?.teamName),
      score: s2.text,
      innings: s2.innings
    },
    cskScore: cskScore.text,
    oppScore: oppScore.text,
    opponentName: opponent?.teamName || '',
    opponentShort: opponent?.teamSName || makeShortName(opponent?.teamName),
    link: `https://www.cricbuzz.com/live-cricket-scorecard/${info.matchId}/match`,
    source: 'Cricbuzz CSK'
  };
}

async function fetchCskMatches(tab) {
  const url = `https://www.cricbuzz.com/cricket-team/chennai-super-kings/${CSK_TEAM_ID}/${tab}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(9000)
  });
  if (!res.ok) throw new Error(`CSK ${tab} HTTP ${res.status}`);
  const html = await res.text();
  const rsc = extractRscText(html);
  const tmd = extractJsonValue(rsc, 'teamMatchesData');
  if (!Array.isArray(tmd)) return [];

  const matches = [];
  for (const block of tmd) {
    const map = block.matchDetailsMap;
    if (!map || !Array.isArray(map.match)) continue;
    for (const m of map.match) {
      const parsed = parseMatchEntry(m, map.key);
      if (parsed) matches.push(parsed);
    }
  }
  return matches;
}

// Verified IPL 2027 CSK Squad (Post Dec 16, 2026 Mini-Auction)
// Excludes released/retired/traded-out players (MS Dhoni -> Mentor, Matthew Short, Matt Henry,
// Zakary Foulkes, Khaleel Ahmed, Nathan Ellis, Liam Livingstone)
const CSK_2027_SQUAD = [
  // Batters
  { id: '11813', name: 'Ruturaj Gaikwad', role: 'BAT', tag: 'Captain', profileUrl: 'https://www.cricbuzz.com/profiles/11813/ruturaj-gaikwad' },
  { id: '20538', name: 'Dewald Brevis', role: 'BAT', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/20538/dewald-brevis' },
  { id: '1431163', name: 'Ayush Mhatre', role: 'BAT', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/1431163/ayush-mhatre' },
  { id: '9204', name: 'Nitish Rana', role: 'BAT', tag: 'Auction 2027', profileUrl: 'https://www.cricbuzz.com/profiles/9204/nitish-rana' },
  { id: '9429', name: 'Sarfaraz Khan', role: 'BAT', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/9429/sarfaraz-khan' },
  { id: '49557', name: 'Kartik Sharma', role: 'BAT', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/49557/kartik-sharma' },
  { id: '1467180', name: 'Daksh Kamra', role: 'BAT', tag: 'Auction 2027', profileUrl: 'https://www.cricbuzz.com/profiles/1467180/daksh-kamra' },
  // Wicket Keepers
  { id: '8271', name: 'Sanju Samson', role: 'WK', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/8271/sanju-samson' },
  { id: '13476', name: 'Urvil Patel', role: 'WK', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/13476/urvil-patel' },
  // All-Rounders
  { id: '11195', name: 'Shivam Dube', role: 'AR', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/11195/shivam-dube' },
  { id: 'csk-samant-jakhar', name: 'Samant Jakhar', role: 'AR', tag: 'Auction 2027', profileUrl: '' },
  { id: '11170', name: 'Nathan Smith', role: 'AR', tag: 'Auction 2027', profileUrl: 'https://www.cricbuzz.com/profiles/11170/nathan-smith' },
  { id: '13348', name: 'Jack Edwards', role: 'AR', tag: 'Traded (SRH)', profileUrl: 'https://www.cricbuzz.com/profiles/13348/jack-edwards' },
  { id: '8512', name: 'Jamie Overton', role: 'AR', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/8512/jamie-overton' },
  { id: '51417', name: 'Prashant Veer', role: 'AR', tag: 'Auction 2027', profileUrl: 'https://www.cricbuzz.com/profiles/51417/prashant-veer' },
  { id: '32835', name: 'Ramakrishna Ghosh', role: 'AR', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/32835/ramakrishna-ghosh' },
  { id: '9746', name: 'Shreyas Gopal', role: 'AR', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/9746/shreyas-gopal' },
  // Bowlers
  { id: '9781', name: 'Avesh Khan', role: 'BOWL', tag: 'Auction 2027', profileUrl: 'https://www.cricbuzz.com/profiles/9781/avesh-khan' },
  { id: '11307', name: 'Tushar Deshpande', role: 'BOWL', tag: 'Auction 2027', profileUrl: 'https://www.cricbuzz.com/profiles/11307/tushar-deshpande' },
  { id: '15452', name: 'Noor Ahmad', role: 'BOWL', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/15452/noor-ahmad' },
  { id: '12087', name: 'Rahul Chahar', role: 'BOWL', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/12087/rahul-chahar' },
  { id: '14598', name: 'Anshul Kamboj', role: 'BOWL', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/14598/anshul-kamboj' },
  { id: '13184', name: 'Mukesh Choudhary', role: 'BOWL', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/13184/mukesh-choudhary' },
  { id: '19807', name: 'Gurjapneet Singh', role: 'BOWL', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/19807/gurjapneet-singh' },
  { id: '8435', name: 'Akeal Hosein', role: 'BOWL', tag: 'Retained', profileUrl: 'https://www.cricbuzz.com/profiles/8435/akeal-hosein' }
];

async function fetchCskSquad() {
  return CSK_2027_SQUAD;
}

function pickStatRow(tableObj, rowLabel, colIndex) {
  if (!tableObj || !Array.isArray(tableObj.values) || colIndex === -1) return '';
  const row = tableObj.values.find(
    (r) => String(r?.values?.[0] || '').toLowerCase() === rowLabel.toLowerCase()
  );
  return row?.values?.[colIndex] ?? '';
}

async function fetchPlayerProfile(player) {
  if (!player.profileUrl) {
    return {
      photoUrl: '',
      latestNews: null,
      activeLeagues: [],
      recentBatting: [],
      recentBowling: [],
      iplStats: null
    };
  }
  const now = Date.now();
  const cached = playerCache.get(player.id);
  if (cached && now - cached.ts < PLAYER_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const res = await fetch(player.profileUrl, {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const rsc = extractRscText(html);

    const recentBatObj = extractJsonValue(rsc, 'recentBatting');
    const recentBowlObj = extractJsonValue(rsc, 'recentBowling');
    const batStats = extractJsonValue(rsc, 'battingStats');
    const bowlStats = extractJsonValue(rsc, 'bowlingStats');
    const faceMatch = rsc.match(/"faceImageId":(\d+)/);
    const faceImageId = faceMatch ? faceMatch[1] : null;
    const photoUrl = faceImageId
      ? `https://static.cricbuzz.com/a/img/v1/152x152/i1/c${faceImageId}/player.jpg`
      : '';

    // Extract latest player news across ALL tournaments (BBL, ILT20, SA20, Domestic, Intl)
    let latestNews = null;
    const storyListObj = extractJsonValue(rsc, 'storyList');
    if (Array.isArray(storyListObj)) {
      const firstStory = storyListObj.find((s) => s?.story?.hline)?.story;
      if (firstStory) {
        latestNews = {
          id: firstStory.id || '',
          headline: firstStory.hline || '',
          intro: firstStory.intro || '',
          date: firstStory.pubTime
            ? new Date(Number(firstStory.pubTime)).toLocaleDateString('en-IN', {
                timeZone: 'Asia/Kolkata',
                day: 'numeric',
                month: 'short',
                year: '2-digit'
              })
            : '',
          url: firstStory.id
            ? `https://www.cricbuzz.com/cricket-news/${firstStory.id}/news`
            : ''
        };
      }
    }

    // Extract active T20 league / team badges from teams list
    const teamsMatch = rsc.match(/"teams":"([^"]+)"/);
    const domesticExclude = /indians|titans|hyderabad|royals|super kings|capitals|knight riders|super giants/i;
    const allTeams = teamsMatch
      ? teamsMatch[1].split(',').map((t) => t.trim()).filter(Boolean)
      : [];
    const leagueMap = [
      { key: /adelaide strikers|sydney sixers|melbourne renegades|hobart hurricanes|perth scorchers|brisbane heat|melbourne stars|sydney thunder/i, label: 'BBL' },
      { key: /gulf giants|desert vipers|abu dhabi knight|dubai capitals|mi emirates|sharjah warriors/i, label: 'ILT20' },
      { key: /mi cape town|durban super giants|joburg super kings|paarl royals|pretoria capitals|sunrisers eastern cape/i, label: 'SA20' },
      { key: /^(maharashtra|haryana|mumbai|karnataka|gujarat|delhi|madhya pradesh|rajasthan|tamil nadu|hyderabad|punjab|bengal|baroda|saurashtra|goa|kerala|odisha)$/i, label: 'Domestic' }
    ];
    const activeLeagues = [];
    for (const entry of leagueMap) {
      const teamHit = allTeams.find((t) => entry.key.test(t) && (entry.label !== 'Domestic' || !domesticExclude.test(t)));
      if (teamHit && !activeLeagues.some((l) => l.league === entry.label)) {
        activeLeagues.push({ league: entry.label, team: teamHit });
      }
    }

    const recentBatting = (recentBatObj?.rows || [])
      .slice(0, 5)
      .map((r) => {
        const vals = r.values || [];
        return {
          matchId: vals[0] || '',
          score: vals[1] || '',
          opponent: vals[2] || '',
          format: vals[3] || '',
          date: vals[4] || '',
          link: vals[0] ? `https://www.cricbuzz.com/live-cricket-scorecard/${vals[0]}/match` : ''
        };
      })
      .filter((x) => x.score);

    const recentBowling = (recentBowlObj?.rows || [])
      .slice(0, 5)
      .map((r) => {
        const vals = r.values || [];
        return {
          matchId: vals[0] || '',
          figure: vals[1] || '',
          opponent: vals[2] || '',
          format: vals[3] || '',
          date: vals[4] || '',
          link: vals[0] ? `https://www.cricbuzz.com/live-cricket-scorecard/${vals[0]}/match` : ''
        };
      })
      .filter((x) => x.figure);

    const iplCol = Array.isArray(batStats?.headers)
      ? batStats.headers.findIndex((h) => String(h).toUpperCase() === 'IPL')
      : -1;
    const iplBowlCol = Array.isArray(bowlStats?.headers)
      ? bowlStats.headers.findIndex((h) => String(h).toUpperCase() === 'IPL')
      : -1;

    const data = {
      photoUrl,
      latestNews,
      activeLeagues,
      recentBatting,
      recentBowling,
      iplStats: {
        matches: pickStatRow(batStats, 'Matches', iplCol) || '0',
        runs: pickStatRow(batStats, 'Runs', iplCol) || '0',
        avg: pickStatRow(batStats, 'Average', iplCol) || '-',
        sr: pickStatRow(batStats, 'SR', iplCol) || pickStatRow(batStats, 'Strike Rate', iplCol) || '-',
        highest: pickStatRow(batStats, 'Highest', iplCol) || '-',
        wickets: pickStatRow(bowlStats, 'Wickets', iplBowlCol) || '0',
        eco: pickStatRow(bowlStats, 'Eco', iplBowlCol) || '-'
      }
    };

    playerCache.set(player.id, { ts: now, data });
    return data;
  } catch (_) {
    return {
      photoUrl: '',
      latestNews: null,
      activeLeagues: [],
      recentBatting: [],
      recentBowling: [],
      iplStats: null
    };
  }
}

async function mapInBatches(items, batchSize, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const results = await Promise.all(slice.map(fn));
    out.push(...results);
  }
  return out;
}

// Indian domestic + global T20 league teams for CSK 2027 players (SMAT / VHT / Ranji / ILT20 / BBL)
const DOMESTIC_STATE_TEAM_IDS = [
  // Indian Domestic State Teams
  254, // Maharashtra (Ruturaj, Mukesh Choudhary, Ramakrishna Ghosh)
  81,  // Delhi (Nitish Rana)
  95,  // Mumbai (Shivam Dube, Sarfaraz Khan, Ayush Mhatre, Tushar Deshpande)
  163, // Gujarat (Urvil Patel)
  128, // Karnataka (Shreyas Gopal)
  200, // Haryana (Anshul Kamboj, Samant Jakhar)
  167, // Madhya Pradesh (Avesh Khan)
  171, // Rajasthan (Rahul Chahar, Kartik Sharma)
  92,  // Tamil Nadu (Gurjapneet Singh)
  93,  // Uttar Pradesh (Prashant Veer)
  // ILT20 2026 (UAE / Abu Dhabi)
  1319, // Gulf Giants (Akeal Hosein, Jamie Overton)
  1326, // Desert Vipers (Nathan Smith, Noor Ahmad)
  1300, // Abu Dhabi Knight Riders
  // Big Bash League 2026-27 (Australia)
  198, // Sydney Sixers (Jack Edwards)
  199  // Adelaide Strikers (Jamie Overton)
];
let domesticFormCache = { ts: 0, bat: new Map(), bowl: new Map() };
const DOMESTIC_CACHE_TTL_MS = 20 * 60 * 1000;

function shortSeriesFormat(seriesName = '', matchFormat = '') {
  const s = String(seriesName).toLowerCase();
  if (s.includes('mushtaq')) return 'SMAT';
  if (s.includes('vijay hazare')) return 'VHT';
  if (s.includes('ranji')) return 'RANJI';
  if (s.includes('duleep')) return 'DUL';
  if (s.includes('international league t20') || s.includes('ilt20')) return 'ILT20';
  if (s.includes('big bash')) return 'BBL';
  if (s.includes('sa20')) return 'SA20';
  if (s.includes('abu dhabi')) return 'T10';
  if (s.includes('super smash')) return 'SS';
  if (s.includes('csa')) return 'CSA';
  if (s.includes('caribbean') || s.includes('cpl')) return 'CPL';
  if (s.includes('pakistan super') || s.includes('psl')) return 'PSL';
  if (s.includes('major league') || s.includes('mlc')) return 'MLC';
  if (s.includes('hundred')) return '100';
  if (s.includes('ipl') || s.includes('indian premier')) return 'IPL';
  return String(matchFormat || 'DOM').toUpperCase();
}

async function discoverRecentSeriesMatchInfos() {
  const urls = [
    'https://www.cricbuzz.com/cricket-schedule/series/domestic',
    'https://www.cricbuzz.com/cricket-schedule/series/league',
    'https://www.cricbuzz.com/cricket-schedule/series/international'
  ];
  const seriesLinks = new Set();
  await Promise.allSettled(
    urls.map(async (u) => {
      const r = await fetch(u, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(6000)
      });
      if (!r.ok) return;
      const html = await r.text();
      const rsc = extractRscText(html);
      for (const m of rsc.matchAll(/\/cricket-series\/(\d+)\/([a-z0-9-]+)/gi)) {
        seriesLinks.add(`${m[1]}/${m[2]}`);
      }
    })
  );

  const infos = [];
  const chosen = Array.from(seriesLinks).slice(0, 10);
  await Promise.allSettled(
    chosen.map(async (slug) => {
      const r = await fetch(`https://www.cricbuzz.com/cricket-series/${slug}/matches`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(7000)
      });
      if (!r.ok) return;
      const html = await r.text();
      const rsc = extractRscText(html);
      const md = extractJsonValue(rsc, 'matchDetails') || [];
      const completed = [];
      for (const blk of md) {
        for (const m of blk.matchDetailsMap?.match || []) {
          const info = m?.matchInfo;
          if (!info?.matchId) continue;
          const st = String(info.state || '').toLowerCase();
          if (st.includes('complete') || st.includes('progress')) {
            completed.push(info);
          }
        }
      }
      // Grab the latest 4 matches per active series
      infos.push(...completed.slice(-4));
    })
  );
  return infos;
}

function formatShortDate(ms) {
  if (!ms) return '';
  return new Date(Number(ms)).toLocaleDateString('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: '2-digit'
  });
}

function parseFormDate(dateStr = '') {
  if (!dateStr) return 0;
  const parsed = Date.parse(dateStr.replace(/(\d{2})$/, '20$1'));
  return Number.isNaN(parsed) ? 0 : parsed;
}

async function fetchDomesticFormForSquad(squadNameSet) {
  const now = Date.now();
  if (domesticFormCache.ts && now - domesticFormCache.ts < DOMESTIC_CACHE_TTL_MS) {
    return domesticFormCache;
  }

  const batMap = new Map();
  const bowlMap = new Map();
  const matchMap = new Map();

  // 1. Auto-discover ALL active series (Domestic, League, International) + tracked team results
  const [stateResults, discoveredInfos] = await Promise.all([
    Promise.allSettled(
      DOMESTIC_STATE_TEAM_IDS.map(async (tid) => {
        const r = await fetch(`https://www.cricbuzz.com/cricket-team/x/${tid}/results`, {
          headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml' },
          signal: AbortSignal.timeout(7000)
        });
        if (!r.ok) return [];
        const html = await r.text();
        const rsc = extractRscText(html);
        const tmd = extractJsonValue(rsc, 'teamMatchesData') || [];
        const list = [];
        for (const blk of tmd) {
          const ms = blk.matchDetailsMap?.match || [];
          for (const m of ms) {
            const info = m?.matchInfo;
            if (!info?.matchId) continue;
            list.push(info);
          }
        }
        return list.slice(0, 6);
      })
    ),
    discoverRecentSeriesMatchInfos().catch(() => [])
  ]);

  for (const res of stateResults) {
    if (res.status !== 'fulfilled') continue;
    for (const info of res.value) {
      const id = String(info.matchId);
      if (!matchMap.has(id)) matchMap.set(id, info);
    }
  }
  for (const info of discoveredInfos || []) {
    const id = String(info.matchId);
    if (!matchMap.has(id)) matchMap.set(id, info);
  }

  // 2. Fetch scorecards in batches to extract CSK players' real figures across ALL tournaments
  const allInfos = Array.from(matchMap.values()).slice(0, 100);
  await mapInBatches(allInfos, 8, async (info) => {
    try {
      const sc = await getMatchScorecard(info.matchId);
      const fmt = shortSeriesFormat(info.seriesName, info.matchFormat);
      const ts = Number(info.startDate) || 0;
      const dateStr = formatShortDate(ts);
      const t1Short = info.team1?.teamSName || makeShortName(info.team1?.teamName);
      const t2Short = info.team2?.teamSName || makeShortName(info.team2?.teamName);

      for (const inn of sc.innings || []) {
        const batIsT1 = String(inn.battingTeam || '').toLowerCase() === String(info.team1?.teamName || '').toLowerCase();
        const oppForBat = batIsT1 ? t2Short : t1Short;
        const oppForBowl = batIsT1 ? t1Short : t2Short;

        for (const b of inn.batters || []) {
          const key = String(b.name || '').toLowerCase();
          if (!squadNameSet.has(key)) continue;
          if (!batMap.has(key)) batMap.set(key, []);
          batMap.get(key).push({
            matchId: String(info.matchId),
            score: `${b.runs}${b.isNotOut ? '*' : ''}(${b.balls})`,
            opponent: oppForBat,
            format: fmt,
            date: dateStr,
            ts,
            link: `https://www.cricbuzz.com/live-cricket-scorecard/${info.matchId}/match`
          });
        }

        for (const bw of inn.bowlers || []) {
          const key = String(bw.name || '').toLowerCase();
          if (!squadNameSet.has(key)) continue;
          if (!bowlMap.has(key)) bowlMap.set(key, []);
          bowlMap.get(key).push({
            matchId: String(info.matchId),
            figure: `${bw.wickets}-${bw.runs}`,
            opponent: oppForBowl,
            format: fmt,
            date: dateStr,
            ts,
            link: `https://www.cricbuzz.com/live-cricket-scorecard/${info.matchId}/match`
          });
        }
      }
    } catch (_) {
      // skip individual scorecard errors
    }
  });

  domesticFormCache = { ts: now, bat: batMap, bowl: bowlMap };
  return domesticFormCache;
}

function mergeFormLists(primary = [], domestic = []) {
  const byId = new Map();
  for (const item of [...domestic, ...primary]) {
    const key = item.matchId || `${item.opponent}-${item.date}-${item.score || item.figure}`;
    if (!byId.has(key)) {
      byId.set(key, {
        ...item,
        _ts: item.ts || parseFormDate(item.date)
      });
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b._ts || 0) - (a._ts || 0))
    .slice(0, 6)
    .map(({ _ts, ...rest }) => rest);
}

function applyDomesticFormToCskPayload(payload, dom) {
  if (!payload || !dom) return payload;
  const players = (payload.players || []).map((pl) => {
    const key = pl.name.toLowerCase();
    return {
      ...pl,
      recentBatting: mergeFormLists(pl.recentBatting, dom.bat.get(key) || []),
      recentBowling: mergeFormLists(pl.recentBowling, dom.bowl.get(key) || [])
    };
  });
  players.sort((a, b) => {
    if (a.isPlayingNow !== b.isPlayingNow) return Number(b.isPlayingNow) - Number(a.isPlayingNow);
    const aHas = (a.recentBatting?.length || 0) + (a.recentBowling?.length || 0);
    const bHas = (b.recentBatting?.length || 0) + (b.recentBowling?.length || 0);
    return Number(bHas > 0) - Number(aHas > 0);
  });
  return {
    ...payload,
    players,
    enrichmentStatus: 'ready',
    updatedAt: new Date().toISOString()
  };
}

function triggerBackgroundDomesticEnrichment(squadNameSet) {
  if (domesticInFlight) return domesticInFlight;
  domesticInFlight = fetchDomesticFormForSquad(squadNameSet)
    .then((dom) => {
      if (cskCache.payload) {
        cskCache = {
          ts: Date.now(),
          payload: applyDomesticFormToCskPayload(cskCache.payload, dom)
        };
      }
      return dom;
    })
    .catch(() => null)
    .finally(() => {
      domesticInFlight = null;
    });
  return domesticInFlight;
}

async function refreshCskFocus() {
  const now = Date.now();
  const [liveRes, recentRes, upcomingRes, squadRes] = await Promise.allSettled([
    getLiveScores({ force: false }),
    fetchCskMatches('results'),
    fetchCskMatches('schedule'),
    fetchCskSquad()
  ]);

  const allLiveMatches = liveRes.status === 'fulfilled' ? liveRes.value.matches || [] : [];
  const liveCskMatches = allLiveMatches.filter(isCskMatch);
  const recentMatches = recentRes.status === 'fulfilled' ? recentRes.value : [];
  const upcomingMatches = upcomingRes.status === 'fulfilled' ? upcomingRes.value : [];
  const squad = squadRes.status === 'fulfilled' ? squadRes.value : [];

  const currentMatch = liveCskMatches[0] || recentMatches[0] || null;
  const form = recentMatches.slice(0, 6);

  // Build map of CSK players currently playing in ANY live match right now (cap at 15 to keep first load fast)
  const squadNameSet = new Set(squad.map((p) => p.name.toLowerCase()));
  const livePlayerMap = new Map();

  const liveWithSc = allLiveMatches.filter((m) => m.isLive && m.hasScorecard).slice(0, 15);
  const liveCards = await Promise.allSettled(
    liveWithSc.map(async (m) => ({ match: m, sc: await getMatchScorecard(m.id) }))
  );

  for (const res of liveCards) {
    if (res.status !== 'fulfilled') continue;
    const { match, sc } = res.value;
    for (const inn of sc.innings || []) {
      for (const b of inn.batters || []) {
        const key = String(b.name || '').toLowerCase();
        if (!squadNameSet.has(key)) continue;
        const prev = livePlayerMap.get(key) || { match, bat: '', bowl: '', isNotOut: false };
        livePlayerMap.set(key, {
          ...prev,
          bat: `${b.runs} (${b.balls})${b.isNotOut ? '*' : ''}`,
          isNotOut: b.isNotOut
        });
      }
      for (const bw of inn.bowlers || []) {
        const key = String(bw.name || '').toLowerCase();
        if (!squadNameSet.has(key)) continue;
        const prev = livePlayerMap.get(key) || { match, bat: '', bowl: '', isNotOut: false, yetToBat: false };
        livePlayerMap.set(key, {
          ...prev,
          bowl: `${bw.wickets}/${bw.runs} (${bw.overs})`,
          yetToBat: false
        });
      }
      for (const ytbName of inn.yetToBat || []) {
        const key = String(ytbName || '').toLowerCase();
        if (!squadNameSet.has(key)) continue;
        if (!livePlayerMap.has(key)) {
          livePlayerMap.set(key, { match, bat: '', bowl: '', isNotOut: false, yetToBat: true });
        }
      }
    }
  }

  // Never block first CSK load on 100+ domestic scorecard scrapes; use cache if warm, else enrich in background
  const hasWarmDomestic = domesticFormCache.ts && Date.now() - domesticFormCache.ts < DOMESTIC_CACHE_TTL_MS;
  const domesticForm = hasWarmDomestic ? domesticFormCache : { bat: new Map(), bowl: new Map() };

  const enrichedPlayers = await mapInBatches(squad, 8, async (pl) => {
    const profile = await fetchPlayerProfile(pl);
    const key = pl.name.toLowerCase();
    const liveEntry = livePlayerMap.get(key) || null;
    const mergedBatting = mergeFormLists(profile.recentBatting, domesticForm.bat.get(key) || []);
    const mergedBowling = mergeFormLists(profile.recentBowling, domesticForm.bowl.get(key) || []);
    return {
      ...pl,
      ...profile,
      recentBatting: mergedBatting,
      recentBowling: mergedBowling,
      isPlayingNow: Boolean(liveEntry),
      liveMatch: liveEntry
        ? {
            id: liveEntry.match.id,
            seriesName: liveEntry.match.seriesName,
            matchFormat: liveEntry.match.matchFormat,
            teamA: liveEntry.match.teamA,
            teamB: liveEntry.match.teamB,
            status: liveEntry.match.status,
            venue: liveEntry.match.venue,
            hasScorecard: true,
            link: liveEntry.match.link,
            bat: liveEntry.bat,
            bowl: liveEntry.bowl,
            yetToBat: Boolean(liveEntry.yetToBat)
          }
        : null
    };
  });

  // Sort: players currently playing live FIRST, then players with recent activity
  enrichedPlayers.sort((a, b) => {
    if (a.isPlayingNow !== b.isPlayingNow) return Number(b.isPlayingNow) - Number(a.isPlayingNow);
    const aHas = (a.recentBatting?.length || 0) + (a.recentBowling?.length || 0);
    const bHas = (b.recentBatting?.length || 0) + (b.recentBowling?.length || 0);
    return Number(bHas > 0) - Number(aHas > 0);
  });

  const payload = {
    team: {
      id: CSK_TEAM_ID,
      name: 'Chennai Super Kings',
      shortName: 'CSK',
      tagline: 'Whistle Podu • Yellow Army'
    },
    updatedAt: new Date().toISOString(),
    enrichmentStatus: hasWarmDomestic ? 'ready' : 'warming',
    isCurrentlyLive: liveCskMatches.length > 0,
    playingNowCount: enrichedPlayers.filter((p) => p.isPlayingNow).length,
    currentMatch,
    form,
    players: enrichedPlayers,
    upcoming: upcomingMatches.slice(0, 8)
  };

  cskCache = { ts: now, payload };

  if (!hasWarmDomestic) {
    triggerBackgroundDomesticEnrichment(squadNameSet);
  }

  return { ...payload, cached: false };
}

async function getCskFocus({ force = false } = {}) {
  const now = Date.now();
  const isFresh = cskCache.payload && now - cskCache.ts < CSK_CACHE_TTL_MS;
  if (!force && isFresh) {
    return { ...cskCache.payload, cached: true };
  }

  // Stale-while-revalidate: serve cached CSK data immediately while refreshing in background
  if (!force && cskCache.payload) {
    if (!cskInFlight) {
      cskInFlight = refreshCskFocus()
        .catch(() => {})
        .finally(() => {
          cskInFlight = null;
        });
    }
    return { ...cskCache.payload, cached: true, stale: true };
  }

  if (cskInFlight) {
    return cskInFlight;
  }

  cskInFlight = refreshCskFocus().finally(() => {
    cskInFlight = null;
  });
  return cskInFlight;
}

module.exports = { getLiveScores, getMatchScorecard, getCskFocus };
