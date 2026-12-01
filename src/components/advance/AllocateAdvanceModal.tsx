import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Wallet,
} from 'lucide-react';
import { useGlobalAdvance, normalizeClientId } from '../../context/GlobalAdvanceContext';
import { useDues } from '../../context/DuesContext';
import { useCartDue } from '../../context/CartDueContext';
import { formatDate, formatINR } from '../../utils/formatters';

interface AllocateAdvanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  clientId?: string;
  clientName?: string;
  preselectedTxId?: string;
}

interface CreditSourceOption {
  kind: 'GLOBAL_TX' | 'LEGACY_CART';
  id: string;
  clientId: string;
  clientName: string;
  availableAmount: number;
  label: string;
}

interface TargetRecordOption {
  module: 'INVOICE_DUES' | 'CART_DUE';
  id: string;
  clientId: string;
  refLabel: string;
  subLabel: string;
  dueDate: string;
  openAmount: number;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const AllocateAdvanceModal: React.FC<AllocateAdvanceModalProps> = ({
  isOpen,
  onClose,
  clientId = '',
  clientName = '',
  preselectedTxId = '',
}) => {
  const {
    transactions,
    manualAllocateAdvance,
    schemaReady,
  } = useGlobalAdvance();
  const { invoices } = useDues();
  const {
    records: cartRecords,
    advanceCredits: legacyCartCredits,
    allocateAdvanceCredit: allocateLegacyCartCredit,
  } = useCartDue();

  const [selectedSourceKey, setSelectedSourceKey] = useState('');
  const [selectedTargetKey, setSelectedTargetKey] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmedPreview, setConfirmedPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const scopedClientIdUpper = normalizeClientId(clientId).toUpperCase();

  // Build eligible credit sources (Global Advance TXs + legacy Cart Due credits if present)
  const creditSources = useMemo<CreditSourceOption[]>(() => {
    const globalOpts: CreditSourceOption[] = transactions
      .filter(tx => {
        if (tx.status === 'Reversed' || tx.available_amount <= 0) return false;
        if (scopedClientIdUpper) {
          return normalizeClientId(tx.client_id).toUpperCase() === scopedClientIdUpper;
        }
        return true;
      })
      .map(tx => ({
        kind: 'GLOBAL_TX',
        id: tx.id,
        clientId: normalizeClientId(tx.client_id),
        clientName: tx.client_name,
        availableAmount: round2(tx.available_amount),
        label: `${tx.client_name} (${tx.client_id}) · ${formatDate(tx.advance_date)} ${
          tx.advance_reference ? `[${tx.advance_reference}]` : ''
        } · Avail: ${formatINR(tx.available_amount)}`,
      }));

    const legacyOpts: CreditSourceOption[] = legacyCartCredits
      .filter(c => {
        if (c.available_credit <= 0) return false;
        if (scopedClientIdUpper) {
          return normalizeClientId(c.client_id).toUpperCase() === scopedClientIdUpper;
        }
        return true;
      })
      .map(c => ({
        kind: 'LEGACY_CART',
        id: c.id,
        clientId: normalizeClientId(c.client_id),
        clientName: c.client_name,
        availableAmount: round2(c.available_credit),
        label: `[Cart Credit] ${c.client_name} (${c.client_id}) · Avail: ${formatINR(c.available_credit)}`,
      }));

    return [...globalOpts, ...legacyOpts];
  }, [transactions, legacyCartCredits, scopedClientIdUpper]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccessMsg(null);
    setNotes('');
    setConfirmedPreview(false);
    idempotencyKeyRef.current = crypto.randomUUID();

    if (preselectedTxId) {
      const key = `GLOBAL_TX:${preselectedTxId}`;
      if (creditSources.some(s => `${s.kind}:${s.id}` === key)) {
        setSelectedSourceKey(key);
        return;
      }
    }
    if (creditSources.length > 0) {
      setSelectedSourceKey(`${creditSources[0].kind}:${creditSources[0].id}`);
    } else {
      setSelectedSourceKey('');
    }
  }, [isOpen, preselectedTxId, creditSources]);

  const activeSource = useMemo(() => {
    return creditSources.find(s => `${s.kind}:${s.id}` === selectedSourceKey) || null;
  }, [creditSources, selectedSourceKey]);

  // Eligible open targets for the active source's client ID (or scoped clientId)
  const targetOptions = useMemo<TargetRecordOption[]>(() => {
    const targetClientUpper = activeSource
      ? activeSource.clientId.toUpperCase()
      : scopedClientIdUpper;
    if (!targetClientUpper) return [];

    const invTargets: TargetRecordOption[] =
      activeSource?.kind === 'LEGACY_CART'
        ? []
        : invoices
            .filter(
              inv =>
                normalizeClientId(inv.client_id).toUpperCase() === targetClientUpper &&
                Number(inv.balance) > 0
            )
            .map(inv => ({
              module: 'INVOICE_DUES',
              id: inv.id,
              clientId: normalizeClientId(inv.client_id),
              refLabel: inv.invoice_no || inv.id.slice(0, 8),
              subLabel: inv.clinic_name || 'Clinic',
              dueDate: inv.date || '',
              openAmount: round2(Number(inv.balance) || 0),
            }));

    const cartTargets: TargetRecordOption[] = cartRecords
      .filter(
        rec =>
          normalizeClientId(rec.client_id).toUpperCase() === targetClientUpper &&
          Number(rec.remaining_amount) > 0
      )
      .map(rec => ({
        module: 'CART_DUE',
        id: rec.id,
        clientId: normalizeClientId(rec.client_id),
        refLabel: rec.provider_name || 'Cart Due',
        subLabel: rec.sr_no ? `Sr #${rec.sr_no}` : 'Cart Record',
        dueDate: rec.record_date || '',
        openAmount: round2(Number(rec.remaining_amount) || 0),
      }));

    return [...invTargets, ...cartTargets].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [activeSource, scopedClientIdUpper, invoices, cartRecords]);

  useEffect(() => {
    if (targetOptions.length === 0) {
      setSelectedTargetKey('');
      setAmount('');
      return;
    }
    const stillValid = targetOptions.some(t => `${t.module}:${t.id}` === selectedTargetKey);
    const chosen = stillValid
      ? targetOptions.find(t => `${t.module}:${t.id}` === selectedTargetKey)!
      : targetOptions[0];
    if (!stillValid) {
      setSelectedTargetKey(`${chosen.module}:${chosen.id}`);
    }
    if (activeSource) {
      const defaultAmt = round2(Math.min(activeSource.availableAmount, chosen.openAmount));
      setAmount(defaultAmt > 0 ? String(defaultAmt) : '');
    }
  }, [targetOptions, activeSource]);

  const activeTarget = useMemo(() => {
    return targetOptions.find(t => `${t.module}:${t.id}` === selectedTargetKey) || null;
  }, [targetOptions, selectedTargetKey]);

  if (!isOpen) return null;

  const numericAmount = round2(parseFloat(amount) || 0);
  const maxAllowed =
    activeSource && activeTarget
      ? round2(Math.min(activeSource.availableAmount, activeTarget.openAmount))
      : 0;
  const amountValid = numericAmount > 0 && numericAmount <= maxAllowed;

  const creditAfter = activeSource ? round2(activeSource.availableAmount - (amountValid ? numericAmount : 0)) : 0;
  const targetDueAfter = activeTarget ? round2(activeTarget.openAmount - (amountValid ? numericAmount : 0)) : 0;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!activeSource) {
      setError('Select a valid Available Advance Credit source.');
      return;
    }
    if (!activeTarget) {
      setError('Select an eligible open due record.');
      return;
    }
    if (!amountValid) {
      setError(`Allocation amount must be between ₹0.01 and ${formatINR(maxAllowed)}.`);
      return;
    }
    if (!confirmedPreview) {
      setError('Please check the confirmation box to proceed with manual allocation.');
      return;
    }

    setSubmitting(true);
    let res: { success: boolean; error?: string };

    if (activeSource.kind === 'GLOBAL_TX') {
      res = await manualAllocateAdvance({
        advanceTransactionId: activeSource.id,
        targetModule: activeTarget.module,
        targetRecordId: activeTarget.id,
        amount: numericAmount,
        notes: notes.trim() || undefined,
        idempotencyKey: idempotencyKeyRef.current,
      });
    } else {
      res = await allocateLegacyCartCredit(
        activeSource.id,
        activeTarget.id,
        numericAmount,
        notes.trim() || undefined,
        idempotencyKeyRef.current
      );
    }
    setSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Failed to allocate available advance credit.');
      return;
    }

    idempotencyKeyRef.current = crypto.randomUUID();
    setSuccessMsg(
      `Allocated ${formatINR(numericAmount)} to ${
        activeTarget.module === 'INVOICE_DUES' ? 'Invoice' : 'Cart Due'
      } ${activeTarget.refLabel}.`
    );
    setTimeout(() => {
      onClose();
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>Allocate Available Advance Credit</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {clientId
                ? `${clientName} (${clientId}) · Manual allocation with before/after verification`
                : 'Select client advance credit and apply manually to an open due'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleConfirm} className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {!schemaReady && activeSource?.kind === 'GLOBAL_TX' && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Global Advance SQL must be installed before allocating Global Advance transactions.</span>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {creditSources.length === 0 ? (
            <div className="p-6 text-center text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
              No Available Advance Credit found{clientId ? ` for Client ID ${clientId}` : ''}.
            </div>
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  1. Source Available Advance Credit *
                </label>
                <select
                  required
                  value={selectedSourceKey}
                  onChange={e => {
                    setSelectedSourceKey(e.target.value);
                    setConfirmedPreview(false);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-medium"
                >
                  {creditSources.map(src => (
                    <option key={`${src.kind}:${src.id}`} value={`${src.kind}:${src.id}`}>
                      {src.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  2. Eligible Open Due Record ({targetOptions.length} found) *
                </label>
                {targetOptions.length === 0 ? (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-500 italic">
                    No open dues found for Client ID <strong className="font-mono">{activeSource?.clientId}</strong>. Credit remains safely stored until a due is selected.
                  </div>
                ) : (
                  <select
                    required
                    value={selectedTargetKey}
                    onChange={e => {
                      const nextKey = e.target.value;
                      setSelectedTargetKey(nextKey);
                      setConfirmedPreview(false);
                      const chosen = targetOptions.find(t => `${t.module}:${t.id}` === nextKey);
                      if (chosen && activeSource) {
                        setAmount(String(round2(Math.min(activeSource.availableAmount, chosen.openAmount))));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-medium"
                  >
                    {targetOptions.map(t => (
                      <option key={`${t.module}:${t.id}`} value={`${t.module}:${t.id}`}>
                        [{t.module === 'INVOICE_DUES' ? 'Invoice' : 'Cart Due'}] {t.refLabel} ({t.subLabel}) · {formatDate(t.dueDate)} · Open: {formatINR(t.openAmount)}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {activeSource && activeTarget && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        3. Amount to Allocate (Max {formatINR(maxAllowed)}) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={maxAllowed}
                        required
                        value={amount}
                        onChange={e => setAmount(e.target.value)}
                        className="w-full px-3 py-2 font-mono font-bold text-sm rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Allocation Notes (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Manual adjustment per client request"
                        value={notes}
                        onChange={e => setNotes(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {/* Live Before / After Impact Preview */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Before &amp; After Allocation Preview
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] text-slate-400 font-semibold">
                          {activeTarget.module === 'INVOICE_DUES' ? 'Invoice Balance' : 'Cart Due Balance'}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 font-mono font-bold tabular-nums">
                          <span className="text-slate-500">{formatINR(activeTarget.openAmount)}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className={targetDueAfter === 0 ? 'text-emerald-600' : 'text-blue-600'}>
                            {formatINR(targetDueAfter)}
                          </span>
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] text-slate-400 font-semibold">Available Advance Credit</div>
                        <div className="flex items-center gap-1.5 mt-1 font-mono font-bold tabular-nums">
                          <span className="text-purple-600">{formatINR(activeSource.availableAmount)}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className="text-purple-700 dark:text-purple-300">{formatINR(creditAfter)}</span>
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 pt-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmedPreview}
                        onChange={e => setConfirmedPreview(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        I confirm allocating {formatINR(amountValid ? numericAmount : 0)} to {activeTarget.refLabel}
                      </span>
                    </label>
                  </div>
                </>
              )}
            </>
          )}

          {/* Footer */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-slate-600 dark:text-slate-400 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !activeSource || !activeTarget || !amountValid || !confirmedPreview}
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{submitting ? 'Allocating...' : 'Confirm Allocation'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
