import React, { useState, useMemo } from 'react';
import { X, Wallet, ArrowRightLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { PaymentMode } from '../../types';
import { useCartDue } from '../../context/CartDueContext';
import { formatINR, formatDate } from '../../utils/formatters';

interface CartDueAdvanceModalProps {
  initialMode?: 'deposit' | 'allocate';
  preselectedClientId?: string;
  preselectedCreditId?: string;
  onClose: () => void;
}

const PAYMENT_MODES: PaymentMode[] = ['UPI', 'Cash', 'Bank Transfer', 'Card', 'Other'];

export const CartDueAdvanceModal: React.FC<CartDueAdvanceModalProps> = ({
  initialMode = 'deposit',
  preselectedClientId = '',
  preselectedCreditId = '',
  onClose,
}) => {
  const {
    clientProfiles,
    advanceCredits,
    records,
    addStandaloneAdvanceCredit,
    allocateAdvanceCredit,
  } = useCartDue();

  const [mode, setMode] = useState<'deposit' | 'allocate'>(initialMode);

  // Deposit state
  const [clientSearch, setClientSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState(preselectedClientId);
  const [selectedClientName, setSelectedClientName] = useState(() => {
    const found = clientProfiles.find(
      c => c.clientId.toUpperCase() === preselectedClientId.trim().toUpperCase()
    );
    return found?.clientName || '';
  });
  const [depositAmount, setDepositAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMode>('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [depositNotes, setDepositNotes] = useState('');

  // Allocate state
  const [creditId, setCreditId] = useState(preselectedCreditId);
  const [targetRecordId, setTargetRecordId] = useState('');
  const [allocAmount, setAllocAmount] = useState('');
  const [allocNotes, setAllocNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clientProfiles.slice(0, 12);
    return clientProfiles
      .filter(
        c =>
          c.clientName.toLowerCase().includes(q) || c.clientId.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [clientProfiles, clientSearch]);

  const activeCredits = useMemo(
    () => advanceCredits.filter(c => (Number(c.available_credit) || 0) > 0),
    [advanceCredits]
  );

  const selectedCredit = useMemo(
    () => activeCredits.find(c => c.id === creditId) || null,
    [activeCredits, creditId]
  );

  const eligibleOpenRecords = useMemo(() => {
    if (!selectedCredit) {
      return records.filter(r => r.status !== 'Paid' && (Number(r.remaining_amount) || 0) > 0);
    }
    const normClient = selectedCredit.client_id.trim().toUpperCase();
    const clientOpen = records.filter(
      r =>
        r.client_id.trim().toUpperCase() === normClient &&
        r.status !== 'Paid' &&
        (Number(r.remaining_amount) || 0) > 0
    );
    return clientOpen.length > 0
      ? clientOpen
      : records.filter(r => r.status !== 'Paid' && (Number(r.remaining_amount) || 0) > 0);
  }, [records, selectedCredit]);

  const selectedTargetRecord = useMemo(
    () => eligibleOpenRecords.find(r => r.id === targetRecordId) || null,
    [eligibleOpenRecords, targetRecordId]
  );

  const maxAllocatable = useMemo(() => {
    if (!selectedCredit || !selectedTargetRecord) return 0;
    return Math.min(
      Number(selectedCredit.available_credit) || 0,
      Number(selectedTargetRecord.remaining_amount) || 0
    );
  }, [selectedCredit, selectedTargetRecord]);

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientId.trim() || !selectedClientName.trim()) {
      setFeedback({ type: 'error', message: 'Client ID and Client Name are required.' });
      return;
    }
    const amt = Number(depositAmount) || 0;
    if (amt <= 0) {
      setFeedback({ type: 'error', message: 'Advance amount must be greater than ₹0.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    const res = await addStandaloneAdvanceCredit({
      clientId: selectedClientId.trim(),
      clientName: selectedClientName.trim(),
      amount: amt,
      paymentDate,
      paymentMethod,
      referenceNo,
      notes: depositNotes,
    });
    setSubmitting(false);

    if (res.success) {
      setFeedback({
        type: 'success',
        message: `Added ${formatINR(amt)} to Available Advance Credit for ${selectedClientName}.`,
      });
      setTimeout(() => onClose(), 1000);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to add advance credit.' });
    }
  };

  const handleAllocateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditId || !targetRecordId) {
      setFeedback({ type: 'error', message: 'Select both an advance credit pool and an open Cart Due record.' });
      return;
    }
    const amt = Number(allocAmount) || 0;
    if (amt <= 0) {
      setFeedback({ type: 'error', message: 'Allocation amount must be positive.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    const res = await allocateAdvanceCredit({
      creditId,
      recordId: targetRecordId,
      amount: amt,
      notes: allocNotes,
    });
    setSubmitting(false);

    if (res.success) {
      setFeedback({
        type: 'success',
        message: `Allocated ${formatINR(amt)} from Available Advance Credit (cash receipt not double-counted).`,
      });
      setTimeout(() => onClose(), 1000);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to allocate advance credit.' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Cart Due Advance Credit Manager
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Receive advance deposits or manually allocate existing credit to due records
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

        {/* Mode Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => {
                setMode('deposit');
                setFeedback(null);
              }}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                mode === 'deposit'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              + Add Advance Deposit
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('allocate');
                setFeedback(null);
              }}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 ${
                mode === 'allocate'
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Allocate Credit ({activeCredits.length})</span>
            </button>
          </div>
        </div>

        {mode === 'deposit' ? (
          <form onSubmit={handleDepositSubmit} className="p-5 space-y-3.5">
            {clientProfiles.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Quick Pick Existing Cart Client
                </label>
                <input
                  type="text"
                  value={clientSearch}
                  onChange={e => setClientSearch(e.target.value)}
                  placeholder="Search existing Cart Due client by name or ID..."
                  className="w-full px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none"
                />
                {clientSearch.trim() && (
                  <div className="mt-1 max-h-28 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredClients.map(c => (
                      <button
                        type="button"
                        key={c.clientId}
                        onClick={() => {
                          setSelectedClientId(c.clientId);
                          setSelectedClientName(c.clientName);
                          setClientSearch('');
                        }}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center justify-between"
                      >
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {c.clientName}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">ID: {c.clientId}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Client ID (TEXT) *
                </label>
                <input
                  type="text"
                  value={selectedClientId}
                  onChange={e => setSelectedClientId(e.target.value)}
                  required
                  placeholder="e.g. 00452"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Client Name *
                </label>
                <input
                  type="text"
                  value={selectedClientName}
                  onChange={e => setSelectedClientName(e.target.value)}
                  required
                  placeholder="Client full name"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Advance Deposit (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={depositAmount}
                  onChange={e => setDepositAmount(e.target.value)}
                  required
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono font-bold rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Date *
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={e => setPaymentDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={e => setPaymentMethod(e.target.value as PaymentMode)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {PAYMENT_MODES.map(m => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Reference No.
                </label>
                <input
                  type="text"
                  value={referenceNo}
                  onChange={e => setReferenceNo(e.target.value)}
                  placeholder="UPI / Receipt ref"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Notes
              </label>
              <input
                type="text"
                value={depositNotes}
                onChange={e => setDepositNotes(e.target.value)}
                placeholder="Advance deposit remarks"
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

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
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
              >
                {submitting ? 'Saving...' : 'Save Advance Deposit'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleAllocateSubmit} className="p-5 space-y-3.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                1. Client Available Advance Credit *
              </label>
              <select
                value={creditId}
                onChange={e => {
                  setCreditId(e.target.value);
                  setTargetRecordId('');
                  setAllocAmount('');
                }}
                required
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="">-- Select Client Credit Pool --</option>
                {activeCredits.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.client_name} (ID: {c.client_id}) · Available: {formatINR(c.available_credit)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                2. Target Open Cart Due Record *
              </label>
              <select
                value={targetRecordId}
                onChange={e => {
                  const recId = e.target.value;
                  setTargetRecordId(recId);
                  const foundRec = eligibleOpenRecords.find(r => r.id === recId);
                  if (foundRec && selectedCredit) {
                    const m = Math.min(
                      Number(selectedCredit.available_credit) || 0,
                      Number(foundRec.remaining_amount) || 0
                    );
                    setAllocAmount(String(Math.round(m * 100) / 100));
                  }
                }}
                required
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="">-- Select Cart Due Record to Settle --</option>
                {eligibleOpenRecords.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.client_name} ({r.client_id}) · {formatDate(r.record_date)} · {r.provider_name} · Rem:{' '}
                    {formatINR(r.remaining_amount)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  3. Amount to Allocate (₹) *
                </label>
                {maxAllocatable > 0 && (
                  <button
                    type="button"
                    onClick={() => setAllocAmount(String(maxAllocatable))}
                    className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Max: {formatINR(maxAllocatable)}
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={maxAllocatable > 0 ? maxAllocatable : undefined}
                value={allocAmount}
                onChange={e => setAllocAmount(e.target.value)}
                required
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono font-bold rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Reduces both the record&apos;s Remaining Due and Available Advance Credit without duplicating cash received.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Allocation Notes
              </label>
              <input
                type="text"
                value={allocNotes}
                onChange={e => setAllocNotes(e.target.value)}
                placeholder="e.g. Adjusted against advance balance"
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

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
                disabled={submitting || activeCredits.length === 0}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg"
              >
                {submitting ? 'Allocating...' : 'Confirm Allocation'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
