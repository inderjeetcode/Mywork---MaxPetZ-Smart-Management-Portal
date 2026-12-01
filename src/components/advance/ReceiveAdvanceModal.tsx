import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Wallet,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { useGlobalAdvance, normalizeClientId } from '../../context/GlobalAdvanceContext';
import { useDues } from '../../context/DuesContext';
import { useCartDue } from '../../context/CartDueContext';
import { formatDate, formatINR } from '../../utils/formatters';

interface ReceiveAdvanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialClientId?: string;
  initialClientName?: string;
  sourceModule?: 'MANUAL' | 'CART_DIRECT' | 'INVOICE_DIRECT';
}

interface PreviewTarget {
  id: string;
  module: 'INVOICE_DUES' | 'CART_DUE';
  refLabel: string;
  subLabel: string;
  dueDate: string;
  createdAt: string;
  openAmount: number;
  willDeduct: number;
  remainingAfter: number;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const ReceiveAdvanceModal: React.FC<ReceiveAdvanceModalProps> = ({
  isOpen,
  onClose,
  initialClientId = '',
  initialClientName = '',
  sourceModule = 'MANUAL',
}) => {
  const {
    receiveAndAllocateAdvance,
    clientCombinedSummaries,
    schemaReady,
    syncError,
  } = useGlobalAdvance();
  const { invoices } = useDues();
  const { records: cartRecords } = useCartDue();

  const [clientId, setClientId] = useState(initialClientId);
  const [clientName, setClientName] = useState(initialClientName);
  const [amount, setAmount] = useState('');
  const [advanceDate, setAdvanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [advanceReference, setAdvanceReference] = useState('');
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [advanceNotes, setAdvanceNotes] = useState('');
  const [autoAllocate, setAutoAllocate] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    if (isOpen) {
      setClientId(initialClientId);
      setClientName(initialClientName);
      setAmount('');
      setAdvanceDate(new Date().toISOString().split('T')[0]);
      setAdvanceReference('');
      setPaymentMode('UPI');
      setAdvanceNotes('');
      setAutoAllocate(true);
      setError(null);
      setSuccessMsg(null);
      idempotencyKeyRef.current = crypto.randomUUID();
    }
  }, [isOpen, initialClientId, initialClientName]);

  // Known clients for quick selection
  const knownClients = useMemo(
    () => clientCombinedSummaries.filter(c => normalizeClientId(c.client_id).length > 0),
    [clientCombinedSummaries]
  );

  const normId = normalizeClientId(clientId);
  const normIdUpper = normId.toUpperCase();

  // Auto-fill clientName when exact Client ID matches an existing summary
  useEffect(() => {
    if (!normIdUpper) return;
    const match = knownClients.find(c => normalizeClientId(c.client_id).toUpperCase() === normIdUpper);
    if (match && (!clientName.trim() || initialClientId !== clientId)) {
      setClientName(match.client_name);
    }
  }, [normIdUpper, knownClients, initialClientId, clientId]);

  // Live open dues across BOTH Invoice Dues and Cart Due sorted oldest first
  const {
    invoiceOutstanding,
    cartOutstanding,
    combinedOutstanding,
    previewRows,
    totalWillDeduct,
    excessAvailable,
  } = useMemo(() => {
    if (!normIdUpper) {
      return {
        invoiceOutstanding: 0,
        cartOutstanding: 0,
        combinedOutstanding: 0,
        previewRows: [] as PreviewTarget[],
        totalWillDeduct: 0,
        excessAvailable: round2(parseFloat(amount) || 0),
      };
    }

    const openInvoices: PreviewTarget[] = invoices
      .filter(inv => normalizeClientId(inv.client_id).toUpperCase() === normIdUpper && Number(inv.balance) > 0)
      .map(inv => ({
        id: inv.id,
        module: 'INVOICE_DUES',
        refLabel: inv.invoice_no || inv.id.slice(0, 8),
        subLabel: inv.clinic_name || 'Clinic',
        dueDate: inv.date || (inv.created_at ? inv.created_at.slice(0, 10) : '9999-12-31'),
        createdAt: inv.created_at || '',
        openAmount: round2(Number(inv.balance) || 0),
        willDeduct: 0,
        remainingAfter: round2(Number(inv.balance) || 0),
      }));

    const openCarts: PreviewTarget[] = cartRecords
      .filter(rec => normalizeClientId(rec.client_id).toUpperCase() === normIdUpper && Number(rec.remaining_amount) > 0)
      .map(rec => ({
        id: rec.id,
        module: 'CART_DUE',
        refLabel: rec.provider_name || 'Cart Due',
        subLabel: rec.sr_no ? `Sr #${rec.sr_no}` : 'Cart Record',
        dueDate: rec.record_date || (rec.created_at ? rec.created_at.slice(0, 10) : '9999-12-31'),
        createdAt: rec.created_at || '',
        openAmount: round2(Number(rec.remaining_amount) || 0),
        willDeduct: 0,
        remainingAfter: round2(Number(rec.remaining_amount) || 0),
      }));

    const invSum = round2(openInvoices.reduce((s, r) => s + r.openAmount, 0));
    const cartSum = round2(openCarts.reduce((s, r) => s + r.openAmount, 0));
    const combinedSum = round2(invSum + cartSum);

    const combined = [...openInvoices, ...openCarts].sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
      return a.id.localeCompare(b.id);
    });

    const enteredAmt = Math.max(0, round2(parseFloat(amount) || 0));
    let remainingPool = autoAllocate ? enteredAmt : 0;

    const computed = combined.map(item => {
      if (remainingPool <= 0) return item;
      const deduct = round2(Math.min(remainingPool, item.openAmount));
      remainingPool = round2(remainingPool - deduct);
      return {
        ...item,
        willDeduct: deduct,
        remainingAfter: round2(item.openAmount - deduct),
      };
    });

    return {
      invoiceOutstanding: invSum,
      cartOutstanding: cartSum,
      combinedOutstanding: combinedSum,
      previewRows: computed,
      totalWillDeduct: round2(enteredAmt - remainingPool),
      excessAvailable: round2(autoAllocate ? remainingPool : enteredAmt),
    };
  }, [normIdUpper, invoices, cartRecords, amount, autoAllocate]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const cleanId = normalizeClientId(clientId);
    const cleanName = clientName.trim();
    const numericAmt = round2(parseFloat(amount) || 0);

    if (!cleanId) {
      setError('Client ID is required (leading zeros are preserved).');
      return;
    }
    if (!cleanName) {
      setError('Client Name is required.');
      return;
    }
    if (numericAmt <= 0) {
      setError('Advance amount must be greater than zero.');
      return;
    }

    setSubmitting(true);
    const res = await receiveAndAllocateAdvance({
      clientId: cleanId,
      clientName: cleanName,
      amount: numericAmt,
      advanceDate,
      advanceReference: advanceReference.trim() || undefined,
      paymentMode,
      advanceNotes: advanceNotes.trim() || undefined,
      sourceModule,
      idempotencyKey: idempotencyKeyRef.current,
      autoAllocate,
    });
    setSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Failed to record global advance.');
      return;
    }

    idempotencyKeyRef.current = crypto.randomUUID();
    const tx = res.transaction;
    if (tx) {
      setSuccessMsg(
        `Advance ${formatINR(tx.amount_received)} recorded. Deducted: ${formatINR(tx.total_deducted)} (Invoice: ${formatINR(tx.invoice_deducted)}, Cart: ${formatINR(tx.cart_deducted)}). Available Credit: ${formatINR(tx.available_amount)}.`
      );
    }
    setTimeout(() => {
      onClose();
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Receive Global Client Advance</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              FIFO allocation oldest-first across both Invoice Dues and Cart Due by exact Client ID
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

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {!schemaReady && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <div className="font-bold">Global Advance SQL Not Installed</div>
                <p className="text-[11px] mt-0.5">
                  {syncError || 'Open Database & Settings -> Global Advance SQL and run the migration in Supabase SQL Editor.'}
                </p>
              </div>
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

          {/* Client ID & Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Client ID (TEXT — preserves leading zeros) *
              </label>
              <input
                type="text"
                list="global-advance-client-ids"
                required
                placeholder="e.g. 00125"
                value={clientId}
                onChange={e => setClientId(e.target.value)}
                disabled={Boolean(initialClientId)}
                className="w-full px-3 py-2 font-mono font-bold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 disabled:opacity-75"
              />
              <datalist id="global-advance-client-ids">
                {knownClients.map(c => (
                  <option key={c.client_key} value={c.client_id}>
                    {c.client_name} (Combined Due: {formatINR(c.combined_current_outstanding)})
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Client Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. ABC Animal Welfare"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Client Cross-Module Exposure Strip */}
          {normIdUpper && (
            <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-[10px] text-slate-500 uppercase font-semibold block">Invoice Outstanding</span>
                <span className="font-mono font-bold text-sm text-blue-600 dark:text-blue-400 tabular-nums">
                  {formatINR(invoiceOutstanding)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase font-semibold block">Cart Outstanding</span>
                <span className="font-mono font-bold text-sm text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {formatINR(cartOutstanding)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase font-semibold block">Combined Outstanding</span>
                <span className="font-mono font-bold text-sm text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatINR(combinedOutstanding)}
                </span>
              </div>
            </div>
          )}

          {/* Amount, Date, Mode, Reference */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Advance Amount (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="e.g. 20000"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                className="w-full px-3 py-2 font-mono font-bold text-sm rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Advance Date *
              </label>
              <input
                type="date"
                required
                value={advanceDate}
                onChange={e => setAdvanceDate(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Advance Reference (Duplicate Guard)
              </label>
              <input
                type="text"
                placeholder="e.g. ADV-2026-001 / UTR Ref"
                value={advanceReference}
                onChange={e => setAdvanceReference(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={e => setPaymentMode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="UPI">UPI / QR Code</option>
                <option value="Cash">Cash</option>
                <option value="NetBanking">NetBanking / NEFT / IMPS</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Debit Card">Debit Card</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Advance Notes
            </label>
            <input
              type="text"
              placeholder="Optional remarks or client deposit instructions"
              value={advanceNotes}
              onChange={e => setAdvanceNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Auto-Allocate Toggle */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAllocate}
              onChange={e => setAutoAllocate(e.target.checked)}
              className="mt-0.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <div className="font-semibold text-indigo-950 dark:text-indigo-200">
                Auto-allocate oldest due first across Invoice Dues &amp; Cart Due
              </div>
              <p className="text-[11px] text-indigo-700 dark:text-indigo-400">
                Unchecking holds the full receipt as Available Advance Credit for manual allocation later. Excess beyond combined dues is always preserved as Available Advance Credit.
              </p>
            </div>
          </label>

          {/* Live FIFO Allocation Preview */}
          {normIdUpper && (parseFloat(amount) || 0) > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-3 py-2 bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Live Cross-Module FIFO Allocation Preview</span>
                </span>
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    Deduct: {formatINR(totalWillDeduct)}
                  </span>
                  <span className="text-purple-600 dark:text-purple-400 font-bold">
                    Available Credit: {formatINR(excessAvailable)}
                  </span>
                </div>
              </div>

              {previewRows.length === 0 ? (
                <div className="p-3 text-slate-500 italic text-center">
                  No open dues in Invoice Dues or Cart Due for Client ID <strong className="font-mono">{normId}</strong>. Full {formatINR(excessAvailable)} will be stored as Available Advance Credit.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-1.5 px-2.5">Module</th>
                        <th className="py-1.5 px-2.5">Record Ref</th>
                        <th className="py-1.5 px-2.5">Date</th>
                        <th className="py-1.5 px-2.5 text-right">Current Due</th>
                        <th className="py-1.5 px-2.5 text-right">Will Deduct</th>
                        <th className="py-1.5 px-2.5 text-right">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {previewRows.map(row => (
                        <tr key={`${row.module}_${row.id}`} className={row.willDeduct > 0 ? 'bg-emerald-50/30 dark:bg-emerald-950/10' : ''}>
                          <td className="py-1.5 px-2.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                row.module === 'INVOICE_DUES'
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                  : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                              }`}
                            >
                              {row.module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due'}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5">
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{row.refLabel}</span>
                            <span className="block text-[10px] text-slate-400">{row.subLabel}</span>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-slate-500">{formatDate(row.dueDate)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{formatINR(row.openAmount)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                            {row.willDeduct > 0 ? `-${formatINR(row.willDeduct)}` : '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                            {formatINR(row.remainingAfter)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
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
              disabled={submitting || !schemaReady}
              className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>{submitting ? 'Allocating & Saving...' : 'Record Global Advance'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
