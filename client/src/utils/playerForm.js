function parseBattingScore(scoreStr = '') {
  const s = String(scoreStr || '').trim();
  if (!s || /^dnb$/i.test(s) || /^did not bat/i.test(s)) return null;

  // Handle Test scores like "47 & 38" or "38 & DNB"
  const parts = s.split('&').map((p) => p.trim()).filter((p) => p && !/^dnb$/i.test(p));
  if (parts.length === 0) return null;

  let totalRuns = 0;
  let totalBalls = 0;
  let hasNotOut = false;
  let count = 0;

  for (const part of parts) {
    const m = part.match(/(\d+)\s*(\*)?(?:\s*\((\d+)\))?/);
    if (!m) continue;
    totalRuns += Number(m[1]) || 0;
    if (m[2]) hasNotOut = true;
    if (m[3]) totalBalls += Number(m[3]) || 0;
    count += 1;
  }

  if (count === 0) return null;
  const sr = totalBalls > 0 ? (totalRuns / totalBalls) * 100 : null;
  return { runs: totalRuns, balls: totalBalls, sr, notOut: hasNotOut, innings: count };
}

function parseBowlingFigure(figStr = '') {
  const s = String(figStr || '').trim();
  if (!s || /^dnb$/i.test(s)) return null;

  const parts = s.split('&').map((p) => p.trim()).filter((p) => p && !/^dnb$/i.test(p));
  if (parts.length === 0) return null;

  let wickets = 0;
  let runs = 0;
  let count = 0;

  for (const part of parts) {
    const m = part.match(/(\d+)\s*[-/]\s*(\d+)/);
    if (!m) continue;
    wickets += Number(m[1]) || 0;
    runs += Number(m[2]) || 0;
    count += 1;
  }

  if (count === 0) return null;
  return { wickets, runs, spells: count };
}

export function analyzePlayerForm(player) {
  const role = player?.role || 'BAT';
  const batItems = (player?.recentBatting || [])
    .map((item) => ({ ...item, parsed: parseBattingScore(item.score) }))
    .filter((item) => item.parsed);
  const bowlItems = (player?.recentBowling || [])
    .map((item) => ({ ...item, parsed: parseBowlingFigure(item.figure) }))
    .filter((item) => item.parsed);

  // Recency weights (newest match matters most)
  const weights = [1.0, 0.85, 0.7, 0.55, 0.45, 0.35];

  let batScore = null;
  let batSummary = null;
  if (batItems.length > 0) {
    let wSum = 0;
    let totalW = 0;
    let totalRuns = 0;
    let fifties = 0;
    let ducks = 0;
    let bestBat = batItems[0];

    batItems.forEach((it, idx) => {
      const w = weights[idx] ?? 0.3;
      const { runs, sr, notOut, innings } = it.parsed;
      const avgRun = runs / innings;
      totalRuns += runs;
      if (avgRun >= 50) fifties += 1;
      if (avgRun === 0 && !notOut) ducks += 1;
      if (runs > bestBat.parsed.runs) bestBat = it;

      // Score single knock on 0-100 scale
      let knock = 32;
      if (avgRun >= 100) knock = 99;
      else if (avgRun >= 75) knock = 92;
      else if (avgRun >= 50) knock = 84;
      else if (avgRun >= 35) knock = 74;
      else if (avgRun >= 25) knock = 64;
      else if (avgRun >= 15) knock = 52;
      else if (avgRun >= 8) knock = 40;
      else if (avgRun > 0) knock = 28;
      else knock = notOut ? 38 : 14;

      if (sr !== null && sr >= 160 && avgRun >= 15) knock = Math.min(100, knock + 9);
      else if (sr !== null && sr >= 135 && avgRun >= 15) knock = Math.min(100, knock + 4);
      else if (sr !== null && sr < 85 && avgRun < 25 && it.format !== 'TEST') knock = Math.max(10, knock - 6);
      if (notOut && avgRun >= 15) knock = Math.min(100, knock + 5);

      wSum += knock * w;
      totalW += w;
    });

    batScore = Math.round(wSum / totalW);
    batSummary = {
      innings: batItems.length,
      totalRuns,
      avg: (totalRuns / batItems.length).toFixed(1),
      fifties,
      ducks,
      best: `${bestBat.score} vs ${bestBat.opponent} (${bestBat.format})`
    };
  }

  let bowlScore = null;
  let bowlSummary = null;
  if (bowlItems.length > 0) {
    let wSum = 0;
    let totalW = 0;
    let totalWkts = 0;
    let bestBowl = bowlItems[0];

    bowlItems.forEach((it, idx) => {
      const w = weights[idx] ?? 0.3;
      const { wickets, runs } = it.parsed;
      totalWkts += wickets;
      if (
        wickets > bestBowl.parsed.wickets ||
        (wickets === bestBowl.parsed.wickets && runs < bestBowl.parsed.runs)
      ) {
        bestBowl = it;
      }

      let spell = 38;
      if (wickets >= 5) spell = 98;
      else if (wickets >= 4) spell = 92;
      else if (wickets >= 3) spell = 84;
      else if (wickets >= 2) spell = 72;
      else if (wickets === 1) spell = 58;
      else spell = 34;

      if (runs <= 20 && it.format !== 'TEST' && it.format !== 'VHT') spell = Math.min(100, spell + 8);
      else if (runs >= 50 && wickets === 0 && it.format !== 'TEST') spell = Math.max(12, spell - 14);
      else if (runs >= 40 && wickets <= 1 && (it.format === 'T20' || it.format === 'BBL' || it.format === 'ILT20' || it.format === 'SMAT')) {
        spell = Math.max(18, spell - 6);
      }

      wSum += spell * w;
      totalW += w;
    });

    bowlScore = Math.round(wSum / totalW);
    bowlSummary = {
      spells: bowlItems.length,
      totalWkts,
      best: `${bestBowl.figure} vs ${bestBowl.opponent} (${bestBowl.format})`
    };
  }

  // Blend by player role
  let overall = 50;
  if (batScore !== null && bowlScore !== null) {
    if (role === 'BOWL') overall = Math.round(bowlScore * 0.8 + batScore * 0.2);
    else if (role === 'AR') overall = Math.round(batScore * 0.52 + bowlScore * 0.48);
    else overall = Math.round(batScore * 0.82 + bowlScore * 0.18);
  } else if (batScore !== null) {
    overall = batScore;
  } else if (bowlScore !== null) {
    overall = bowlScore;
  } else {
    return {
      score: null,
      tier: 'No Data',
      tone: 'muted',
      insight: 'Not enough recent match scores available yet to generate a reliable form rating.',
      batSummary: null,
      bowlSummary: null,
      chips: []
    };
  }

  // Small live momentum boost if currently batting/bowling well today
  let liveNote = '';
  if (player?.isPlayingNow && player?.liveMatch) {
    const lm = player.liveMatch;
    const batLive = parseBattingScore(lm.bat);
    const bowlLive = parseBowlingFigure(lm.bowl);
    if (batLive && batLive.runs >= 30) {
      overall = Math.min(99, overall + 6);
      liveNote = ` Currently in touch live (${lm.bat}).`;
    } else if (bowlLive && bowlLive.wickets >= 2) {
      overall = Math.min(99, overall + 6);
      liveNote = ` Striking live today (${lm.bowl}).`;
    }
  }

  let tier = 'Steady';
  let tone = 'steady';
  if (overall >= 80) {
    tier = 'On Fire';
    tone = 'fire';
  } else if (overall >= 65) {
    tier = 'Hot Form';
    tone = 'hot';
  } else if (overall >= 48) {
    tier = 'Steady';
    tone = 'steady';
  } else if (overall >= 35) {
    tier = 'Mixed';
    tone = 'mixed';
  } else {
    tier = 'Cold Patch';
    tone = 'cold';
  }

  // Compose natural scouting insight
  const parts = [];
  if (batSummary && (role !== 'BOWL' || !bowlSummary)) {
    parts.push(
      `Scored ${batSummary.totalRuns} runs across ${batSummary.innings} recent ${batSummary.innings === 1 ? 'inning' : 'innings'} (avg ${batSummary.avg}), highlighted by ${batSummary.best}.`
    );
  }
  if (bowlSummary && (role === 'BOWL' || role === 'AR' || !batSummary)) {
    parts.push(
      `Claimed ${bowlSummary.totalWkts} wicket${bowlSummary.totalWkts === 1 ? '' : 's'} in ${bowlSummary.spells} recent ${bowlSummary.spells === 1 ? 'spell' : 'spells'}, best ${bowlSummary.best}.`
    );
  }
  if (batSummary?.ducks >= 2 && overall < 55) {
    parts.push('Recent low starts have pulled down momentum.');
  } else if (overall >= 72) {
    parts.push('Strong match impact and high confidence heading into upcoming games.');
  }

  const chips = [];
  if (batSummary) {
    chips.push({ label: 'Recent Runs', value: `${batSummary.totalRuns} (${batSummary.innings} inn)` });
    chips.push({ label: 'Avg', value: batSummary.avg });
  }
  if (bowlSummary) {
    chips.push({ label: 'Wickets', value: `${bowlSummary.totalWkts} (${bowlSummary.spells} m)` });
  }
  if (player?.isPlayingNow) {
    chips.push({ label: 'Status', value: 'Playing Live' });
  }

  return {
    score: Math.max(8, Math.min(99, overall)),
    tier,
    tone,
    insight: `${parts.join(' ')}${liveNote}`.trim(),
    batSummary,
    bowlSummary,
    batScore,
    bowlScore,
    chips
  };
}
