const redeem = require('../services/redeemService');
const audit = require('../services/auditService');
const asyncHandler = require('../utils/asyncHandler');
const Expense = require('../models/Expense');
const User = require('../models/User');
const { monthKey } = require('../utils/time');

const list = asyncHandler(async (req, res) => {
  res.json(await redeem.listRedeems());
});

const create = asyncHandler(async (req, res) => {
  const { amount, upiId, note, userId, userName } = req.body || {};
  let creatorId = req.user?._id || userId;

  if (!creatorId && userName) {
    const user = await User.findOne({ name: userName });
    if (user) creatorId = user._id;
  }

  if (!creatorId) {
    const defaultUser = await User.findOne();
    creatorId = defaultUser?._id;
  }

  const item = await redeem.createRedeem({ amount, upiId, note, createdBy: creatorId });

  await audit.log({
    action: 'REDEEM_CREATED',
    performedBy: creatorId,
    details: { id: item._id, amount: item.amount, upiId: item.upiId }
  });

  res.status(201).json(item);
});

const close = asyncHandler(async (req, res) => {
  const { closedByName } = req.body || {};
  const item = await redeem.setRedeemClosed(req.params.id, { closed: true, closedByName: closedByName || 'Unknown' });

  // The expense paidBy = the redeem CREATOR (who incurred the cost and gets reimbursed).
  // The settler (who physically sent the money) is tracked in closedByName/closedBy on the Redeem doc.
  const redeemCreatorId = item.createdBy?._id || item.createdBy;

  // Cross-check if a matching BankTransaction DEBIT arrived today to prevent double counting
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const BankTransaction = require('../models/BankTransaction');
  const existingTxn = await BankTransaction.findOne({
    type: 'DEBIT',
    amount: item.amount,
    redeemRef: null,
    date: { $gte: startOfDay }
  });

  let expense = null;
  if (existingTxn) {
    // Bank SMS arrived earlier! Link it
    item.bankTransactionRef = existingTxn._id;
    item.source = 'SMS';
    existingTxn.redeemRef = item._id;
    await existingTxn.save();

    // Check if an expense was already created for this bank transaction
    expense = await Expense.findOne({ bankTransactionRef: existingTxn._id });
    if (expense) {
      expense.description = item.note ? `Redeem: ${item.note}` : `Redeem payout — ${item.createdBy?.name || 'housemate'}`;
      expense.redeemRef = item._id;
      if (redeemCreatorId) expense.paidBy = redeemCreatorId;
      await expense.save();
    }
  }

  // If no BankTransaction was matched, create a MANUAL BankTransaction so it appears in the Expenses ledger
  // NOTE: We do NOT touch BankBalance — the balance is authoritative only from real bank SMS.
  if (!item.bankTransactionRef) {
    try {
      const BankBalance = require('../models/BankBalance');
      const curBal = await BankBalance.findOne({ bankName: 'IDFC FIRST Bank' });
      const txn = await BankTransaction.create({
        bankName: 'IDFC FIRST Bank',
        accountLast4: curBal?.accountLast4 || '4202',
        type: 'DEBIT',
        amount: item.amount,
        recipient: item.createdBy?.name || 'Housemate',
        description: item.note ? `Redeem: ${item.note}` : `Redeem payout — ${item.createdBy?.name || 'housemate'}`,
        reference: 'REDEEM',
        date: item.closedAt || new Date(),
        source: 'MANUAL',
        redeemRef: item._id
      });
      item.bankTransactionRef = txn._id;
    } catch (tErr) {
      console.error('Failed to create manual BankTransaction for redeem:', tErr);
    }
  }

  // If no expense exists yet (e.g. marked on website before bank SMS arrived), create single expense
  if (!expense) {
    const today = new Date().toISOString().slice(0, 10);
    expense = await Expense.create({
      amount: item.amount,
      category: 'Misc',
      description: item.note ? `Redeem: ${item.note}` : `Redeem payout — ${item.createdBy?.name || 'housemate'}`,
      expenseDate: today,
      paidBy: redeemCreatorId,
      createdBy: redeemCreatorId,
      bankTransactionRef: item.bankTransactionRef || null,
      redeemRef: item._id
    });
  } else if (!expense.bankTransactionRef && item.bankTransactionRef) {
    expense.bankTransactionRef = item.bankTransactionRef;
    await expense.save();
  }

  // Store reference so we can delete on reopen
  item.expenseRef = expense._id;
  await item.save();

  await audit.log({
    action: 'REDEEM_CLOSED',
    performedBy: redeemCreatorId,
    details: {
      id: item._id,
      amount: item.amount,
      upiId: item.upiId,
      closedBy: closedByName,
      expenseId: expense._id,
      bankTransactionId: item.bankTransactionRef
    }
  });

  res.json(item);
});

const approve = asyncHandler(async (req, res) => {
  const approverId = req.user._id;
  const approverName = req.user.name || 'Admin';
  const item = await redeem.setRedeemClosed(req.params.id, {
    closed: true,
    performedBy: approverId,
    closedByName: approverName
  });

  const redeemCreatorId = item.createdBy?._id || item.createdBy;
  const BankTransaction = require('../models/BankTransaction');

  let expense = null;
  if (item.bankTransactionRef) {
    const existingTxn = await BankTransaction.findById(item.bankTransactionRef);
    if (existingTxn) {
      if (!existingTxn.redeemRef) {
        existingTxn.redeemRef = item._id;
        await existingTxn.save();
      }
      expense = await Expense.findOne({ bankTransactionRef: existingTxn._id });
      if (expense) {
        expense.description = item.note ? `Redeem: ${item.note}` : `Redeem payout — ${item.createdBy?.name || 'housemate'}`;
        expense.redeemRef = item._id;
        if (redeemCreatorId) expense.paidBy = redeemCreatorId;
        await expense.save();
      }
    }
  } else {
    // Fallback: create a MANUAL BankTransaction so it shows in the Expenses ledger
    try {
      const BankBalance = require('../models/BankBalance');
      const curBal = await BankBalance.findOne({ bankName: 'IDFC FIRST Bank' });
      const txn = await BankTransaction.create({
        bankName: 'IDFC FIRST Bank',
        accountLast4: curBal?.accountLast4 || '4202',
        type: 'DEBIT',
        amount: item.amount,
        recipient: item.createdBy?.name || 'Housemate',
        description: item.note ? `Redeem: ${item.note}` : `Redeem payout — ${item.createdBy?.name || 'housemate'}`,
        reference: 'REDEEM',
        date: item.closedAt || new Date(),
        source: 'MANUAL',
        redeemRef: item._id
      });
      item.bankTransactionRef = txn._id;
    } catch (tErr) {
      console.error('Failed to create manual BankTransaction on approve:', tErr);
    }
  }

  if (!expense) {
    const today = new Date().toISOString().slice(0, 10);
    expense = await Expense.create({
      amount: item.amount,
      category: 'Misc',
      description: item.note ? `Redeem: ${item.note}` : `Redeem payout — ${item.createdBy?.name || 'housemate'}`,
      expenseDate: item.matchedAt || today,
      paidBy: redeemCreatorId,
      createdBy: approverId,
      bankTransactionRef: item.bankTransactionRef || null,
      redeemRef: item._id
    });
  } else if (!expense.bankTransactionRef && item.bankTransactionRef) {
    expense.bankTransactionRef = item.bankTransactionRef;
    await expense.save();
  }

  item.expenseRef = expense._id;
  await item.save();

  await audit.log({
    action: 'REDEEM_CLOSED',
    performedBy: approverId,
    details: {
      id: item._id,
      amount: item.amount,
      upiId: item.upiId,
      closedBy: approverName,
      approved: true,
      expenseId: expense._id,
      bankTransactionId: item.bankTransactionRef
    }
  });

  res.json(item);
});

const reject = asyncHandler(async (req, res) => {
  const { item, prevTxnRef } = await redeem.rejectRedeemApproval(req.params.id);

  if (prevTxnRef) {
    const BankTransaction = require('../models/BankTransaction');
    const Redeem = require('../models/Redeem');
    const remaining = await Redeem.findOne({ bankTransactionRef: prevTxnRef, _id: { $ne: item._id } });
    if (remaining) {
      await BankTransaction.findByIdAndUpdate(prevTxnRef, { redeemRef: remaining._id });
    } else {
      await BankTransaction.findByIdAndUpdate(prevTxnRef, { redeemRef: null });
    }
  }

  await audit.log({
    action: 'REDEEM_REJECTED',
    performedBy: req.user._id,
    details: {
      id: item._id,
      amount: item.amount,
      upiId: item.upiId,
      rejectedBy: req.user.name || 'Admin'
    }
  });

  res.json(item);
});

const reopen = asyncHandler(async (req, res) => {
  const item = await redeem.setRedeemClosed(req.params.id, { closed: false, performedBy: req.user._id });

  // Delete the auto-created expense if it exists
  if (item.expenseRef) {
    await Expense.findByIdAndDelete(item.expenseRef);
    item.expenseRef = null;
  }

  // Unlink SMS bank transaction or remove MANUAL bank transaction created on close
  if (item.bankTransactionRef) {
    const BankTransaction = require('../models/BankTransaction');
    const txn = await BankTransaction.findById(item.bankTransactionRef);
    if (txn && txn.source === 'MANUAL') {
      await txn.deleteOne();
    } else if (txn) {
      txn.redeemRef = null;
      await txn.save();
    }
    item.bankTransactionRef = null;
    item.source = 'MANUAL';
  }

  await item.save();

  await audit.log({
    action: 'REDEEM_REOPENED',
    performedBy: req.user._id,
    details: { id: item._id, amount: item.amount, upiId: item.upiId }
  });

  res.json(item);
});

const update = asyncHandler(async (req, res) => {
  const { amount, upiId, note } = req.body || {};
  const item = await redeem.updateRedeem(req.params.id, { amount, upiId, note });

  await audit.log({
    action: 'REDEEM_UPDATED',
    performedBy: req.user._id,
    details: { id: item._id, amount: item.amount, upiId: item.upiId, note: item.note }
  });

  res.json(item);
});

const remove = asyncHandler(async (req, res) => {
  const item = await redeem.deleteRedeem(req.params.id);

  // Clean up linked expense if present
  if (item.expenseRef) {
    await Expense.findByIdAndDelete(item.expenseRef);
  }

  // Unlink SMS bank transaction or remove MANUAL bank transaction created on close
  if (item.bankTransactionRef) {
    const BankTransaction = require('../models/BankTransaction');
    const txn = await BankTransaction.findById(item.bankTransactionRef);
    if (txn && txn.source === 'MANUAL') {
      await txn.deleteOne();
    } else if (txn) {
      txn.redeemRef = null;
      await txn.save();
    }
  }

  await audit.log({
    action: 'REDEEM_DELETED',
    performedBy: req.user._id,
    details: { id: item._id, amount: item.amount, upiId: item.upiId }
  });

  res.json({ message: 'Redeem request removed.' });
});

module.exports = { list, create, update, close, approve, reject, reopen, remove };
