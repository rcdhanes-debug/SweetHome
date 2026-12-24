const CricketMatch = require('../models/CricketMatch');
const { getLiveScores, getMatchScorecard, getCskFocus } = require('../services/cricketLiveService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

function cleanPlayers(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const name = String(raw || '').trim().slice(0, 32);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

const live = asyncHandler(async (req, res) => {
  const force = req.query.force === '1' || req.query.force === 'true';
  const prefer = String(req.query.source || 'auto').toLowerCase();
  try {
    const data = await getLiveScores({ force, prefer });
    res.json(data);
  } catch (err) {
    throw new AppError(err.message || 'Unable to fetch live cricket scores right now.', 502);
  }
});

const cskFocus = asyncHandler(async (req, res) => {
  const force = req.query.force === '1' || req.query.force === 'true';
  try {
    const data = await getCskFocus({ force });
    res.json(data);
  } catch (err) {
    throw new AppError(err.message || 'Unable to load CSK focus data.', 502);
  }
});

const liveScorecard = asyncHandler(async (req, res) => {
  try {
    const data = await getMatchScorecard(req.params.matchId);
    res.json(data);
  } catch (err) {
    throw new AppError(err.message || 'Unable to load match scorecard.', 502);
  }
});

const list = asyncHandler(async (req, res) => {
  const matches = await CricketMatch.find().sort({ createdAt: -1 }).limit(100);
  res.json(matches);
});

const getOne = asyncHandler(async (req, res) => {
  const match = await CricketMatch.findById(req.params.id);
  if (!match) throw new AppError('Match not found.', 404);
  res.json(match);
});

const create = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const teamAName = String(body.teamA?.name || '').trim().slice(0, 40);
  const teamBName = String(body.teamB?.name || '').trim().slice(0, 40);
  if (!teamAName || !teamBName) {
    throw new AppError('Both team names are required.', 400);
  }
  if (teamAName.toLowerCase() === teamBName.toLowerCase()) {
    throw new AppError('Team names must be different.', 400);
  }

  const overs = Math.min(50, Math.max(1, Number(body.oversPerInnings) || 6));
  const teamA = { name: teamAName, players: cleanPlayers(body.teamA?.players) };
  const teamB = { name: teamBName, players: cleanPlayers(body.teamB?.players) };

  const tossWinner = body.tossWinner === teamBName ? teamBName : teamAName;
  const tossDecision = body.tossDecision === 'bowl' ? 'bowl' : 'bat';

  const firstBatTeam =
    (tossWinner === teamAName && tossDecision === 'bat') ||
    (tossWinner === teamBName && tossDecision === 'bowl')
      ? teamA
      : teamB;
  const firstBowlTeam = firstBatTeam.name === teamA.name ? teamB : teamA;

  const innings = [
    {
      battingTeam: firstBatTeam.name,
      bowlingTeam: firstBowlTeam.name,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
      striker: firstBatTeam.players[0] || '',
      nonStriker: firstBatTeam.players[1] || '',
      currentBowler: firstBowlTeam.players[0] || '',
      completed: false,
      balls: []
    }
  ];

  const match = await CricketMatch.create({
    title: String(body.title || '').trim().slice(0, 80),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ''))
      ? String(body.date)
      : new Date().toISOString().slice(0, 10),
    oversPerInnings: overs,
    teamA,
    teamB,
    tossWinner,
    tossDecision,
    status: 'live',
    currentInnings: 1,
    target: null,
    result: '',
    manOfTheMatch: '',
    innings
  });

  res.status(201).json(match);
});

const update = asyncHandler(async (req, res) => {
  const match = await CricketMatch.findById(req.params.id);
  if (!match) throw new AppError('Match not found.', 404);

  const patch = req.body || {};
  if (patch.title !== undefined) match.title = String(patch.title || '').trim().slice(0, 80);
  if (patch.oversPerInnings !== undefined) {
    match.oversPerInnings = Math.min(50, Math.max(1, Number(patch.oversPerInnings) || match.oversPerInnings));
  }
  if (patch.teamA?.players !== undefined) {
    match.teamA.players = cleanPlayers(patch.teamA.players);
  }
  if (patch.teamB?.players !== undefined) {
    match.teamB.players = cleanPlayers(patch.teamB.players);
  }
  if (patch.status !== undefined && ['live', 'completed'].includes(patch.status)) {
    match.status = patch.status;
  }
  if (patch.currentInnings !== undefined && [1, 2].includes(Number(patch.currentInnings))) {
    match.currentInnings = Number(patch.currentInnings);
  }
  if (patch.target !== undefined) {
    match.target = patch.target === null ? null : Math.max(1, Number(patch.target) || 1);
  }
  if (patch.result !== undefined) match.result = String(patch.result || '').trim().slice(0, 140);
  if (patch.manOfTheMatch !== undefined) match.manOfTheMatch = String(patch.manOfTheMatch || '').trim().slice(0, 40);
  if (Array.isArray(patch.innings)) {
    match.innings = patch.innings;
  }

  await match.save();
  res.json(match);
});

const remove = asyncHandler(async (req, res) => {
  const match = await CricketMatch.findById(req.params.id);
  if (!match) throw new AppError('Match not found.', 404);
  await match.deleteOne();
  res.json({ ok: true });
});

module.exports = { live, liveScorecard, cskFocus, list, getOne, create, update, remove };
