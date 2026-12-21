const mongoose = require('mongoose');

const redeemSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0.01 },
    upiId: { type: String, required: true, trim: true, maxlength: 120 },
    note: { type: String, trim: true, maxlength: 300, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['PENDING', 'PENDING_APPROVAL', 'SETTLED'],
      default: 'PENDING'
    },
    matchedAt: { type: Date, default: null },
    matchedAmount: { type: Number, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedByName: { type: String, default: '' },
    approvedAt: { type: Date, default: null },
    closed: { type: Boolean, default: false },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    closedByName: { type: String, default: '' },
    closedAt: { type: Date, default: null },
    expenseRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', default: null },
    bankTransactionRef: { type: mongoose.Schema.Types.ObjectId, ref: 'BankTransaction', default: null },
    source: { type: String, enum: ['MANUAL', 'SMS'], default: 'MANUAL' }
  },
  { timestamps: true }
);

redeemSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Redeem', redeemSchema);
