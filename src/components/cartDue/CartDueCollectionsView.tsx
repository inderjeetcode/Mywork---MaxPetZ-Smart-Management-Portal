import React, { useState } from 'react';
import {
  TrendingUp,
  Wallet,
  ArrowRight,
  DollarSign,
} from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import { useGlobalAdvance } from '../../context/GlobalAdvanceContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { GlobalAdvanceManagementView } from '../shared/GlobalAdvanceManagementView';
import { GlobalAdvancePreviewModal } from '../shared/GlobalAdvancePreviewModal';

interface CartDueCollectionsViewProps {
  focusSection?: 'all' | 'collections' | 'advances';
}

export const CartDueCollectionsView: React.FC<CartDueCollectionsViewProps> = ({
  focusSection = 'all',
}) => {
  const {
    filteredPayments: contextFilteredPayments,
    advanceCredits,
    advanceAllocations,
    records,
    totalCollectionReceived,
    availableAdvanceCredit,
  } = useCartDue();
  const {
    transactions: globalTransactions,
    totals: globalTotals,
  } = useGlobalAdvance();

  // Route dedicated Advance Credits sidebar item to the unified Global Client Advance workbench
  if (focusSection === 'advances') {
    return <GlobalAdvanceManagementView embedded />;
  }

  const [globalAdvanceModal, setGlobalAdvanceModal] = useState<'receive' | 'allocate' | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [paymentCategoryFilter, setPaymentCategoryFilter] = useState<'all' | 'ngo' | 'normal' | 'unclassified'>('all');

  const firstAllocatableTxn = globalTransactions.find(
    t => Number(t.available_amount) > 0 && t.review_status !== 'NEEDS_REVIEW' && t.review_status !== 'REJECTED'
  );

  const displayedPayments = contextFilteredPayments.filter(p => {
    if (paymentCategoryFilter !== 'all') {
      if (paymentCategoryFilter === 'ngo' && p.client_type !== 'NGO') return false;
      if (paymentCategoryFilter === 'normal' && p.client_type !== 'NORMAL') return false;
      if (paymentCategoryFilter === 'unclassified' && p.client_type !== 'UNCLASSIFIED') return false;
    }
    return true;
  });

  const cashTransactionsCount = contextFilteredPayments.filter(p => p.payment_method !== 'Advance Credit').length;

  const showCollections = focusSection === 'all' || focusSection === 'collections';
  const showAdvances = focusSection === 'all';

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <span>
              {focusSection === 'collections'
                ? 'Cart Due Collections Audit Ledger'
                : 'Cart Due Collections & Advance Credit Ledger'}
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time transaction history for recorded cart payments and collection receipts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showAdvances && (
            <>
              <button
                onClick={() => setGlobalAdvanceModal('receive')}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-purple-600 hover:bg-purple-700 text-white shadow-xs flex items-center gap-1.5 transition-colors"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Receive Global Advance</span>
              </button>
              {firstAllocatableTxn && globalTotals.combinedClientOutstanding > 0 && (
                <button
                  onClick={() => setGlobalAdvanceModal('allocate')}
                  className="px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs flex items-center gap-1.5 transition-colors"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>Allocate Global Credit</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {bannerMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>{bannerMsg}</span>
          <button onClick={() => setBannerMsg(null)} className="font-semibold text-emerald-700">Dismiss</button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className={`grid grid-cols-1 ${focusSection === 'all' ? 'sm:grid-cols-2' : ''} gap-4`}>
        {showCollections && (
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Cash Collections Received
              </span>
              <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCurrency(totalCollectionReceived)}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Across {cashTransactionsCount} cash/digital payment transaction{cashTransactionsCount === 1 ? '' : 's'}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <DollarSign className="w-6 h-6" />
            </div>
          </div>
        )}

        {showAdvances && (
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Available Advance Credit Pool
              </span>
              <div className="text-2xl font-bold font-mono text-purple-600 dark:text-purple-400 mt-1">
                {formatCurrency(availableAdvanceCredit)}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Held for {advanceCredits.filter(a => a.available_credit > 0).length} client account{advanceCredits.filter(a => a.available_credit > 0).length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Wallet className="w-6 h-6" />
            </div>
          </div>
        )}
      </div>

      {/* Available Advance Accounts Table */}
      {showAdvances && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-purple-600" />
              <span>Client Advance Credit Accounts ({advanceCredits.length})</span>
            </h3>
            <span className="text-xs text-slate-400">
              Held separately for manual allocation to upcoming dues
            </span>
          </div>

          {advanceCredits.length === 0 ? (
            <div className="p-10 text-center text-slate-500 text-xs">
              No client advance credit balances recorded yet. Excess payments or direct advance deposits will appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                    <th className="py-2.5 px-3">Client ID</th>
                    <th className="py-2.5 px-3">Client Name</th>
                    <th className="py-2.5 px-3 text-right">Total Advance Deposited</th>
                    <th className="py-2.5 px-3 text-right">Used / Allocated</th>
                    <th className="py-2.5 px-3 text-right">Available Advance Credit</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {advanceCredits.map(adv => (
                    <tr key={adv.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                        {adv.client_id}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                        {adv.client_name}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-400">
                        {formatCurrency(adv.total_credit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                        {formatCurrency(adv.used_credit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-purple-600 dark:text-purple-400">
                        {formatCurrency(adv.available_credit)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {adv.available_credit > 0 && (
                          <button
                            onClick={() => setGlobalAdvanceModal('receive')}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 hover:bg-purple-100 transition-colors"
                          >
                            Use Global Ledger
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Payment Transactions Ledger */}
      {showCollections && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Payment Transactions Audit Log ({displayedPayments.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Isolated transaction receipts recorded for provider cart dues (filters synced with top bar)
              </p>
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              {(['all', 'ngo', 'normal', 'unclassified'] as const).map(cat => (
                <button
                  key={cat}
                  onClick={() => setPaymentCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold capitalize transition-colors ${
                    paymentCategoryFilter === cat
                      ? cat === 'ngo'
                        ? 'bg-amber-500 text-white'
                        : cat === 'normal'
                        ? 'bg-blue-600 text-white'
                        : cat === 'unclassified'
                        ? 'bg-slate-700 text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat === 'all' ? 'All' : cat === 'ngo' ? 'NGO' : cat === 'normal' ? 'Normal' : 'Unclassified'}
                </button>
              ))}
            </div>
          </div>

          {displayedPayments.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-xs">
            No payments recorded matching selected filters. Use &quot;Record Payment&quot; on any Cart Due record or client card.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Client ID</th>
                  <th className="py-2.5 px-3">Client Name</th>
                  <th className="py-2.5 px-3">Clinic Name</th>
                  <th className="py-2.5 px-3">Payment Method</th>
                  <th className="py-2.5 px-3">Reference / Txn ID</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedPayments.map(p => (
                  <tr key={p.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono text-slate-500 text-[11px]">
                      {formatDate(p.payment_date)}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-700 dark:text-slate-300">
                      {p.client_id}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span>{p.client_name}</span>
                        {p.client_type === 'NGO' ? (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            NGO
                          </span>
                        ) : p.client_type === 'UNCLASSIFIED' ? (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                            Unclassified
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-sky-700 dark:text-sky-300 font-medium">
                      {(() => {
                        const linkedRec = records.find(r => r.id === p.record_id);
                        return linkedRec?.resolved_clinic_name || linkedRec?.clinic_name || 'Unassigned Clinic';
                      })()}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {p.payment_method}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400 text-[11px]">
                      {p.reference_no || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 italic max-w-xs truncate">
                      {p.notes || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                      +{formatCurrency(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      )}

      {/* Advance Credit Allocations Audit Log */}
      {showAdvances && advanceAllocations.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Advance Credit Allocations Audit Log ({advanceAllocations.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Manual allocations transferring existing advance credits onto open Cart Due records
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Client ID</th>
                  <th className="py-2.5 px-3">Target Cart Record</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3 text-right">Allocated Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {advanceAllocations.map(al => {
                  const target = records.find(r => r.id === al.record_id);
                  return (
                    <tr key={al.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono text-slate-500 text-[11px]">
                        {formatDate(al.allocated_date)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {al.client_id}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                        {target ? `${target.client_name} (${target.provider_name})` : al.record_id}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 italic max-w-xs truncate">
                        {al.notes || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-purple-600 dark:text-purple-400">
                        {formatCurrency(al.allocated_amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {globalAdvanceModal && (
        <GlobalAdvancePreviewModal
          mode={globalAdvanceModal}
          existingTransaction={globalAdvanceModal === 'allocate' ? firstAllocatableTxn : undefined}
          onClose={() => setGlobalAdvanceModal(null)}
          onSuccess={msg => setBannerMsg(msg)}
        />
      )}
    </div>
  );
};
