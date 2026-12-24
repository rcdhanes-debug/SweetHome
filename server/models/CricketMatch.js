const mongoose = require('mongoose');

const ballSchema = new mongoose.Schema(
  {
    seq: { type: Number, required: true },
    over: { type: Number, default: 0 },
    ballInOver: { type: Number, default: 0 },
    striker: { type: String, default: '' },
    nonStriker: { type: String, default: '' },
    bowler: { type: String, default: '' },
    runs: { type: Number, default: 0 },
    extraType: {
      type: String,
      enum: ['none', 'wide', 'noball', 'bye', 'legbye'],
      default: 'none'
    },
    extraRuns: { type: Number, default: 0 },
    isWicket: { type: Boolean, default: false },
    wicketType: { type: String, default: '' },
    outPlayer: { type: String, default: '' },
    isLegal: { type: Boolean, default: true },
    label: { type: String, default: '0' },
    timestamp: { type: Date, default: Date.now }
  },
  { _id: false }
);

const inningsSchema = new mongoose.Schema(
  {
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    extras: {
      wides: { type: Number, default: 0 },
      noBalls: { type: Number, default: 0 },
      byes: { type: Number, default: 0 },
      legByes: { type: Number, default: 0 }
    },
    striker: { type: String, default: '' },
    nonStriker: { type: String, default: '' },
    currentBowler: { type: String, default: '' },
    completed: { type: Boolean, default: false },
    balls: { type: [ballSchema], default: [] }
  },
  { _id: false }
);

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    players: { type: [String], default: [] }
  },
  { _id: false }
);

const cricketMatchSchema = new mongoose.Schema(
  {
    title: { type: String, default: '', trim: true, maxlength: 80 },
    date: { type: String, default: () => new Date().toISOString().slice(0, 10) },
    oversPerInnings: { type: Number, default: 6, min: 1, max: 50 },
    teamA: { type: teamSchema, required: true },
    teamB: { type: teamSchema, required: true },
    tossWinner: { type: String, default: '' },
    tossDecision: { type: String, enum: ['bat', 'bowl'], default: 'bat' },
    status: { type: String, enum: ['live', 'completed'], default: 'live' },
    currentInnings: { type: Number, enum: [1, 2], default: 1 },
    target: { type: Number, default: null },
    result: { type: String, default: '' },
    manOfTheMatch: { type: String, default: '' },
    innings: { type: [inningsSchema], default: [] }
  },
  { timestamps: true }
);

cricketMatchSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('CricketMatch', cricketMatchSchema);
