import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ChevronDown,
  ChevronRight,
  Download,
  RotateCcw,
  Wallet,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Search,
} from 'lucide-react';
import {
  AdvanceTransactionLifecycleStatus,
  ClientAdvanceTransaction,
} from '../../types';
import { useDues } from '../../context/DuesContext';
import { useCartDue } from '../../context/CartDueContext';
import { useGlobalAdvance } from '../../context/GlobalAdvanceContext';
import {
  buildClientAdvanceHistoryRows,
  computeClientFinancialOverview,
  isValidClientId,
} from '../../services/globalAdvanceEngine';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface ClientGlobalFinancialProfileProps {
  clientId: string;
  clientName: string;
  onRequestReceiveAdvance?: () => void;
  onRequestAllocateAdvance?: (txn: ClientAdvanceTransaction) => void;
}

const STATUS_FILTERS: Array<'ALL' | AdvanceTransactionLifecycleStatus> = [
  'ALL',
  'Fully Allocated',
  'Partially Allocated',
  'Credit Available',
  'Pending Allocation',
  'Reversed',
];

export const ClientGlobalFinancialProfile: React.FC<ClientGlobalFinancialProfileProps> = ({
  clientId,
  clientName,
  onRequestReceiveAdvance,
  onRequestAllocateAdvance,
}) => {
  const { invoices } = useDues();
  const { records: cartRecords, payments: cartPayments } = useCartDue();
  const { transactions, allocations, reverseAllocation } = useGlobalAdvance();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [moduleFilter, setModuleFilter] = useState<'ALL' | 'INVOICE_DUES' | 'CART_DUE'>('ALL');
  const [referenceSearch, setReferenceSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AdvanceTransactionLifecycleStatus>('ALL');
  const [expandedTxnIds, setExpandedTxnIds] = useState<Record<string, boolean>>({});

  const [reversingAllocId, setReversingAllocId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalSubmitting, setReversalSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [feedbackErr, setFeedbackErr] = useState<string | null>(null);

  const hasValidId = isValidClientId(clientId);

  const overview = useMemo(
    () =>
      computeClientFinancialOverview({
        clientId,
        invoices,
        cartRecords,
        cartPayments,
        transactions,
        allocations,
      }),
    [clientId, invoices, cartRecords, cartPayments, transactions, allocations]
  );

  const historyRows = useMemo(
    () =>
      buildClientAdvanceHistoryRows({
        clientId,
        transactions,
        allocations,
      }),
    [clientId, transactions, allocations]
  );

  const firstAllocatableTxn = useMemo(
    () =>
      historyRows.find(
        r =>
          r.remainingAdvance > 0 &&
          r.transaction.review_status !== 'NEEDS_REVIEW' &&
          r.transaction.review_status !== 'REJECTED'
      )?.transaction,
    [historyRows]
  );

  const filteredRows = useMemo(() => {
    const refQuery = referenceSearch.trim().toLowerCase();
    return historyRows.filter(row => {
      const txnDate = String(row.transaction.advance_date || '').slice(0, 10);
      if (startDate && txnDate < startDate) return false;
      if (endDate && txnDate > endDate) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (moduleFilter !== 'ALL') {
        const hasModule = row.allocations.some(a => a.target_module === moduleFilter);
        if (!hasModule) return false;
      }
      if (refQuery) {
        const refText = (row.transaction.reference_no || '').toLowerCase();
        const noteText = (row.transaction.notes || '').toLowerCase();
        const modeText = (row.transaction.payment_mode || '').toLowerCase();
        if (!refText.includes(refQuery) && !noteText.includes(refQuery) && !modeText.includes(refQuery)) {
          return false;
        }
      }
      return true;
    });
  }, [historyRows, startDate, endDate, statusFilter, moduleFilter, referenceSearch]);

  const toggleExpand = (txnId: string) => {
    setExpandedTxnIds(prev => ({ ...prev, [txnId]: !prev[txnId] }));
  };

  const handleConfirmReverse = async (allocationId: string) => {
    setFeedbackErr(null);
    setFeedbackMsg(null);
    setReversalSubmitting(true);
    const res = await reverseAllocation({
      allocationId,
      reason: reversalReason.trim() || 'Reversed from Client Advance History',
    });
    setReversalSubmitting(false);

    if (!res.success) {
      setFeedbackErr(res.error || 'Failed to reverse advance allocation.');
      return;
    }

    setReversingAllocId(null);
    setReversalReason('');
    setFeedbackMsg('Allocation reversed cleanly. Record outstanding and available advance credit updated.');
  };

  const handleExportExcel = () => {
    const summarySheetRows = filteredRows.map(r => ({
      'Advance Date': r.transaction.advance_date,
      'Client ID': r.transaction.client_id,
      'Client Name': r.transaction.client_name,
      'Advance Reference': r.transaction.reference_no || '',
      'Payment Mode': r.transaction.payment_mode,
      'Advance Received': r.transaction.amount_received,
      'Invoice Deducted': r.invoiceDeducted,
      'Cart Deducted': r.cartDeducted,
      'Total Deducted': r.totalDeducted,
      'Remaining Advance': r.remainingAdvance,
      Status: r.status,
      Notes: r.transaction.notes || '',
    }));

    const allocationSheetRows = filteredRows.flatMap(r =>
      r.allocations
        .filter(a => moduleFilter === 'ALL' || a.target_module === moduleFilter)
        .map(a => ({
          'Advance Date': r.transaction.advance_date,
          'Advance Reference': r.transaction.reference_no || '',
          'Client ID': a.client_id,
          Module: a.target_module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due',
          'Record Ref': a.target_record_ref || a.target_record_id,
          'Original Due': a.original_outstanding ?? '',
          Deducted: a.allocated_amount,
          'Remaining Due': a.remaining_outstanding ?? '',
          'Allocation Date': a.allocation_date,
          Status: a.status || 'ACTIVE',
          'Reversal Reason': a.reversal_reason || '',
        }))
    );

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(
      summarySheetRows.length > 0
        ? summarySheetRows
        : [{ Message: 'No advance transactions matched the selected filters.' }]
    );
    const ws2 = XLSX.utils.json_to_sheet(
      allocationSheetRows.length > 0
        ? allocationSheetRows
        : [{ Message: 'No record-level allocations matched the selected filters.' }]
    );
    XLSX.utils.book_append_sheet(wb, ws1, 'Advance Summary');
    XLSX.utils.book_append_sheet(wb, ws2, 'Record Allocations');

    const safeClient = (clientId || clientName || 'client').replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(wb, `MaxPetZ_Advance_History_${safeClient}.xlsx`);
  };

  if (!hasValidId) {
    return (
      <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-600 dark:text-slate-300 space-y-2">
        <div className="font-bold text-slate-900 dark:text-slate-100">
          Verified Client ID Required for Cross-Module Advance History
        </div>
        <p>
          This client record does not have a valid Client ID assigned yet. Cross-module Invoice Dues and Cart Due
          advances match strictly by Client ID (preserving leading zeros) and never by client name alone.
        </p>
      </div>
    );
  }

  const metricCards: Array<{ label: string; value: number; toneClass: string }> = [
    {
      label: 'Total Invoice Billed',
      value: overview.totalInvoiceBilled,
      toneClass: 'text-slate-900 dark:text-slate-100',
    },
    {
      label: 'Total Cart Due Billed',
      value: overview.totalCartDueBilled,
      toneClass: 'text-slate-900 dark:text-slate-100',
    },
    {
      label: 'Total Combined Billed',
      value: overview.totalCombinedBilled,
      toneClass: 'text-slate-900 dark:text-slate-100',
    },
    {
      label: 'Total Advance Received',
      value: overview.totalAdvanceReceived,
      toneClass: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Total Advance Allocated to Invoice Dues',
      value: overview.totalAdvanceAllocatedToInvoiceDues,
      toneClass: 'text-blue-700 dark:text-blue-400',
    },
    {
      label: 'Total Advance Allocated to Cart Due',
      value: overview.totalAdvanceAllocatedToCartDue,
      toneClass: 'text-indigo-700 dark:text-indigo-400',
    },
    {
      label: 'Available Advance Credit',
      value: overview.availableAdvanceCredit,
      toneClass: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Invoice Dues Outstanding',
      value: overview.invoiceDuesOutstanding,
      toneClass: 'text-rose-600 dark:text-rose-400',
    },
    {
      label: 'Cart Due Outstanding',
      value: overview.cartDueOutstanding,
      toneClass: 'text-rose-600 dark:text-rose-400',
    },
    {
      label: 'Combined Outstanding',
      value: overview.combinedOutstanding,
      toneClass: 'text-rose-700 dark:text-rose-300',
    },
  ];

  const getStatusTextColor = (status: AdvanceTransactionLifecycleStatus) => {
    switch (status) {
      case 'Fully Allocated':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'Partially Allocated':
        return 'text-blue-600 dark:text-blue-400';
      case 'Credit Available':
        return 'text-amber-600 dark:text-amber-400';
      case 'Reversed':
        return 'text-rose-600 dark:text-rose-400';
      default:
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Header Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Financial Overview &amp; Cross-Module Advance Ledger
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Client ID: <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{overview.clientId}</span> ·{' '}
            <span>{clientName}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onRequestReceiveAdvance && (
            <button
              type="button"
              onClick={onRequestReceiveAdvance}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Receive Advance</span>
            </button>
          )}
          {onRequestAllocateAdvance && firstAllocatableTxn && overview.combinedOutstanding > 0 && (
            <button
              type="button"
              onClick={() => onRequestAllocateAdvance(firstAllocatableTxn)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>Allocate Credit</span>
            </button>
          )}
        </div>
      </div>

      {/* 10-Metric Financial Overview Grid */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {metricCards.map(metric => (
            <div
              key={metric.label}
              className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800"
            >
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug">
                {metric.label}
              </div>
              <div className={`text-sm font-bold font-mono tabular-nums mt-1 ${metric.toneClass}`}>
                {formatCurrency(metric.value)}
              </div>
            </div>
          ))}
        </div>

        {/* Non-Double-Counting Collections Verification Strip */}
        <div className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <div>
            Total Actual Collections (No Double-Counting):{' '}
            <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatCurrency(overview.totalActualCollections)}
            </strong>
            <span className="text-slate-400 mx-1.5">·</span>
            <span>
              Direct Non-Advance Payments:{' '}
              <span className="font-mono tabular-nums font-semibold">
                {formatCurrency(overview.directNonAdvanceCollections)}
              </span>
            </span>
          </div>
          {overview.flaggedNeedsReviewAmount > 0 && (
            <span className="font-medium text-amber-600 dark:text-amber-400">
              Held in Manual Review: <span className="font-mono tabular-nums">{formatCurrency(overview.flaggedNeedsReviewAmount)}</span>
            </span>
          )}
        </div>
      </div>

      {feedbackMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
          >
            Dismiss
          </button>
        </div>
      )}

      {feedbackErr && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{feedbackErr}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackErr(null)}
            className="text-[11px] font-semibold text-rose-700 dark:text-rose-300"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Advance Deduction History & Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Advance Deduction History ({filteredRows.length})
            </h5>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Expand any advance receipt to inspect record-level deductions across Invoice Dues and Cart Due
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold flex items-center gap-1.5 self-start lg:self-auto whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
        </div>

        {/* Filter Controls */}
        <div className="p-3 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <input
            type="date"
            aria-label="Start Date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            className="px-2.5 py-1.5 font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <input
            type="date"
            aria-label="End Date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            className="px-2.5 py-1.5 font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <select
            aria-label="Filter Module"
            value={moduleFilter}
            onChange={e => setModuleFilter(e.target.value as 'ALL' | 'INVOICE_DUES' | 'CART_DUE')}
            className="px-2.5 py-1.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="ALL">All Modules</option>
            <option value="INVOICE_DUES">Invoice Dues</option>
            <option value="CART_DUE">Cart Due</option>
          </select>
          <select
            aria-label="Filter Status"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as 'ALL' | AdvanceTransactionLifecycleStatus)}
            className="px-2.5 py-1.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            {STATUS_FILTERS.map(st => (
              <option key={st} value={st}>
                {st === 'ALL' ? 'All Statuses' : st}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Advance Reference..."
              value={referenceSearch}
              onChange={e => setReferenceSearch(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        {/* History Table */}
        {filteredRows.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            No advance receipts recorded for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="py-2.5 px-2.5 w-8" />
                  <th className="py-2.5 px-2.5">Advance Date</th>
                  <th className="py-2.5 px-2.5">Client ID</th>
                  <th className="py-2.5 px-2.5">Client Name</th>
                  <th className="py-2.5 px-2.5">Advance Reference</th>
                  <th className="py-2.5 px-2.5 text-right">Advance Received</th>
                  <th className="py-2.5 px-2.5 text-right">Invoice Deducted</th>
                  <th className="py-2.5 px-2.5 text-right">Cart Deducted</th>
                  <th className="py-2.5 px-2.5 text-right">Total Deducted</th>
                  <th className="py-2.5 px-2.5 text-right">Remaining Advance</th>
                  <th className="py-2.5 px-2.5">Status</th>
                  <th className="py-2.5 px-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRows.map(row => {
                  const isExpanded = !!expandedTxnIds[row.transaction.id];
                  const visibleAllocations = row.allocations.filter(
                    a => moduleFilter === 'ALL' || a.target_module === moduleFilter
                  );
                  return (
                    <React.Fragment key={row.transaction.id}>
                      <tr
                        onClick={() => toggleExpand(row.transaction.id)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-2.5 px-2.5 text-slate-400">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatDate(row.transaction.advance_date)}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {row.transaction.client_id}
                        </td>
                        <td className="py-2.5 px-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {row.transaction.client_name}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          {row.transaction.reference_no || row.transaction.payment_mode || '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                          {formatCurrency(row.transaction.amount_received)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                          {formatCurrency(row.invoiceDeducted)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                          {formatCurrency(row.cartDeducted)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(row.totalDeducted)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                          {formatCurrency(row.remainingAdvance)}
                        </td>
                        <td className={`py-2.5 px-2.5 font-semibold whitespace-nowrap ${getStatusTextColor(row.status)}`}>
                          {row.status}
                        </td>
                        <td
                          className="py-2.5 px-2.5 text-right whitespace-nowrap"
                          onClick={e => e.stopPropagation()}
                        >
                          {onRequestAllocateAdvance &&
                            row.remainingAdvance > 0 &&
                            overview.combinedOutstanding > 0 &&
                            row.transaction.review_status === 'CLEAR' && (
                              <button
                                type="button"
                                onClick={() => onRequestAllocateAdvance(row.transaction)}
                                className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                              >
                                Allocate
                              </button>
                            )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70 dark:bg-slate-800/30">
                          <td colSpan={12} className="p-3">
                            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                <span>
                                  Record-Level Allocations ({visibleAllocations.length})
                                </span>
                                {row.transaction.notes && (
                                  <span className="font-normal text-slate-500">
                                    Note: {row.transaction.notes}
                                  </span>
                                )}
                              </div>
                              {visibleAllocations.length === 0 ? (
                                <div className="p-4 text-center text-[11px] text-slate-500">
                                  No record-level allocations applied from this advance receipt yet.
                                </div>
                              ) : (
                                <table className="w-full text-left border-collapse text-[11px]">
                                  <thead>
                                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 font-semibold">
                                      <th className="py-2 px-3">Module</th>
                                      <th className="py-2 px-3">Record ID / Ref</th>
                                      <th className="py-2 px-3 text-right">Original Due</th>
                                      <th className="py-2 px-3 text-right">Deducted</th>
                                      <th className="py-2 px-3 text-right">Remaining Due</th>
                                      <th className="py-2 px-3">Allocation Date</th>
                                      <th className="py-2 px-3">Status</th>
                                      <th className="py-2 px-3 text-right">Action</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {visibleAllocations.map(alloc => {
                                      const isReversed = alloc.status === 'REVERSED';
                                      const isReversingThis = reversingAllocId === alloc.id;
                                      return (
                                        <tr key={alloc.id}>
                                          <td className="py-2 px-3 font-semibold whitespace-nowrap">
                                            <span
                                              className={
                                                alloc.target_module === 'INVOICE_DUES'
                                                  ? 'text-blue-600 dark:text-blue-400'
                                                  : 'text-indigo-600 dark:text-indigo-400'
                                              }
                                            >
                                              {alloc.target_module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due'}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 font-mono text-slate-800 dark:text-slate-200">
                                            {alloc.target_record_ref || alloc.target_record_id}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                                            {alloc.original_outstanding !== null && alloc.original_outstanding !== undefined
                                              ? formatCurrency(alloc.original_outstanding)
                                              : '—'}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                                            {formatCurrency(alloc.allocated_amount)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                            {alloc.remaining_outstanding !== null && alloc.remaining_outstanding !== undefined
                                              ? formatCurrency(alloc.remaining_outstanding)
                                              : '—'}
                                          </td>
                                          <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                                            {formatDate(alloc.allocation_date)}
                                          </td>
                                          <td className="py-2 px-3">
                                            <span
                                              className={`font-semibold ${
                                                isReversed
                                                  ? 'text-rose-600 dark:text-rose-400'
                                                  : 'text-emerald-600 dark:text-emerald-400'
                                              }`}
                                            >
                                              {isReversed ? 'REVERSED' : 'ACTIVE'}
                                            </span>
                                            {isReversed && alloc.reversal_reason && (
                                              <div className="text-[10px] text-slate-400 truncate max-w-[160px]">
                                                {alloc.reversal_reason}
                                              </div>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-right whitespace-nowrap">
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
                                                    onClick={() => handleConfirmReverse(alloc.id)}
                                                    className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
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
                                                    className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                                                  >
                                                    Cancel
                                                  </button>
                                                </div>
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setFeedbackErr(null);
                                                    setFeedbackMsg(null);
                                                    setReversalReason('');
                                                    setReversingAllocId(alloc.id);
                                                  }}
                                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold"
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
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
