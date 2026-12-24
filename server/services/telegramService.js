const HouseSetting = require('../models/HouseSetting');
const { TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = require('../config');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function getTelegramConfig() {
  let doc = await HouseSetting.findOne({ key: 'common_account' });
  if (doc && doc.telegramChatId === '-5311138217') {
    doc.telegramChatId = '-1004345526052';
    try { await doc.save(); } catch (_) {}
  }
  const token = doc?.telegramBotToken || TELEGRAM_BOT_TOKEN || '';
  const chatId = doc?.telegramChatId || TELEGRAM_CHAT_ID || '';
  const enabled = doc?.telegramEnabled !== false;
  return { token, chatId, enabled };
}

async function updateTelegramConfig({ token, chatId, enabled }) {
  let doc = await HouseSetting.findOne({ key: 'common_account' });
  if (!doc) doc = new HouseSetting({ key: 'common_account' });

  if (token !== undefined) doc.telegramBotToken = String(token).trim();
  if (chatId !== undefined) doc.telegramChatId = String(chatId).trim();
  if (enabled !== undefined) doc.telegramEnabled = Boolean(enabled);

  await doc.save();
  return { token: doc.telegramBotToken, chatId: doc.telegramChatId, enabled: doc.telegramEnabled };
}

async function sendTelegramMessage(text) {
  try {
    const { token, chatId, enabled } = await getTelegramConfig();
    if (!enabled || !token || !chatId) return false;

    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML'
      })
    });

    const data = await res.json();
    if (!data.ok) {
      console.error('[telegram] API error:', data.error_code, data.description);
    }
    return Boolean(data.ok);
  } catch (err) {
    console.error('[telegram] Failed to send message:', err.message);
    return false;
  }
}

async function sendTestMessage(targetToken, targetChatId) {
  const { token: defaultToken, chatId: defaultChatId } = await getTelegramConfig();
  const token = targetToken || defaultToken;
  const chatId = targetChatId || defaultChatId;

  if (!token || !chatId) {
    throw new Error('Telegram Bot Token or Group Chat ID is missing.');
  }

  const text = `🚀 <b>Sweet Home Bot Connected!</b>\n\nYour Sweet Home Telegram bot is now active and ready to deliver live house updates and daily duty schedules! ✨`;
  const url = `https://api.telegram.org/bot${token}/sendMessage`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML'
    })
  });

  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.description || 'Telegram API returned an error.');
  }
  return true;
}

async function sendTomorrowChoresNotification() {
  const choreService = require('./choreService');
  const { TIMEZONE } = require('../config');
  const tz = TIMEZONE || 'Asia/Kolkata';

  const tomorrowDate = new Date(Date.now() + 86400000);
  const tomorrowWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: tz }).format(tomorrowDate);
  const tomorrowDateStr = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: tz }).format(tomorrowDate);

  const dayData = await choreService.getDay(tomorrowWeekday);
  if (!dayData) return false;

  const morningCooking = dayData.morningCooking?.map((u) => escapeHtml(u.name)).join(' &amp; ') || 'None';
  const nightCooking = dayData.nightCooking?.length ? dayData.nightCooking.map((u) => escapeHtml(u.name)).join(' &amp; ') : '';
  const cleaning = dayData.cleaning?.map((u) => escapeHtml(u.name)).join(', ') || 'None';

  let cookingText = `🍳 <b>Morning Cooking</b>: <b>${morningCooking}</b>${dayData.morningFood ? ` <i>(${escapeHtml(dayData.morningFood)})</i>` : ''}\n`;
  if (nightCooking) {
    cookingText += `🌙 <b>Night Cooking</b>: <b>${nightCooking}</b>${dayData.nightFood ? ` <i>(${escapeHtml(dayData.nightFood)})</i>` : ''}\n`;
  }

  const text = `🌙 <b>Tomorrow's Duty Schedule</b>\n` +
    `📅 <b>${tomorrowWeekday}, ${tomorrowDateStr}</b>\n\n` +
    cookingText +
    `🧹 <b>Daily Cleaning</b>: <b>${cleaning}</b>\n\n` +
    `<i>Great food and a clean home keep our brotherhood strong! ❤️</i>`;

  return sendTelegramMessage(text);
}

async function sendRemainingMoneyNotification() {
  const fundingService = require('./fundingService');
  const BankBalance = require('../models/BankBalance');
  const summary = await fundingService.getCurrentSummary();
  const bankDoc = await BankBalance.findOne().sort({ updatedAt: -1 });

  const hasRealBank = bankDoc && (bankDoc.balance > 0 || (bankDoc.lastSyncStatus && bankDoc.lastSyncStatus !== 'IDLE'));
  const bankAmount = hasRealBank ? bankDoc.balance : summary.balance;
  const bankDetails = bankDoc?.accountLast4 ? ` <i>(${escapeHtml(bankDoc.bankName || 'IDFC FIRST Bank')} • XX${escapeHtml(bankDoc.accountLast4)})</i>` : '';

  const totalMembers = summary.payments.length || 0;
  const pendingText = summary.partialCount > 0
    ? `⏳ <i>${summary.pendingCount} unpaid, ${summary.partialCount} partial payment(s)</i>`
    : (summary.pendingCount > 0 ? `⏳ <i>${summary.pendingCount} housemate(s) pending payment</i>` : `🎉 <i>All ${totalMembers} housemates fully paid!</i>`);

  const text = `💰 <b>Household Financial Health Update</b>\n` +
    `📅 <b>Period</b>: ${escapeHtml(summary.monthLabel)}\n\n` +
    `🏦 <b>Live Bank Remaining Balance</b>: <b>₹${Number(bankAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>${bankDetails}\n\n` +
    `💵 <b>Total Collected</b>: ₹${Number(summary.totalCollected || 0).toLocaleString('en-IN')} <i>(${summary.paidCount}/${totalMembers} Paid)</i>\n` +
    `💸 <b>Total Spent</b>: ₹${Number(summary.totalSpent || 0).toLocaleString('en-IN')}\n\n` +
    pendingText;

  return sendTelegramMessage(text);
}

async function sendNewRedeemNotification(redeemItem) {
  const Redeem = require('../models/Redeem');
  const User = require('../models/User');

  let item = redeemItem;
  if (typeof item === 'string' || item instanceof String) {
    item = await Redeem.findById(item).populate('createdBy', 'name');
  } else if (item && item._id) {
    const existing = await Redeem.findById(item._id).populate('createdBy', 'name');
    if (existing) item = existing;
  }

  if (!item) return false;

  let requesterName = 'A housemate';
  if (item.createdBy && item.createdBy.name) {
    requesterName = item.createdBy.name;
  } else if (item.createdBy) {
    const u = await User.findById(item.createdBy).select('name');
    if (u) requesterName = u.name;
  }

  const amountStr = Number(item.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const noteStr = item.note ? `\n📝 <b>Purpose</b>: ${escapeHtml(item.note)}` : '';

  const text = `🤝 <b>New Reimbursement Request Created!</b>\n\n` +
    `👤 <b>Requested By</b>: <b>${escapeHtml(requesterName)}</b>\n` +
    `💰 <b>Amount</b>: <b>₹${amountStr}</b>\n` +
    `💳 <b>UPI ID</b>: <code>${escapeHtml(item.upiId)}</code> <i>(Tap to copy)</i>${noteStr}\n\n` +
    `Hi <b>Ashwin</b>! 👋 Please kindly check when you get a moment to settle the payout! ✨`;

  return sendTelegramMessage(text);
}

async function sendRedeemClosedNotification(redeemItem, closedByName) {
  const Redeem = require('../models/Redeem');
  const User = require('../models/User');

  let item = redeemItem;
  if (typeof item === 'string' || item instanceof String) {
    item = await Redeem.findById(item).populate('createdBy', 'name');
  } else if (item && item._id) {
    const existing = await Redeem.findById(item._id).populate('createdBy', 'name');
    if (existing) item = existing;
  }

  if (!item) return false;

  let requesterName = 'Housemate';
  if (item.createdBy && item.createdBy.name) {
    requesterName = item.createdBy.name;
  } else if (item.createdBy) {
    const u = await User.findById(item.createdBy).select('name');
    if (u) requesterName = u.name;
  }

  const amountStr = Number(item.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const closedBy = closedByName || 'Ashwin';

  const text = `🎉 <b>Reimbursement Settled &amp; Closed!</b>\n\n` +
    `👤 <b>Paid To</b>: <b>${escapeHtml(requesterName)}</b>\n` +
    `💰 <b>Amount Settled</b>: <b>₹${amountStr}</b>\n` +
    `✅ <b>Processed By</b>: <b>${escapeHtml(closedBy)}</b>\n\n` +
    `<i>The payout has been completed and marked closed on the portal! ✨</i>`;

  return sendTelegramMessage(text);
}

async function sendUnpaidRedeemReminder() {
  const Redeem = require('../models/Redeem');
  const openRedeems = await Redeem.find({ closed: false }).populate('createdBy', 'name');

  if (!openRedeems || openRedeems.length === 0) {
    return false;
  }

  const totalPendingAmount = openRedeems.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const itemsList = openRedeems
    .map((r) => {
      const name = escapeHtml(r.createdBy?.name || 'Housemate');
      const noteStr = r.note ? ` <i>(${escapeHtml(r.note)})</i>` : '';
      return `• <b>${name}</b>: ₹${Number(r.amount || 0).toLocaleString('en-IN')}${noteStr}\n  UPI: <code>${escapeHtml(r.upiId)}</code>`;
    })
    .join('\n\n');

  const text = `🤝 <b>Pending Reimbursements Reminder</b>\n\n` +
    `Hi <b>Ashwin</b>! 👋\n` +
    `There ${openRedeems.length === 1 ? 'is <b>1 request</b>' : `are <b>${openRedeems.length} requests</b>`} awaiting settlement (Total: <b>₹${totalPendingAmount.toLocaleString('en-IN')}</b>):\n\n` +
    `${itemsList}\n\n` +
    `Please kindly settle via UPI when you get a moment and mark closed on the portal! Thank you so much! ✨`;

  return sendTelegramMessage(text);
}

async function sendNewExpenseNotification(expenseData) {
  try {
    const BankBalance = require('../models/BankBalance');
    const bankDoc = await BankBalance.findOne().sort({ updatedAt: -1 });

    const amountStr = Number(expenseData.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const category = escapeHtml(expenseData.category || 'General');
    const desc = expenseData.description ? `\n📝 <b>Details</b>: ${escapeHtml(expenseData.description)}` : '';
    const paidBy = escapeHtml(expenseData.paidByName || 'A housemate');
    const bankBalStr = bankDoc ? `\n🏦 <b>Bank Remaining Balance</b>: ₹${Number(bankDoc.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '';

    const text = `🧾 <b>New House Expense Recorded!</b>\n\n` +
      `💰 <b>Amount</b>: <b>₹${amountStr}</b>\n` +
      `🏷️ <b>Category</b>: <b>${category}</b>\n` +
      `👤 <b>Paid By</b>: <b>${paidBy}</b>${desc}${bankBalStr}\n\n` +
      `<i>Updated on the Sweet Home expense ledger. ✨</i>`;

    return sendTelegramMessage(text);
  } catch (err) {
    console.error('[telegram] Failed to send expense notification:', err.message);
    return false;
  }
}

async function sendContributionPaidNotification({ memberName, amount, monthLabel, paidCount, totalMembers }) {
  try {
    const amountStr = Number(amount || 0).toLocaleString('en-IN');
    const text = `🎉 <b>Monthly Contribution Received!</b>\n\n` +
      `👤 <b>Housemate</b>: <b>${escapeHtml(memberName)}</b>\n` +
      `💵 <b>Amount Paid</b>: <b>₹${amountStr}</b>\n` +
      `📅 <b>Month</b>: <b>${escapeHtml(monthLabel || 'Current Month')}</b>\n` +
      `📊 <b>House Status</b>: <b>${paidCount || '?'}/${totalMembers || '?'} Paid</b>\n\n` +
      `<i>Thank you for contributing on time! ✨</i>`;

    return sendTelegramMessage(text);
  } catch (err) {
    console.error('[telegram] Failed to send contribution notification:', err.message);
    return false;
  }
}

async function sendDailySummaryNotification() {
  const fundingService = require('./fundingService');
  const choreService = require('./choreService');
  const BankBalance = require('../models/BankBalance');
  const Redeem = require('../models/Redeem');
  const AuditLog = require('../models/AuditLog');
  const Event = require('../models/Event');
  const { TIMEZONE } = require('../config');
  const { istParts } = require('../utils/time');

  const tz = TIMEZONE || 'Asia/Kolkata';
  const now = new Date();
  const p = istParts(now);

  // Today 00:00 IST in UTC (IST is UTC+05:30)
  const startOfTodayIst = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), 0, 0, 0) - 5.5 * 3600000);
  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: tz
  }).format(now);

  const [summary, bankDoc, openRedeems, todayLogs, tomorrowData, tomorrowEvs] = await Promise.all([
    fundingService.getCurrentSummary(),
    BankBalance.findOne().sort({ updatedAt: -1 }),
    Redeem.find({ closed: false }).populate('createdBy', 'name'),
    AuditLog.find({ timestamp: { $gte: startOfTodayIst } })
      .sort({ timestamp: -1 })
      .populate('performedBy', 'name')
      .limit(20),
    (async () => {
      const tDate = new Date(now.getTime() + 86400000);
      const tWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: tz }).format(tDate);
      const dayData = await choreService.getDay(tWeekday);
      return { tWeekday, dayData };
    })(),
    (async () => {
      const tUtc = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) + 86400000);
      const tEnd = new Date(tUtc.getTime() + 86400000);
      return Event.find({ date: { $gte: tUtc, $lt: tEnd } });
    })()
  ]);

  const lines = [];
  lines.push(`📋 <b>Sweet Home — Daily 6 PM Summary</b>`);
  lines.push(`📅 <b>${escapeHtml(todayLabel)}</b>`);

  // 1. Financial Health
  const hasRealBank = bankDoc && (bankDoc.balance > 0 || (bankDoc.lastSyncStatus && bankDoc.lastSyncStatus !== 'IDLE'));
  const bankAmount = hasRealBank ? bankDoc.balance : summary.balance;
  const totalMembers = summary.payments.length || 0;
  const pendingNote = summary.partialCount > 0
    ? `${summary.pendingCount} unpaid, ${summary.partialCount} partial`
    : (summary.pendingCount > 0 ? `${summary.pendingCount} pending` : 'All paid 🎉');

  lines.push('');
  lines.push(`💰 <b>Finances (${escapeHtml(summary.monthLabel)})</b>`);
  lines.push(`• Bank Balance: <b>₹${Number(bankAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>`);
  lines.push(`• Collected: ₹${Number(summary.totalCollected || 0).toLocaleString('en-IN')} (${summary.paidCount}/${totalMembers} • ${escapeHtml(pendingNote)})`);
  lines.push(`• Spent: ₹${Number(summary.totalSpent || 0).toLocaleString('en-IN')}`);

  // 2. Today's Activity Digest
  lines.push('');
  lines.push(`📝 <b>Today's Activity (${todayLogs.length})</b>`);
  if (todayLogs.length === 0) {
    lines.push(`• <i>No new expenses, payments, or updates recorded today.</i>`);
  } else {
    for (const log of todayLogs.slice(0, 8)) {
      const actor = escapeHtml(log.performedBy?.name || 'Someone');
      const d = log.details || {};
      const act = String(log.action || '').replace(/_/g, ' ').toLowerCase();
      const extra = [
        d.amount ? `₹${Number(d.amount).toLocaleString('en-IN')}` : '',
        d.category ? escapeHtml(d.category) : '',
        d.note ? escapeHtml(d.note) : ''
      ].filter(Boolean).join(' • ');
      lines.push(`• <b>${actor}</b>: ${escapeHtml(act)}${extra ? ` (${extra})` : ''}`);
    }
    if (todayLogs.length > 8) {
      lines.push(`• <i>+${todayLogs.length - 8} more action(s) in the app.</i>`);
    }
  }

  // 3. Pending Reimbursements
  if (openRedeems.length > 0) {
    const totalPending = openRedeems.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    lines.push('');
    lines.push(`🤝 <b>Pending Redeems (${openRedeems.length} • ₹${totalPending.toLocaleString('en-IN')})</b>`);
    for (const r of openRedeems.slice(0, 6)) {
      const name = escapeHtml(r.createdBy?.name || 'Housemate');
      lines.push(`• ${name}: <b>₹${Number(r.amount || 0).toLocaleString('en-IN')}</b>${r.note ? ` <i>(${escapeHtml(r.note)})</i>` : ''}`);
    }
  }

  // 4. Tomorrow's Chores
  if (tomorrowData?.dayData) {
    const dd = tomorrowData.dayData;
    const morning = dd.morningCooking?.map((u) => escapeHtml(u.name)).join(' &amp; ') || 'None';
    const night = dd.nightCooking?.length ? dd.nightCooking.map((u) => escapeHtml(u.name)).join(' &amp; ') : '';
    const cleaning = dd.cleaning?.map((u) => escapeHtml(u.name)).join(', ') || 'None';
    lines.push('');
    lines.push(`🧹 <b>Tomorrow's Duties (${escapeHtml(tomorrowData.tWeekday)})</b>`);
    lines.push(`• Morning Cooking: <b>${morning}</b>${dd.morningFood ? ` <i>(${escapeHtml(dd.morningFood)})</i>` : ''}`);
    if (night) lines.push(`• Night Cooking: <b>${night}</b>${dd.nightFood ? ` <i>(${escapeHtml(dd.nightFood)})</i>` : ''}`);
    lines.push(`• Cleaning: <b>${cleaning}</b>`);
  }

  // 5. Tomorrow's Events
  if (tomorrowEvs.length > 0) {
    lines.push('');
    lines.push(`🎉 <b>Tomorrow's Events</b>`);
    for (const ev of tomorrowEvs) {
      lines.push(`• <b>${escapeHtml(ev.title)}</b>${ev.time ? ` (${escapeHtml(ev.time)})` : ''}`);
    }
  }

  return sendTelegramMessage(lines.join('\n'));
}

module.exports = {
  getTelegramConfig,
  updateTelegramConfig,
  sendTelegramMessage,
  sendTestMessage,
  sendDailySummaryNotification,
  sendTomorrowChoresNotification,
  sendRemainingMoneyNotification,
  sendNewRedeemNotification,
  sendRedeemClosedNotification,
  sendUnpaidRedeemReminder,
  sendNewExpenseNotification,
  sendContributionPaidNotification
};
