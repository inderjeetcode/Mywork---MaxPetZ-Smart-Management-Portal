import React, { useState, useMemo } from 'react';
import { X, CreditCard, CheckCircle2, AlertCircle, Wallet } from 'lucide-react';
import { CartDueRecord, PaymentMode } from '../../types';
import { useCartDue } from '../../context/CartDueContext';
import { formatINR, formatDate } from '../../utils/formatters';

interface CartDuePaymentModalProps {
  record: CartDueRecord | null;
  onClose: () => void;
}

const PAYMENT_MODES: PaymentMode[] = ['UPI', 'Cash', 'Bank Transfer', 'Card', 'Other'];

export const CartDuePaymentModal: React.FC<CartDuePaymentModalProps> = ({ record, onClose }) => {
  const { recordCartPayment, records, getAllocatedAdvanceForRecord } = useCartDue();

  const [selectedRecordId, setSelectedRecordId] = useState<string>(record?.id || '');
  const [amountStr, setAmountStr] = useState<string>(
    record ? String(record.remaining_amount || 0) : ''
  );
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMode>('UPI');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const openRecords = useMemo(
    () => records.filter(r => r.status !== 'Paid' && (Number(r.remaining_amount) || 0) > 0),
    [records]
  );

  const activeRecord = useMemo(
    () => records.find(r => r.id === selectedRecordId) || record || null,
    [records, selectedRecordId, record]
  );

  const parsedAmount = Number(amountStr) || 0;
  const remaining = activeRecord ? Number(activeRecord.remaining_amount) || 0 : 0;
  const allocatedToDue = Math.min(Math.max(0, parsedAmount), remaining);
  const excessAdvance = Math.max(0, Math.round((parsedAmount - allocatedToDue) * 100) / 100);
  const projectedRemaining = Math.max(0, Math.round((remaining - allocatedToDue) * 100) / 100);

  const handleSelectRecord = (id: string) => {
    setSelectedRecordId(id);
    const found = records.find(r => r.id === id);
    if (found) {
      setAmountStr(String(found.remaining_amount || 0));
    }
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecord) {
      setFeedback({ type: 'error', message: 'Please select a Cart Due record.' });
      return;
    }
    if (parsedAmount <= 0) {
      setFeedback({ type: 'error', message: 'Enter a valid payment amount greater than ₹0.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    const res = await recordCartPayment({
      recordId: activeRecord.id,
      amount: parsedAmount,
      paymentDate,
      paymentMethod,
      referenceNo,
      notes,
    });
    setSubmitting(false);

    if (res.success) {
      const excessMsg =
        res.excessCredit && res.excessCredit > 0
          ? ` ₹${res.excessCredit.toLocaleString('en-IN')} excess stored as Available Advance Credit.`
          : '';
      setFeedback({
        type: 'success',
        message: `Payment recorded. New remaining due: ${formatINR(res.newRemaining || 0)} (${res.newStatus}).${excessMsg}`,
      });
      setTimeout(() => {
        onClose();
      }, 1100);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to record payment.' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Record Cart Due Payment
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Updates Cart Due balance in Supabase · Excess goes to Advance Credit
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {!record && (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Select Cart Due Record *
              </label>
              <select
                value={selectedRecordId}
                onChange={e => handleSelectRecord(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">-- Choose Client Cart Due --</option>
                {openRecords.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.client_name} (ID: {r.client_id}) · {r.provider_name} · Due {formatINR(r.remaining_amount)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeRecord && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {activeRecord.client_name}
                  </span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    ID: {activeRecord.client_id}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-mono">
                  {formatDate(activeRecord.record_date)}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Provider: <span className="text-slate-700 dark:text-slate-200 font-medium">{activeRecord.provider_name}</span>
                {activeRecord.client_type === 'NGO' && (
                  <>
                    <span className="mx-1.5">·</span>
                    <span className="text-purple-600 dark:text-purple-400 font-semibold">
                      NGO: {activeRecord.ngo_name || 'Registered'}
                    </span>
                  </>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-700 font-mono text-[11px]">
                <div>
                  <div className="text-slate-400 text-[10px]">ORIGINAL (EXT)</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatINR(activeRecord.original_amount)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[10px]">PAID + ADV</div>
                  <div className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatINR((Number(activeRecord.paid_amount) || 0) + getAllocatedAdvanceForRecord(activeRecord.id))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[10px]">REMAINING</div>
                  <div className="font-bold text-red-600 dark:text-red-400 tabular-nums">
                    {formatINR(remaining)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Amount Received (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amountStr}
                onChange={e => setAmountStr(e.target.value)}
                required
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono font-bold rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {activeRecord && remaining > 0 && (
                <div className="flex items-center gap-2 mt-1.5">
                  <button
                    type="button"
                    onClick={() => setAmountStr(String(remaining))}
                    className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Full ({formatINR(remaining)})
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <button
                    type="button"
                    onClick={() => setAmountStr(String(Math.round((remaining / 2) * 100) / 100))}
                    className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 hover:underline"
                  >
                    50% ({formatINR(remaining / 2)})
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Payment Date *
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={e => setPaymentDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value as PaymentMode)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {PAYMENT_MODES.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Reference / UTR No.
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={e => setReferenceNo(e.target.value)}
                placeholder="UPI / Txn Ref"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Remarks / Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Optional payment note"
              className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Live Remaining & Excess Preview */}
          {activeRecord && parsedAmount > 0 && (
            <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/70 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-300">Projected Remaining Cart Due:</span>
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatINR(projectedRemaining)}{' '}
                  <span className="text-[11px] font-sans text-blue-600 dark:text-blue-400">
                    ({projectedRemaining <= 0.01 ? 'Paid' : 'Partially Paid'})
                  </span>
                </span>
              </div>
              {excessAdvance > 0 && (
                <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 pt-1 border-t border-blue-200/70 dark:border-blue-900">
                  <span className="flex items-center gap-1 font-medium">
                    <Wallet className="w-3.5 h-3.5" />
                    Excess Stored as Available Advance Credit:
                  </span>
                  <span className="font-mono font-bold tabular-nums">{formatINR(excessAdvance)}</span>
                </div>
              )}
            </div>
          )}

          {feedback && (
            <div
              className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !activeRecord}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition-colors"
            >
              {submitting ? 'Saving to Supabase...' : 'Confirm & Save Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
