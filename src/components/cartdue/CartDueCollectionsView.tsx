import React, { useState, useMemo } from 'react';
import {
  CreditCard,
  Wallet,
  ArrowRightLeft,
  Download,
  Plus,
  Search,
} from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import { formatINR, formatDate, exportToCSV } from '../../utils/formatters';
import { CartDuePaymentModal } from './CartDuePaymentModal';
import { CartDueAdvanceModal } from './CartDueAdvanceModal';

export const CartDueCollectionsView: React.FC = () => {
  const {
    payments,
    advanceCredits,
    advanceAllocations,
    totalCartCollectionReceived,
    availableAdvanceCreditTotal,
    totalCartOutstanding,
  } = useCartDue();

  const [tab, setTab] = useState<'payments' | 'credits' | 'allocations'>('payments');
  const [search, setSearch] = useState('');
  const [showPayModal, setShowPayModal] = useState(false);
  const [advanceModal, setAdvanceModal] = useState<{
    open: boolean;
    mode: 'deposit' | 'allocate';
    creditId?: string;
    clientId?: string;
  }>({ open: false, mode: 'deposit' });

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      p =>
        p.client_name.toLowerCase().includes(q) ||
        p.client_id.toLowerCase().includes(q) ||
        (p.reference_no && p.reference_no.toLowerCase().includes(q)) ||
        p.payment_method.toLowerCase().includes(q)
    );
  }, [payments, search]);

  const filteredCredits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return advanceCredits;
    return advanceCredits.filter(
      c => c.client_name.toLowerCase().includes(q) || c.client_id.toLowerCase().includes(q)
    );
  }, [advanceCredits, search]);

  const filteredAllocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return advanceAllocations;
    return advanceAllocations.filter(
      a =>
        a.client_id.toLowerCase().includes(q) ||
        a.record_id.toLowerCase().includes(q) ||
        (a.notes && a.notes.toLowerCase().includes(q))
    );
  }, [advanceAllocations, search]);

  const handleExport = () => {
    if (tab === 'payments') {
      exportToCSV(
        filteredPayments.map(p => ({
          Date: p.payment_date,
          'Client ID': p.client_id,
          'Client Name': p.client_name,
          'Amount (INR)': p.amount,
          Method: p.payment_method,
          Reference: p.reference_no || '',
          Notes: p.notes || '',
        })),
        'cart_due_payments_ledger'
      );
    } else if (tab === 'credits') {
      exportToCSV(
        filteredCredits.map(c => ({
          'Client ID': c.client_id,
          'Client Name': c.client_name,
          'Total Credit': c.total_credit,
          'Used Credit': c.used_credit,
          'Available Credit': c.available_credit,
        })),
        'cart_due_advance_credits'
      );
    } else {
      exportToCSV(
        filteredAllocations.map(a => ({
          Date: a.created_at,
          'Client ID': a.client_id,
          'Record ID': a.record_id,
          'Allocated Amount': a.allocated_amount,
          Notes: a.notes || '',
        })),
        'cart_due_advance_allocations'
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cart Due Collections &amp; Advance Credits
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Permanent Supabase ledger of Cart Due payments, excess advance credit pools, and manual credit allocations
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={() => setAdvanceModal({ open: true, mode: 'deposit' })}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 rounded-lg"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Add / Allocate Advance</span>
          </button>
          <button
            onClick={() => setShowPayModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record Payment</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-500 mb-1">Total Cart Collection Received</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatINR(totalCartCollectionReceived)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">{payments.length} verified transactions</div>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-500 mb-1">Available Advance Credit Pool</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {formatINR(availableAdvanceCreditTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {advanceCredits.filter(c => c.available_credit > 0).length} clients with unallocated credit
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-500 mb-1">Remaining Cart Outstanding</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatINR(totalCartOutstanding)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Live balance after payments &amp; allocations</div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setTab('payments')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ${
              tab === 'payments'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Payments Ledger ({payments.length})</span>
          </button>

          <button
            onClick={() => setTab('credits')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ${
              tab === 'credits'
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Advance Credits ({advanceCredits.length})</span>
          </button>

          <button
            onClick={() => setTab('allocations')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ${
              tab === 'allocations'
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Advance Allocations ({advanceAllocations.length})</span>
          </button>
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search client, ID, ref..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          />
        </div>
      </div>

      {/* Tables */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'payments' && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Client Name &amp; ID</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Reference No</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Amount Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No Cart Due payments recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map(p => (
                    <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                        {formatDate(p.payment_date)}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {p.client_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">ID: {p.client_id}</div>
                      </td>
                      <td className="py-2.5 px-4 font-medium">{p.payment_method}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{p.reference_no || '—'}</td>
                      <td className="py-2.5 px-4 text-slate-500 max-w-[280px] truncate">
                        {p.notes || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatINR(p.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'credits' && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Client Name &amp; ID</th>
                  <th className="py-3 px-4 text-right">Total Credit</th>
                  <th className="py-3 px-4 text-right">Used Credit</th>
                  <th className="py-3 px-4 text-right">Available Credit</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCredits.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No advance credits stored yet. Excess payments or standalone deposits appear here.
                    </td>
                  </tr>
                ) : (
                  filteredCredits.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.client_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">ID: {c.client_id}</div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatINR(c.total_credit)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatINR(c.used_credit)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                        {formatINR(c.available_credit)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {c.available_credit > 0 ? (
                          <button
                            onClick={() =>
                              setAdvanceModal({
                                open: true,
                                mode: 'allocate',
                                creditId: c.id,
                                clientId: c.client_id,
                              })
                            }
                            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            Allocate to Record
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Fully Allocated</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'allocations' && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Allocated At</th>
                  <th className="py-3 px-4">Client ID</th>
                  <th className="py-3 px-4">Target Record ID</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Allocated Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAllocations.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No manual advance allocations yet.
                    </td>
                  </tr>
                ) : (
                  filteredAllocations.map(a => (
                    <tr key={a.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono">{formatDate(a.created_at)}</td>
                      <td className="py-2.5 px-4 font-mono font-semibold">{a.client_id}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{a.record_id}</td>
                      <td className="py-2.5 px-4 text-slate-500">{a.notes || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                        {formatINR(a.allocated_amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {showPayModal && <CartDuePaymentModal record={null} onClose={() => setShowPayModal(false)} />}

      {advanceModal.open && (
        <CartDueAdvanceModal
          initialMode={advanceModal.mode}
          preselectedCreditId={advanceModal.creditId}
          preselectedClientId={advanceModal.clientId}
          onClose={() => setAdvanceModal({ open: false, mode: 'deposit' })}
        />
      )}
    </div>
  );
};
