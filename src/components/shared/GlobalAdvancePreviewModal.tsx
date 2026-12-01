import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Wallet,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  ShieldAlert,
  Info,
} from 'lucide-react';
import {
  ClientAdvanceTransaction,
  ManualTargetAllocationInput,
} from '../../types';
import { useDues } from '../../context/DuesContext';
import { useCartDue } from '../../context/CartDueContext';
import { useGlobalAdvance } from '../../context/GlobalAdvanceContext';
import {
  getOrderedEligibleCandidates,
  round2,
} from '../../services/globalAdvanceEngine';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface GlobalAdvancePreviewModalProps {
  mode: 'receive' | 'allocate';
  initialClientId?: string;
  initialClientName?: string;
  existingTransaction?: ClientAdvanceTransaction;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

export const GlobalAdvancePreviewModal: React.FC<GlobalAdvancePreviewModalProps> = ({
  mode,
  initialClientId = '',
  initialClientName = '',
  existingTransaction,
  onClose,
  onSuccess,
}) => {
  const { invoices } = useDues();
  const { records: cartRecords } = useCartDue();
  const { previewAdvance, receiveAndAllocateAdvance, allocateExistingAdvance } = useGlobalAdvance();

  const [clientId, setClientId] = useState(
    mode === 'allocate' && existingTransaction ? existingTransaction.client_id : initialClientId
  );
  const [clientName, setClientName] = useState(
    mode === 'allocate' && existingTransaction ? existingTransaction.client_name : initialClientName
  );
  const [amountStr, setAmountStr] = useState(
    mode === 'allocate' && existingTransaction ? String(existingTransaction.available_amount) : ''
  );
  const [advanceDate, setAdvanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [autoAllocate, setAutoAllocate] = useState(true);
  const [allocationStrategy, setAllocationStrategy] = useState<'auto' | 'manual'>('auto');
  const [manualAmounts, setManualAmounts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const existingAvailableCredit = useMemo(
    () => (existingTransaction ? round2(Number(existingTransaction.available_amount) || 0) : 0),
    [existingTransaction]
  );

  const numericAmount = useMemo(() => {
    const val = parseFloat(amountStr);
    return isNaN(val) ? 0 : Math.max(0, round2(val));
  }, [amountStr]);

  const cappedAllocateAmount = useMemo(() => {
    if (mode !== 'allocate' || !existingTransaction) return numericAmount;
    return Math.min(numericAmount, existingAvailableCredit);
  }, [mode, existingTransaction, numericAmount, existingAvailableCredit]);

  const eligibleCandidates = useMemo(() => {
    if (!clientId.trim()) return [];
    return getOrderedEligibleCandidates({
      clientId,
      invoices,
      cartRecords,
    });
  }, [clientId, invoices, cartRecords]);

  const isManualMode = mode === 'allocate' && allocationStrategy === 'manual' && !!existingTransaction;

  const manualSelections = useMemo(() => {
    const rows = eligibleCandidates.map(c => {
      const key = `${c.module}:${c.id}`;
      const raw = manualAmounts[key] ?? '';
      const parsed = parseFloat(raw);
      const val = isNaN(parsed) ? 0 : Math.max(0, round2(parsed));
      const exceedsRecord = val > c.currentOutstanding;
      return {
        candidate: c,
        key,
        raw,
        amount: val,
        selected: val > 0,
        exceedsRecord,
      };
    });

    const totalManual = round2(rows.reduce((s, r) => s + r.amount, 0));
    const invManual = round2(
      rows
        .filter(r => r.candidate.module === 'INVOICE_DUES')
        .reduce((s, r) => s + r.amount, 0)
    );
    const cartManual = round2(
      rows
        .filter(r => r.candidate.module === 'CART_DUE')
        .reduce((s, r) => s + r.amount, 0)
    );
    const exceedsCredit = totalManual > existingAvailableCredit;
    const hasLineError = rows.some(r => r.exceedsRecord) || exceedsCredit;

    return {
      rows,
      totalManual,
      invManual,
      cartManual,
      exceedsCredit,
      hasLineError,
      remainingCreditAfterManual: round2(Math.max(0, existingAvailableCredit - totalManual)),
    };
  }, [eligibleCandidates, manualAmounts, existingAvailableCredit]);

  const preview = useMemo(() => {
    return previewAdvance({
      clientId,
      clientName,
      advanceAmount:
        mode === 'allocate'
          ? isManualMode
            ? existingAvailableCredit
            : cappedAllocateAmount
          : numericAmount,
      advanceDate,
      referenceNo: mode === 'receive' ? referenceNo : undefined,
      idempotencyKey: mode === 'receive' ? idempotencyKeyRef.current : undefined,
    });
  }, [
    previewAdvance,
    clientId,
    clientName,
    mode,
    isManualMode,
    existingAvailableCredit,
    cappedAllocateAmount,
    numericAmount,
    advanceDate,
    referenceNo,
  ]);

  const effectiveInvAlloc = isManualMode
    ? manualSelections.invManual
    : autoAllocate || mode === 'allocate'
    ? preview.proposedInvoiceAllocation
    : 0;
  const effectiveCartAlloc = isManualMode
    ? manualSelections.cartManual
    : autoAllocate || mode === 'allocate'
    ? preview.proposedCartDueAllocation
    : 0;
  const effectiveTotalAlloc = round2(effectiveInvAlloc + effectiveCartAlloc);
  const effectiveRemainingDue = round2(Math.max(0, preview.combinedOutstanding - effectiveTotalAlloc));
  const effectiveRemainingCredit = isManualMode
    ? manualSelections.remainingCreditAfterManual
    : autoAllocate || mode === 'allocate'
    ? preview.excessAvailableAdvanceCredit
    : preview.advanceAmount;

  const toggleManualRow = (candidateKey: string, maxDue: number) => {
    setErrorMsg(null);
    const currentParsed = parseFloat(manualAmounts[candidateKey] ?? '');
    const currentVal = isNaN(currentParsed) ? 0 : Math.max(0, round2(currentParsed));

    if (currentVal > 0) {
      setManualAmounts(prev => {
        const next = { ...prev };
        delete next[candidateKey];
        return next;
      });
      return;
    }

    const otherAllocated = round2(
      Object.entries(manualAmounts).reduce((sum, [k, v]) => {
        if (k === candidateKey) return sum;
        const n = parseFloat(v);
        return sum + (isNaN(n) ? 0 : Math.max(0, round2(n)));
      }, 0)
    );
    const remainingBudget = round2(Math.max(0, existingAvailableCredit - otherAllocated));
    const fillAmount = round2(Math.min(maxDue, remainingBudget));
    if (fillAmount <= 0) {
      setErrorMsg('No remaining available credit left to assign to another record.');
      return;
    }
    setManualAmounts(prev => ({
      ...prev,
      [candidateKey]: String(fillAmount),
    }));
  };

  const handleManualInputChange = (candidateKey: string, val: string) => {
    setErrorMsg(null);
    if (val === '') {
      setManualAmounts(prev => {
        const next = { ...prev };
        delete next[candidateKey];
        return next;
      });
      return;
    }
    setManualAmounts(prev => ({
      ...prev,
      [candidateKey]: val,
    }));
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'receive') {
      if (numericAmount <= 0) {
        setErrorMsg('Advance amount must be greater than zero.');
        return;
      }
      if (preview.duplicateDetected) {
        setErrorMsg(preview.duplicateReason || 'Duplicate advance transaction blocked.');
        return;
      }

      setSubmitting(true);
      const res = await receiveAndAllocateAdvance({
        clientId,
        clientName,
        amount: numericAmount,
        advanceDate,
        paymentMode,
        referenceNo: referenceNo.trim() || null,
        notes: notes.trim() || null,
        sourceModule: 'MANUAL',
        idempotencyKey: idempotencyKeyRef.current,
        autoAllocate,
      });
      setSubmitting(false);

      if (!res.success) {
        setErrorMsg(res.error || 'Failed to record global advance.');
        return;
      }

      const summaryMsg = res.reviewRequired
        ? `Advance of ${formatCurrency(numericAmount)} saved under Manual Review Queue (${res.reviewReason}).`
        : res.duplicate
        ? res.duplicateReason || 'Duplicate submission prevented.'
        : `Advance ${formatCurrency(numericAmount)} processed: ${formatCurrency(res.invoiceAllocated || 0)} to Invoice Dues, ${formatCurrency(res.cartAllocated || 0)} to Cart Due.`;

      if (onSuccess) onSuccess(summaryMsg);
      onClose();
    } else if (existingTransaction) {
      if (preview.combinedOutstanding <= 0) {
        setErrorMsg('This client has no open Invoice Dues or Cart Due balances to allocate against.');
        return;
      }

      if (isManualMode) {
        if (manualSelections.totalManual <= 0) {
          setErrorMsg('Select at least one Invoice or Cart Due record with an allocation amount greater than zero.');
          return;
        }
        if (manualSelections.exceedsCredit) {
          setErrorMsg(
            `Total selected allocation (${formatCurrency(manualSelections.totalManual)}) exceeds available advance credit (${formatCurrency(existingAvailableCredit)}).`
          );
          return;
        }
        const badRow = manualSelections.rows.find(r => r.exceedsRecord);
        if (badRow) {
          setErrorMsg(
            `Allocation for ${badRow.candidate.refNo} (${formatCurrency(badRow.amount)}) exceeds its remaining balance (${formatCurrency(badRow.candidate.currentOutstanding)}).`
          );
          return;
        }

        const targets: ManualTargetAllocationInput[] = manualSelections.rows
          .filter(r => r.amount > 0)
          .map(r => ({
            module: r.candidate.module,
            recordId: r.candidate.id,
            amount: r.amount,
          }));

        setSubmitting(true);
        const res = await allocateExistingAdvance({
          transactionId: existingTransaction.id,
          maxAmount: manualSelections.totalManual,
          notes: notes.trim() || undefined,
          idempotencyKey: idempotencyKeyRef.current,
          targetAllocations: targets,
        });
        setSubmitting(false);

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to allocate selected advance records.');
          return;
        }

        if (onSuccess) {
          onSuccess(
            `Manually allocated ${formatCurrency(res.allocatedTotal || manualSelections.totalManual)} across ${targets.length} selected record(s). Unused credit (${formatCurrency(manualSelections.remainingCreditAfterManual)}) remains available.`
          );
        }
        onClose();
        return;
      }

      if (cappedAllocateAmount <= 0) {
        setErrorMsg('Allocation amount must be greater than zero.');
        return;
      }

      setSubmitting(true);
      const res = await allocateExistingAdvance({
        transactionId: existingTransaction.id,
        maxAmount: cappedAllocateAmount,
        notes: notes.trim() || undefined,
        idempotencyKey: idempotencyKeyRef.current,
      });
      setSubmitting(false);

      if (!res.success) {
        setErrorMsg(res.error || 'Failed to allocate available advance.');
        return;
      }

      if (onSuccess) {
        onSuccess(`Allocated ${formatCurrency(res.allocatedTotal || 0)} across open Invoice Dues & Cart Due.`);
      }
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {mode === 'receive'
                  ? 'Receive & Allocate Global Client Advance'
                  : 'Allocate Available Advance Credit Across Modules'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {mode === 'allocate'
                  ? 'Choose Oldest-First Automatic or Manual Record Selection across Invoice Dues & Cart Due'
                  : 'Evaluates combined Invoice Dues + Cart Due outstanding oldest-first by Client ID'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Input Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Client ID (TEXT, Preserves Leading Zeros)
              </label>
              <input
                type="text"
                value={clientId}
                disabled={mode === 'allocate'}
                onChange={e => setClientId(e.target.value)}
                placeholder="e.g. 001082 or NGO-00042"
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Client Name
              </label>
              <input
                type="text"
                value={clientName}
                disabled={mode === 'allocate'}
                onChange={e => setClientName(e.target.value)}
                placeholder="e.g. Aarav Mehta"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {mode === 'receive'
                  ? 'Advance Amount (₹) *'
                  : isManualMode
                  ? `Selected Total (Max ${formatCurrency(existingAvailableCredit)})`
                  : `Amount to Allocate (Max ${formatCurrency(existingAvailableCredit)}) *`}
              </label>
              {isManualMode ? (
                <div className="w-full px-3 py-2 font-mono font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatCurrency(manualSelections.totalManual)}
                </div>
              ) : (
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={mode === 'allocate' && existingTransaction ? existingAvailableCredit : undefined}
                  required
                  value={amountStr}
                  onChange={e => setAmountStr(e.target.value)}
                  placeholder="e.g. 10000"
                  className="w-full px-3 py-2 font-mono font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              )}
            </div>
          </div>

          {mode === 'allocate' && existingTransaction && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Allocation Strategy
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Available Credit on Receipt {existingTransaction.reference_no || existingTransaction.advance_date}:{' '}
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                    {formatCurrency(existingAvailableCredit)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setAllocationStrategy('auto')}
                  className={`px-3 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    allocationStrategy === 'auto'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Oldest-First Auto
                </button>
                <button
                  type="button"
                  onClick={() => setAllocationStrategy('manual')}
                  className={`px-3 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    allocationStrategy === 'manual'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Manual Record Selection
                </button>
              </div>
            </div>
          )}

          {mode === 'receive' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Advance Date
                </label>
                <input
                  type="date"
                  value={advanceDate}
                  onChange={e => setAdvanceDate(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Mode
                </label>
                <select
                  value={paymentMode}
                  onChange={e => setPaymentMode(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Credit Card">Credit Card</option>
                  <option value="Debit Card">Debit Card</option>
                  <option value="NetBanking">NetBanking</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Advance Reference
                </label>
                <input
                  type="text"
                  value={referenceNo}
                  onChange={e => setReferenceNo(e.target.value)}
                  placeholder="Optional UTR / Ref #"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Allocation Mode
                </label>
                <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoAllocate}
                    onChange={e => setAutoAllocate(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium">Auto-allocate oldest first</span>
                </label>
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Optional audit note"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          {/* Review / Ambiguity / Duplicate Banners */}
          {preview.reviewRequired && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">
                  {preview.reviewReason === 'AMBIGUOUS_CLIENT_ID'
                    ? 'Ambiguous Client ID — Auto-Allocation Blocked'
                    : 'Missing or Invalid Client ID — Auto-Allocation Blocked'}
                </div>
                <p className="text-[11px]">
                  {preview.reviewReason === 'AMBIGUOUS_CLIENT_ID'
                    ? `Client ID "${preview.clientId}" matches conflicting names (${(preview.conflictingNames || []).join(' vs ')}). Confirming saves this advance under Manual Review until verified.`
                    : 'A verified Client ID (TEXT) is required for automatic cross-module matching. Never matched by name alone. Confirming places this advance into Manual Review.'}
                </p>
              </div>
            </div>
          )}

          {preview.duplicateDetected && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Duplicate Advance Reference Blocked</div>
                <p className="text-[11px]">{preview.duplicateReason}</p>
              </div>
            </div>
          )}

          {/* Mandatory Combined Allocation Preview Summary */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-white dark:bg-slate-900/60">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {isManualMode ? 'Manual Allocation Breakdown' : 'Pre-Confirmation Combined Allocation Preview'}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                ID: {preview.clientId || 'MISSING'} · {preview.clientName}
              </span>
            </div>

            <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Invoice Outstanding</div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(preview.invoiceOutstanding)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Cart Due Outstanding</div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(preview.cartDueOutstanding)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Combined Outstanding</div>
                <div className="text-sm font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
                  {formatCurrency(preview.combinedOutstanding)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">
                  {mode === 'allocate' ? 'Available Credit Pool' : 'Advance Amount'}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(mode === 'allocate' ? existingAvailableCredit : preview.advanceAmount)}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Proposed Invoice Alloc.</div>
                <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(effectiveInvAlloc)}
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Proposed Cart Due Alloc.</div>
                <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(effectiveCartAlloc)}
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Remaining Outstanding</div>
                <div className="text-sm font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
                  {formatCurrency(effectiveRemainingDue)}
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Remaining Avail. Credit</div>
                <div className="text-sm font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                  {formatCurrency(effectiveRemainingCredit)}
                </div>
              </div>
            </div>

            {/* Manual Record Selection Table */}
            {isManualMode ? (
              <div className="border-t border-slate-200 dark:border-slate-700">
                <div className="px-4 py-2 bg-slate-100/80 dark:bg-slate-800/80 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Select records &amp; enter deduction amounts (unallocated balance stays in Available Advance Credit)
                  </span>
                  {Object.keys(manualAmounts).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setManualAmounts({})}
                      className="font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Clear Selection
                    </button>
                  )}
                </div>
                {manualSelections.rows.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 text-[11px]">
                    No open Invoice Dues or Cart Due records found for Client {clientId}.
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-1.5 px-3 w-8">Pick</th>
                          <th className="py-1.5 px-3">Date</th>
                          <th className="py-1.5 px-3">Module</th>
                          <th className="py-1.5 px-3">Ref / Clinic</th>
                          <th className="py-1.5 px-3 text-right">Due Balance</th>
                          <th className="py-1.5 px-3 text-right w-36">Deduct (₹)</th>
                          <th className="py-1.5 px-3 text-right">After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700/70 bg-white dark:bg-slate-900">
                        {manualSelections.rows.map(({ candidate, key, raw, amount, selected, exceedsRecord }) => {
                          const after = round2(Math.max(0, candidate.currentOutstanding - amount));
                          return (
                            <tr
                              key={key}
                              className={selected ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}
                            >
                              <td className="py-2 px-3">
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => toggleManualRow(key, candidate.currentOutstanding)}
                                  className="rounded border-slate-300 cursor-pointer"
                                />
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                                {formatDate(candidate.recordDate)}
                              </td>
                              <td className="py-2 px-3 font-semibold whitespace-nowrap">
                                <span
                                  className={
                                    candidate.module === 'INVOICE_DUES'
                                      ? 'text-blue-600 dark:text-blue-400'
                                      : 'text-indigo-600 dark:text-indigo-400'
                                  }
                                >
                                  {candidate.module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due'}
                                </span>
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-mono text-slate-800 dark:text-slate-200">
                                  {candidate.refNo}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate max-w-[160px]">
                                  {candidate.clinicOrProvider}
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                                {formatCurrency(candidate.currentOutstanding)}
                              </td>
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max={candidate.currentOutstanding}
                                  value={raw}
                                  onChange={e => handleManualInputChange(key, e.target.value)}
                                  placeholder="0.00"
                                  className={`w-28 px-2 py-1 text-right font-mono tabular-nums rounded border bg-white dark:bg-slate-800 ${
                                    exceedsRecord
                                      ? 'border-rose-500 text-rose-600'
                                      : 'border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                {formatCurrency(after)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {manualSelections.hasLineError && (
                  <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/40 border-t border-rose-200 dark:border-rose-900 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                    {manualSelections.exceedsCredit
                      ? `Total selected (${formatCurrency(manualSelections.totalManual)}) exceeds available advance credit (${formatCurrency(existingAvailableCredit)}).`
                      : 'One or more entered deduction amounts exceed the record remaining balance.'}
                  </div>
                )}
              </div>
            ) : (
              /* Itemized Oldest-First Breakdown */
              (autoAllocate || mode === 'allocate') &&
              preview.proposedLines.length > 0 && (
                <div className="border-t border-slate-200 dark:border-slate-700 max-h-48 overflow-y-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-1.5 px-3">Date</th>
                        <th className="py-1.5 px-3">Module</th>
                        <th className="py-1.5 px-3">Ref</th>
                        <th className="py-1.5 px-3 text-right">Before</th>
                        <th className="py-1.5 px-3 text-right">Allocate</th>
                        <th className="py-1.5 px-3 text-right">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700/70 bg-white dark:bg-slate-900">
                      {preview.proposedLines.map(line => (
                        <tr key={`${line.module}-${line.recordId}`}>
                          <td className="py-1.5 px-3 font-mono text-slate-500">{formatDate(line.recordDate)}</td>
                          <td className="py-1.5 px-3 font-semibold">
                            <span
                              className={
                                line.module === 'INVOICE_DUES'
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : 'text-indigo-600 dark:text-indigo-400'
                              }
                            >
                              {line.module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due'}
                            </span>
                          </td>
                          <td className="py-1.5 px-3 font-mono text-slate-700 dark:text-slate-300">{line.refNo}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            {formatCurrency(line.beforeOutstanding)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                            -{formatCurrency(line.proposedAllocation)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            {formatCurrency(line.afterOutstanding)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {!preview.reviewRequired && preview.combinedOutstanding === 0 && numericAmount > 0 && (
              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2 bg-white dark:bg-slate-900">
                <Info className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <span>
                  No open Invoice Dues or Cart Due found for Client {preview.clientId}. Full {formatCurrency(numericAmount)} will be held as Available Advance Credit for future dues.
                </span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                preview.duplicateDetected ||
                (mode === 'allocate' &&
                  (preview.combinedOutstanding <= 0 ||
                    (isManualMode
                      ? manualSelections.totalManual <= 0 || manualSelections.hasLineError
                      : preview.totalProposedAllocation <= 0)))
              }
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {mode === 'receive' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
              <span>
                {submitting
                  ? 'Executing Atomic Ledger Update...'
                  : preview.reviewRequired
                  ? 'Hold in Manual Review'
                  : mode === 'receive'
                  ? 'Confirm & Execute Global Allocation'
                  : isManualMode
                  ? 'Confirm Selected Allocations'
                  : 'Confirm Cross-Module Allocation'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

