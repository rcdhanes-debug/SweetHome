export function formatOvers(legalBalls = 0) {
  const safe = Math.max(0, Number(legalBalls) || 0);
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function calcRunRate(runs = 0, legalBalls = 0) {
  if (!legalBalls || legalBalls <= 0) return '0.00';
  return ((runs / legalBalls) * 6).toFixed(2);
}

export function calcStrikeRate(runs = 0, balls = 0) {
  if (!balls || balls <= 0) return '0.0';
  return ((runs / balls) * 100).toFixed(1);
}

export function buildBallLabel({ runs = 0, extraType = 'none', extraRuns = 0, isWicket = false }) {
  if (isWicket) {
    if (extraType === 'wide') return 'W+WD';
    if (extraType === 'noball') return 'W+NB';
    if (runs > 0) return `W+${runs}`;
    return 'W';
  }
  if (extraType === 'wide') return extraRuns > 0 ? `${1 + extraRuns}WD` : 'WD';
  if (extraType === 'noball') return extraRuns > 0 ? `${1 + extraRuns}NB` : 'NB';
  if (extraType === 'bye') return `${runs}B`;
  if (extraType === 'legbye') return `${runs}LB`;
  return String(runs);
}

export function computeInningsStats(innings) {
  const balls = Array.isArray(innings?.balls) ? innings.balls : [];
  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;
  const extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  const batMap = new Map();
  const batOrder = [];
  const bowlMap = new Map();
  const bowlOrder = [];

  const ensureBatter = (name) => {
    const clean = (name || '').trim();
    if (!clean) return null;
    if (!batMap.has(clean)) {
      batMap.set(clean, {
        name: clean,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: 'not out'
      });
      batOrder.push(clean);
    }
    return batMap.get(clean);
  };

  const ensureBowler = (name) => {
    const clean = (name || '').trim();
    if (!clean) return null;
    if (!bowlMap.has(clean)) {
      bowlMap.set(clean, {
        name: clean,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0
      });
      bowlOrder.push(clean);
    }
    return bowlMap.get(clean);
  };

  // Group into overs
  const oversMap = new Map();

  for (const b of balls) {
    const overIdx = b.over ?? Math.floor(legalBalls / 6);
    if (!oversMap.has(overIdx)) oversMap.set(overIdx, { over: overIdx + 1, runs: 0, wickets: 0, balls: [] });
    const overObj = oversMap.get(overIdx);

    const extraType = b.extraType || 'none';
    const runs = Number(b.runs) || 0;
    const extraRuns = Number(b.extraRuns) || 0;
    const isLegal = b.isLegal !== undefined ? b.isLegal : extraType !== 'wide' && extraType !== 'noball';

    const batter = ensureBatter(b.striker);
    ensureBatter(b.nonStriker);
    const bowler = ensureBowler(b.bowler);

    let ballTotal = 0;

    if (extraType === 'wide') {
      const wdTotal = 1 + extraRuns;
      extras.wides += wdTotal;
      ballTotal = wdTotal;
      if (bowler) {
        bowler.wides += 1;
        bowler.runs += wdTotal;
      }
    } else if (extraType === 'noball') {
      const nbTotal = 1 + extraRuns;
      extras.noBalls += 1;
      ballTotal = nbTotal;
      if (batter) {
        batter.runs += extraRuns;
        batter.balls += 1;
        if (extraRuns === 4) batter.fours += 1;
        if (extraRuns === 6) batter.sixes += 1;
      }
      if (bowler) {
        bowler.noBalls += 1;
        bowler.runs += nbTotal;
      }
    } else if (extraType === 'bye') {
      extras.byes += runs;
      ballTotal = runs;
      if (batter) batter.balls += 1;
    } else if (extraType === 'legbye') {
      extras.legByes += runs;
      ballTotal = runs;
      if (batter) batter.balls += 1;
    } else {
      ballTotal = runs;
      if (batter) {
        batter.runs += runs;
        batter.balls += 1;
        if (runs === 4) batter.fours += 1;
        if (runs === 6) batter.sixes += 1;
      }
      if (bowler) {
        bowler.runs += runs;
      }
    }

    totalRuns += ballTotal;
    overObj.runs += ballTotal;
    if (isLegal) {
      legalBalls += 1;
      if (bowler) bowler.legalBalls += 1;
    }

    if (b.isWicket) {
      totalWickets += 1;
      overObj.wickets += 1;
      const outName = (b.outPlayer || b.striker || '').trim();
      const outBat = ensureBatter(outName);
      const wt = b.wicketType || 'Out';
      if (outBat) {
        outBat.isOut = true;
        if (wt === 'Run Out') {
          outBat.dismissal = 'run out';
        } else if (wt === 'Caught') {
          outBat.dismissal = bowler ? `c & b ${bowler.name}` : 'caught';
        } else if (wt === 'Bowled') {
          outBat.dismissal = bowler ? `b ${bowler.name}` : 'bowled';
        } else if (wt === 'LBW') {
          outBat.dismissal = bowler ? `lbw b ${bowler.name}` : 'lbw';
        } else if (wt === 'Stumped') {
          outBat.dismissal = bowler ? `st b ${bowler.name}` : 'stumped';
        } else if (wt === 'Hit Wicket') {
          outBat.dismissal = bowler ? `hit wicket b ${bowler.name}` : 'hit wicket';
        } else {
          outBat.dismissal = bowler ? `${wt} b ${bowler.name}` : wt;
        }
      }
      if (bowler && wt !== 'Run Out') {
        bowler.wickets += 1;
      }
    }

    overObj.balls.push(b);
  }

  // Ensure current on-field players show up in lists
  if (innings?.striker) ensureBatter(innings.striker);
  if (innings?.nonStriker) ensureBatter(innings.nonStriker);
  if (innings?.currentBowler) ensureBowler(innings.currentBowler);

  const batting = batOrder.map((name) => batMap.get(name));
  const bowling = bowlOrder.map((name) => bowlMap.get(name));
  const overs = Array.from(oversMap.values()).sort((a, b) => b.over - a.over);
  const currentOverNum = Math.floor(legalBalls / 6) + 1;
  const currentOverBalls = balls.filter((b) => (b.over ?? 0) === Math.floor(legalBalls / 6));
  // If we just completed an over (legalBalls > 0 and % 6 === 0), show the completed over briefly only if requested
  const lastOverBalls =
    legalBalls > 0 && legalBalls % 6 === 0
      ? balls.filter((b) => (b.over ?? 0) === Math.floor(legalBalls / 6) - 1)
      : currentOverBalls;

  const extrasTotal = extras.wides + extras.noBalls + extras.byes + extras.legByes;

  return {
    runs: totalRuns,
    wickets: totalWickets,
    legalBalls,
    oversText: formatOvers(legalBalls),
    crr: calcRunRate(totalRuns, legalBalls),
    extras,
    extrasTotal,
    batting,
    bowling,
    batMap,
    bowlMap,
    overs,
    currentOverNum,
    currentOverBalls,
    lastOverBalls
  };
}

export function computeMatchResult(match) {
  const inn1 = match.innings?.[0];
  const inn2 = match.innings?.[1];
  if (!inn1 || !inn2) return '';
  const s1 = computeInningsStats(inn1);
  const s2 = computeInningsStats(inn2);
  if (s2.runs > s1.runs) {
    const teamPlayers =
      inn2.battingTeam === match.teamA?.name
        ? match.teamA?.players?.length || 11
        : match.teamB?.players?.length || 11;
    const maxWickets = Math.max(1, teamPlayers - 1);
    const wLeft = Math.max(1, maxWickets - s2.wickets);
    return `${inn2.battingTeam} won by ${wLeft} wicket${wLeft === 1 ? '' : 's'}`;
  }
  if (s1.runs > s2.runs) {
    const diff = s1.runs - s2.runs;
    return `${inn1.battingTeam} won by ${diff} run${diff === 1 ? '' : 's'}`;
  }
  return 'Match Tied';
}

export function getTeamPlayers(match, teamName) {
  if (!match) return [];
  if (match.teamA?.name === teamName) return match.teamA.players || [];
  if (match.teamB?.name === teamName) return match.teamB.players || [];
  return [];
}

export function ballToneClass(ball) {
  if (ball.isWicket) return 'cr-ball--wicket';
  if (ball.extraType === 'wide' || ball.extraType === 'noball') return 'cr-ball--extra';
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') return 'cr-ball--bye';
  if (Number(ball.runs) === 6) return 'cr-ball--six';
  if (Number(ball.runs) === 4) return 'cr-ball--four';
  if (Number(ball.runs) === 0) return 'cr-ball--dot';
  return 'cr-ball--run';
}
