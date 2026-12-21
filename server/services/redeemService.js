const Redeem = require('../models/Redeem');
const AppError = require('../utils/AppError');

const UPI_PATTERN = /^[^\s@]+@[a-zA-Z]{2,}$/;

function validateAmount(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0 || num > 100000000) {
    throw new AppError('Redeem amount must be a positive number.', 400);
  }
  return Math.round(num * 100) / 100;
}

function validateUpi(upiId) {
  const clean = String(upiId || '').trim();
  if (!clean) throw new AppError('UPI ID is required.', 400);
  if (!UPI_PATTERN.test(clean)) throw new AppError('Enter a valid UPI ID (e.g. name@okbank).', 400);
  return clean;
}

async function listRedeems() {
  return Redeem.find()
    .sort({ closed: 1, createdAt: -1 })
    .populate('createdBy', 'name')
    .populate('closedBy', 'name')
    .populate('approvedBy', 'name');
}

async function createRedeem({ amount, upiId, note, createdBy }) {
  const redeem = await Redeem.create({
    amount: validateAmount(amount),
    upiId: validateUpi(upiId),
    note: String(note || '').trim().slice(0, 300),
    createdBy,
    status: 'PENDING'
  });
  return Redeem.findById(redeem._id).populate('createdBy', 'name');
}

async function setRedeemClosed(id, { closed, performedBy, closedByName }) {
  const redeem = await Redeem.findById(id);
  if (!redeem) throw new AppError('Redeem request not found.', 404);

  if (closed) {
    if (redeem.closed) throw new AppError('This redeem request is already closed.', 409);
    redeem.closed = true;
    redeem.status = 'SETTLED';
    redeem.closedBy = performedBy || null;
    redeem.closedByName = closedByName || '';
    redeem.closedAt = new Date();
    redeem.approvedBy = performedBy || null;
    redeem.approvedByName = closedByName || '';
    redeem.approvedAt = new Date();
  } else {
    redeem.closed = false;
    redeem.status = 'PENDING';
    redeem.closedBy = null;
    redeem.closedByName = '';
    redeem.closedAt = null;
    redeem.approvedBy = null;
    redeem.approvedByName = '';
    redeem.approvedAt = null;
    redeem.matchedAt = null;
    redeem.matchedAmount = null;
  }
  await redeem.save();
  return Redeem.findById(redeem._id)
    .populate('createdBy', 'name')
    .populate('closedBy', 'name')
    .populate('approvedBy', 'name');
}

async function rejectRedeemApproval(id) {
  const redeem = await Redeem.findById(id);
  if (!redeem) throw new AppError('Redeem request not found.', 404);
  if (redeem.closed) throw new AppError('Cannot reject an already settled redeem request.', 409);

  const prevTxnRef = redeem.bankTransactionRef;
  redeem.status = 'PENDING';
  redeem.matchedAt = null;
  redeem.matchedAmount = null;
  redeem.bankTransactionRef = null;
  redeem.source = 'MANUAL';
  await redeem.save();

  const populated = await Redeem.findById(redeem._id)
    .populate('createdBy', 'name')
    .populate('closedBy', 'name')
    .populate('approvedBy', 'name');
  return { item: populated, prevTxnRef };
}

async function updateRedeem(id, { amount, upiId, note }) {
  const redeem = await Redeem.findById(id);
  if (!redeem) throw new AppError('Redeem request not found.', 404);
  if (redeem.closed) throw new AppError('Cannot edit a closed redeem request. Reopen it first.', 409);

  if (amount !== undefined) redeem.amount = validateAmount(amount);
  if (upiId !== undefined) redeem.upiId = validateUpi(upiId);
  if (note !== undefined) redeem.note = String(note || '').trim().slice(0, 300);

  await redeem.save();
  return Redeem.findById(redeem._id).populate('createdBy', 'name').populate('closedBy', 'name');
}

async function deleteRedeem(id) {
  const redeem = await Redeem.findById(id);
  if (!redeem) throw new AppError('Redeem request not found.', 404);
  await redeem.deleteOne();
  return redeem;
}

module.exports = {
  listRedeems,
  createRedeem,
  updateRedeem,
  setRedeemClosed,
  rejectRedeemApproval,
  deleteRedeem
};
