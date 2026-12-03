import React, { useState, useMemo } from 'react';
import {
  Wallet,
  Search,
  Plus,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
  FileCheck,
  XCircle,
  Clock,
  RotateCcw,
} from 'lucide-react';
import { ClientAdvanceTransaction } from '../../types';
import { useGlobalAdvance } from '../../context/GlobalAdvanceContext';
import { getAdvanceTransactionStatus } from '../../services/globalAdvanceEngine';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { GlobalAdvancePreviewModal } from './GlobalAdvancePreviewModal';

interface GlobalAdvanceManagementViewProps {
  embedded?: boolean;
}

export const GlobalAdvanceManagementView: React.FC<GlobalAdvanceManagementViewProps> = ({
  embedded = false,
}) => {
  const {
    transactions,
    allocations,
    auditLogs,
    clientSummaries,
    totals,
    loading,
    schemaReady,
    syncError,
    legacyAvailableCreditTotal,
    legacyAccountsCount,
    refreshGlobalAdvances,
    reverseAllocation,
    resolveAdvanceReview,
    reprocessUnallocatedAdvances,
    reconcileLegacyAdvances,
  } = useGlobalAdvance();

  const [subTab, setSubTab] = useState<'clients' | 'review' | 'ledger' | 'audit'>('clients');
  const [searchQuery, setSearchQuery] = useState('');
  const [clientFilter, setClientFilter] = useState<'all' | 'has_credit' | 'combined_dues'>('all');

  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: 'receive' | 'allocate';
    clientId?: string;
    clientName?: string;
    txn?: ClientAdvanceTransaction;
  }>({ open: false, mode: 'receive' });

  const [reviewClientInputs, setReviewClientInputs] = useState<Record<string, string>>({});
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [reversingAllocId, setReversingAllocId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalSubmitting, setReversalSubmitting] = useState(false);

  const filteredClients = useMemo(() => {
    return clientSummaries.filter(c => {
      if (clientFilter === 'has_credit' && c.availableAdvanceCredit <= 0) return false;
      if (clientFilter === 'combined_dues' && c.combinedOutstanding <= 0) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          c.clientIdDisplay.toLowerCase().includes(q) ||
          c.clientName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [clientSummaries, clientFilter, searchQuery]);

  const flaggedTransactions = useMemo(
    () => transactions.filter(t => t.review_status === 'NEEDS_REVIEW'),
    [transactions]
  );

  const handleReconcileLegacy = async () => {
    setActionErr(null);
    setActionMsg(null);
    setReconciling(true);
    const res = await reconcileLegacyAdvances();
    setReconciling(false);
    if (!res.success) {
      setActionErr(res.error || 'Failed to reconcile legacy advance credits.');
      return;
    }
    setActionMsg(
      `Reconciled ${res.migratedCount || 0} legacy Cart Due credit account(s) totaling ${formatCurrency(res.migratedAmount || 0)} into the Global Advance Ledger.`
    );
  };

  const handleReprocessUnallocated = async () => {
    setActionErr(null);
    setActionMsg(null);
    setReprocessing(true);
    const res = await reprocessUnallocatedAdvances();
    setReprocessing(false);
    if (!res.success) {
      setActionErr(res.error || 'Failed to reprocess unallocated advances.');
      return;
    }
    setActionMsg(
      `Reprocessed ${res.processedCount || 0} unallocated advance transaction(s), applying ${formatCurrency(res.totalAllocated || 0)} oldest-first across Invoice Dues and Cart Due.`
    );
  };

  const handleResolveReview = async (txn: ClientAdvanceTransaction, action: 'APPROVE' | 'REJECT') => {
    setActionErr(null);
    setActionMsg(null);
    const enteredId = (reviewClientInputs[txn.id] ?? txn.client_id ?? '').trim();
    if (action === 'APPROVE' && !enteredId) {
      setActionErr('Enter a verified Client ID (preserving leading zeros) before approving.');
      return;
    }

    setResolvingId(txn.id);
    const res = await resolveAdvanceReview({
      transactionId: txn.id,
      resolvedClientId: enteredId,
      action,
      autoAllocate: true,
    });
    setResolvingId(null);

    if (!res.success) {
      setActionErr(res.error || 'Failed to resolve manual review.');
      return;
    }
    setActionMsg(
      action === 'APPROVE'
        ? `Verified Client ID "${enteredId}" and auto-allocated eligible dues oldest-first.`
        : 'Advance flagged entry rejected.'
    );
  };

  const handleConfirmReverse = async (allocationId: string) => {
    setActionErr(null);
    setActionMsg(null);
    setReversalSubmitting(true);
    const res = await reverseAllocation({
      allocationId,
      reason: reversalReason.trim() || 'Reversed from Global Advance Ledger',
    });
    setReversalSubmitting(false);

    if (!res.success) {
      setActionErr(res.error || 'Failed to reverse allocation.');
      return;
    }

    setReversingAllocId(null);
    setReversalReason('');
    setActionMsg('Allocation reversed atomically. Due balance and available advance credit restored.');
  };

  const openAllocateForClient = (normClientId: string) => {
    const candidateTxn = transactions.find(
      t =>
        t.client_id.trim().toUpperCase() === normClientId &&
        t.review_status !== 'NEEDS_REVIEW' &&
        t.review_status !== 'REJECTED' &&
        t.available_amount > 0
    );
    if (!candidateTxn) {
      setActionErr('No unallocated clear advance transaction found for this client.');
      return;
    }
    setModalState({
      open: true,
      mode: 'allocate',
      txn: candidateTxn,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Workbench Strip */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <span>
              {embedded
                ? 'Global Client Advance Ledger (Invoice Dues + Cart Due)'
                : 'Global Client Advances & Cross-Module Allocation'}
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Combined Client ID check across Invoice Dues &amp; Cart Due · Oldest-first allocation · Zero double-counting
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refreshGlobalAdvances()}
            className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setModalState({ open: true, mode: 'receive' })}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Receive Global Advance</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {(!schemaReady || syncError) && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Global Advance Database Migration Required</div>
            <p className="text-[11px] mt-0.5">
              {syncError || 'Open Dues Dashboard -> Settings & SQL and run the Global Advance SQL migration script to enable atomic cross-module advances.'}
            </p>
          </div>
        </div>
      )}

      {totals.readyToAllocateCount > 0 && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <RefreshCw className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {totals.readyToAllocateCount} Unallocated Advance Transaction(s) Match Open Client Dues
              </div>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5">
                Safely run oldest-first cross-module allocation on existing unallocated advance receipts without creating duplicate transactions.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={reprocessing}
            onClick={handleReprocessUnallocated}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 disabled:opacity-50"
          >
            {reprocessing ? 'Reprocessing...' : `Reprocess Unallocated (${totals.readyToAllocateCount})`}
          </button>
        </div>
      )}

      {legacyAvailableCreditTotal > 0 && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FileCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {legacyAccountsCount} Legacy Cart Due Advance Balance(s) Ready to Reconcile ({formatCurrency(legacyAvailableCreditTotal)})
              </div>
              <p className="text-[11px] text-blue-800 dark:text-blue-300 mt-0.5">
                Safely transfer remaining unallocated balances from legacy Cart Due Advance Credits into the shared Global Advance Ledger without re-counting past allocations.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={reconciling}
            onClick={handleReconcileLegacy}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shrink-0 disabled:opacity-50"
          >
            {reconciling ? 'Reconciling...' : 'Reconcile Legacy Advances'}
          </button>
        </div>
      )}

      {actionMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{actionMsg}</span>
        </div>
      )}

      {actionErr && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{actionErr}</span>
        </div>
      )}

      {/* 7 Separate Reporting KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Invoice Dues Outstanding
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatCurrency(totals.totalInvoiceDuesOutstanding)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Cart Due Outstanding
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatCurrency(totals.totalCartDueOutstanding)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Combined Outstanding
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1">
            {formatCurrency(totals.combinedClientOutstanding)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Advance Received
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatCurrency(totals.totalAdvanceReceived)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Allocated to Invoices
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {formatCurrency(totals.totalAllocatedToInvoices)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Allocated to Cart Due
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {formatCurrency(totals.totalAllocatedToCartDue)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Available Advance Credit
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {formatCurrency(totals.totalAvailableAdvanceCredit)}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubTab('clients')}
            className={`px-3 py-2 border-b-2 transition-colors ${
              subTab === 'clients'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Client Combined Balances ({clientSummaries.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('review')}
            className={`px-3 py-2 border-b-2 transition-colors flex items-center gap-1.5 ${
              subTab === 'review'
                ? 'border-amber-600 text-amber-700 dark:text-amber-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>Manual Review Queue</span>
            {flaggedTransactions.length > 0 && (
              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                {flaggedTransactions.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`px-3 py-2 border-b-2 transition-colors ${
              subTab === 'ledger'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Transactions &amp; Allocations ({transactions.length} / {allocations.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`px-3 py-2 border-b-2 transition-colors ${
              subTab === 'audit'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Audit Trail ({auditLogs.length})
          </button>
        </div>
      </div>

      {/* Tab 1: Client Combined Balances */}
      {subTab === 'clients' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search by Client ID or Client Name..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-[11px] font-semibold">
              {(
                [
                  { id: 'all', label: 'All Clients' },
                  { id: 'has_credit', label: 'Available Credit > 0' },
                  { id: 'combined_dues', label: 'Open Dues > 0' },
                ] as const
              ).map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setClientFilter(f.id)}
                  className={`px-2.5 py-1 rounded transition-colors ${
                    clientFilter === f.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredClients.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No matching client balances or advance records found. Click &quot;Receive Global Advance&quot; to record an advance.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-semibold text-[11px]">
                    <th className="py-2.5 px-3">Client ID</th>
                    <th className="py-2.5 px-3">Client Name</th>
                    <th className="py-2.5 px-3 text-right">Invoice Dues</th>
                    <th className="py-2.5 px-3 text-right">Cart Due</th>
                    <th className="py-2.5 px-3 text-right">Combined Due</th>
                    <th className="py-2.5 px-3 text-right">Adv. Received</th>
                    <th className="py-2.5 px-3 text-right">Alloc. Inv</th>
                    <th className="py-2.5 px-3 text-right">Alloc. Cart</th>
                    <th className="py-2.5 px-3 text-right">Available Credit</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredClients.map(c => (
                    <tr key={c.normalizedClientId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {c.clientIdDisplay}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                        {c.clientName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatCurrency(c.invoiceOutstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatCurrency(c.cartDueOutstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                        {formatCurrency(c.combinedOutstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {c.totalAdvanceReceived > 0 ? formatCurrency(c.totalAdvanceReceived) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {c.allocatedToInvoices > 0 ? formatCurrency(c.allocatedToInvoices) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {c.allocatedToCartDue > 0 ? formatCurrency(c.allocatedToCartDue) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                        {c.availableAdvanceCredit > 0 ? formatCurrency(c.availableAdvanceCredit) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setModalState({
                                open: true,
                                mode: 'receive',
                                clientId: c.clientIdDisplay,
                                clientName: c.clientName,
                              })
                            }
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                          >
                            + Advance
                          </button>
                          {c.availableAdvanceCredit > 0 && c.combinedOutstanding > 0 && (
                            <button
                              type="button"
                              onClick={() => openAllocateForClient(c.normalizedClientId)}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              Allocate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Manual Review Queue */}
      {subTab === 'review' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                <span>Flagged Advances Requiring Manual Client ID Review ({flaggedTransactions.length})</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Missing, invalid, or ambiguous Client IDs are held here without automatic allocation until verified by staff.
              </p>
            </div>
          </div>

          {flaggedTransactions.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No advances pending manual review.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {flaggedTransactions.map(txn => (
                <div key={txn.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">{txn.client_name}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        Raw ID: {txn.client_id || '(Missing)'}
                      </span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(txn.amount_received)}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatDate(txn.advance_date)}
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      {txn.review_reason || 'Client ID verification required'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={reviewClientInputs[txn.id] ?? txn.client_id ?? ''}
                      onChange={e =>
                        setReviewClientInputs(prev => ({ ...prev, [txn.id]: e.target.value }))
                      }
                      placeholder="Verified Client ID"
                      className="px-3 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg w-40"
                    />
                    <button
                      type="button"
                      disabled={resolvingId === txn.id}
                      onClick={() => handleResolveReview(txn, 'APPROVE')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1 disabled:opacity-50"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>Approve &amp; Allocate</span>
                    </button>
                    <button
                      type="button"
                      disabled={resolvingId === txn.id}
                      onClick={() => handleResolveReview(txn, 'REJECT')}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold flex items-center gap-1 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Transactions & Cross-Module Allocations */}
      {subTab === 'ledger' && (
        <div className="space-y-5">
          {/* Advance Receipts */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Global Client Advance Receipts ({transactions.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Each cash/UPI/import/excess receipt is counted once in collections
              </p>
            </div>
            {transactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No global advance receipts recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-semibold text-[11px]">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Client ID</th>
                      <th className="py-2.5 px-3">Client Name</th>
                      <th className="py-2.5 px-3">Source</th>
                      <th className="py-2.5 px-3">Ref #</th>
                      <th className="py-2.5 px-3 text-right">Received</th>
                      <th className="py-2.5 px-3 text-right">Allocated</th>
                      <th className="py-2.5 px-3 text-right">Available</th>
                      <th className="py-2.5 px-3">Lifecycle</th>
                      <th className="py-2.5 px-3">Review Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {transactions.map(t => {
                      const lifecycle = getAdvanceTransactionStatus(t, allocations);
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono text-slate-500">{formatDate(t.advance_date)}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                            {t.client_id || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">{t.client_name}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">{t.source_module}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">{t.reference_no || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                            {formatCurrency(t.amount_received)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(t.allocated_amount)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                            {formatCurrency(t.available_amount)}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {lifecycle}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] font-semibold">
                            <span
                              className={
                                t.review_status === 'NEEDS_REVIEW'
                                  ? 'text-amber-600'
                                  : t.review_status === 'REJECTED'
                                  ? 'text-rose-600'
                                  : 'text-emerald-600'
                              }
                            >
                              {t.review_status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {t.available_amount > 0 && t.review_status !== 'NEEDS_REVIEW' && t.review_status !== 'REJECTED' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setModalState({
                                    open: true,
                                    mode: 'allocate',
                                    txn: t,
                                  })
                                }
                                className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                              >
                                Allocate
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Cross-Module Allocations */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Cross-Module Allocations Breakdown ({allocations.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Oldest-first deductions applied atomically onto Invoice Dues and Cart Due records (never counted twice as new collections)
              </p>
            </div>
            {allocations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No allocations applied yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-semibold text-[11px]">
                      <th className="py-2.5 px-3">Alloc. Date</th>
                      <th className="py-2.5 px-3">Client ID</th>
                      <th className="py-2.5 px-3">Target Module</th>
                      <th className="py-2.5 px-3">Target Record Ref</th>
                      <th className="py-2.5 px-3">Record Date</th>
                      <th className="py-2.5 px-3 text-right">Original Due</th>
                      <th className="py-2.5 px-3 text-right">Allocated</th>
                      <th className="py-2.5 px-3 text-right">Remaining Due</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Notes</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {allocations.map(al => {
                      const isReversed = al.status === 'REVERSED';
                      const isReversingThis = reversingAllocId === al.id;
                      return (
                        <tr key={al.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono text-slate-500">{formatDate(al.allocation_date)}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                            {al.client_id}
                          </td>
                          <td className="py-2.5 px-3 font-semibold">
                            <span
                              className={
                                al.target_module === 'INVOICE_DUES'
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : 'text-indigo-600 dark:text-indigo-400'
                              }
                            >
                              {al.target_module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                            {al.target_record_ref || al.target_record_id}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-500">
                            {al.target_record_date ? formatDate(al.target_record_date) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                            {al.original_outstanding !== null && al.original_outstanding !== undefined
                              ? formatCurrency(al.original_outstanding)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(al.allocated_amount)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {al.remaining_outstanding !== null && al.remaining_outstanding !== undefined
                              ? formatCurrency(al.remaining_outstanding)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] font-semibold">
                            <span
                              className={
                                isReversed
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }
                            >
                              {isReversed ? 'REVERSED' : 'ACTIVE'}
                            </span>
                            {isReversed && al.reversal_reason && (
                              <div className="text-[10px] font-normal text-slate-400 truncate max-w-[140px]">
                                {al.reversal_reason}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate">{al.notes || '—'}</td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {!isReversed && (
                              isReversingThis ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    placeholder="Reason..."
                                    value={reversalReason}
                                    onChange={e => setReversalReason(e.target.value)}
                                    className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded w-32"
                                  />
                                  <button
                                    type="button"
                                    disabled={reversalSubmitting}
                                    onClick={() => handleConfirmReverse(al.id)}
                                    className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold disabled:opacity-50"
                                  >
                                    {reversalSubmitting ? 'Reversing...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reversalSubmitting}
                                    onClick={() => {
                                      setReversingAllocId(null);
                                      setReversalReason('');
                                    }}
                                    className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionErr(null);
                                    setActionMsg(null);
                                    setReversalReason('');
                                    setReversingAllocId(al.id);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-semibold"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Reverse</span>
                                </button>
                              )
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Audit Trail */}
      {subTab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Global Advance Immutable Audit Trail ({auditLogs.length})
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No audit events logged yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[500px] overflow-y-auto">
              {auditLogs.map(log => (
                <div key={log.id} className="p-3.5 flex items-start justify-between gap-4 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {log.event_type}
                      </span>
                      {log.client_id && (
                        <span className="font-mono text-[11px] text-slate-500">Client ID: {log.client_id}</span>
                      )}
                    </div>
                    <pre className="text-[11px] font-mono text-slate-500 mt-1 whitespace-pre-wrap break-all">
                      {JSON.stringify(log.details)}
                    </pre>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Receive / Allocate Modal */}
      {modalState.open && (
        <GlobalAdvancePreviewModal
          mode={modalState.mode}
          initialClientId={modalState.clientId}
          initialClientName={modalState.clientName}
          existingTransaction={modalState.txn}
          onClose={() => setModalState({ open: false, mode: 'receive' })}
          onSuccess={msg => setActionMsg(msg)}
        />
      )}
    </div>
  );
};
