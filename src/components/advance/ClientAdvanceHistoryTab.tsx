import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  RotateCcw,
  Search,
  Wallet,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { useGlobalAdvance } from '../../context/GlobalAdvanceContext';
import { ClientAdvanceAllocation, ClientAdvanceTransaction, GlobalAdvanceStatus } from '../../types';
import { formatDate, formatINR, exportToExcel } from '../../utils/formatters';

interface ClientAdvanceHistoryTabProps {
  clientId?: string | null;
  clientName?: string | null;
  onOpenReceiveAdvance?: () => void;
  onOpenAllocateAdvance?: (preselectedTxId?: string) => void;
}

const STATUS_BADGE_MAP: Record<GlobalAdvanceStatus, string> = {
  'Fully Allocated': 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  'Partially Allocated': 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  'Credit Available': 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  'Pending Allocation': 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  'Reversed': 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 line-through',
};

export const ClientAdvanceHistoryTab: React.FC<ClientAdvanceHistoryTabProps> = ({
  clientId,
  clientName,
  onOpenReceiveAdvance,
  onOpenAllocateAdvance,
}) => {
  const {
    transactions,
    allocations,
    getClientTransactions,
    getClientAllocations,
    reverseAdvanceAllocation,
    reverseAdvanceTransaction,
    schemaReady,
    syncError,
  } = useGlobalAdvance();

  // Filters
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [moduleFilter, setModuleFilter] = useState<'ALL' | 'INVOICE_DUES' | 'CART_DUE'>('ALL');
  const [refSearch, setRefSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | GlobalAdvanceStatus>('ALL');
  const [expandedTxIds, setExpandedTxIds] = useState<Record<string, boolean>>({});

  // Reversal Modal State
  const [reverseTarget, setReverseTarget] = useState<{
    type: 'allocation' | 'transaction';
    id: string;
    label: string;
    amount: number;
  } | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const clientTransactions = useMemo(() => {
    if (clientId || clientName) {
      return getClientTransactions(clientId, clientName);
    }
    return transactions;
  }, [clientId, clientName, getClientTransactions, transactions]);

  const clientAllocations = useMemo(() => {
    if (clientId) {
      return getClientAllocations(clientId);
    }
    return allocations;
  }, [clientId, getClientAllocations, allocations]);

  const allocationsByTx = useMemo(() => {
    const map = new Map<string, ClientAdvanceAllocation[]>();
    clientAllocations.forEach(a => {
      const list = map.get(a.advance_transaction_id) || [];
      list.push(a);
      map.set(a.advance_transaction_id, list);
    });
    return map;
  }, [clientAllocations]);

  const filteredTransactions = useMemo(() => {
    return clientTransactions.filter(tx => {
      if (startDate && tx.advance_date < startDate) return false;
      if (endDate && tx.advance_date > endDate) return false;
      if (statusFilter !== 'ALL' && tx.status !== statusFilter) return false;

      if (refSearch.trim()) {
        const q = refSearch.trim().toLowerCase();
        const matchesRef = (tx.advance_reference || '').toLowerCase().includes(q);
        const matchesNotes = (tx.advance_notes || '').toLowerCase().includes(q);
        const matchesMode = (tx.payment_mode || '').toLowerCase().includes(q);
        if (!matchesRef && !matchesNotes && !matchesMode) return false;
      }

      if (moduleFilter !== 'ALL') {
        const childAllocs = allocationsByTx.get(tx.id) || [];
        const hasModAlloc = childAllocs.some(a => a.target_module === moduleFilter);
        const hasModTotal =
          moduleFilter === 'INVOICE_DUES' ? tx.invoice_deducted > 0 : tx.cart_deducted > 0;
        if (!hasModAlloc && !hasModTotal) return false;
      }

      return true;
    });
  }, [clientTransactions, startDate, endDate, statusFilter, refSearch, moduleFilter, allocationsByTx]);

  const toggleExpand = (id: string) => {
    setExpandedTxIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleConfirmReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setActionError(null);
    setActionSuccess(null);
    setReversing(true);

    const res =
      reverseTarget.type === 'allocation'
        ? await reverseAdvanceAllocation(reverseTarget.id, reverseReason)
        : await reverseAdvanceTransaction(reverseTarget.id, reverseReason);

    setReversing(false);
    if (!res.success) {
      setActionError(res.error || 'Reversal failed.');
      return;
    }

    setActionSuccess(`Reversed ${reverseTarget.label} (${formatINR(reverseTarget.amount)}) and restored outstanding balances.`);
    setReverseTarget(null);
    setReverseReason('');
  };

  const handleExportExcel = () => {
    const rows = filteredTransactions.flatMap(tx => {
      const childAllocs = (allocationsByTx.get(tx.id) || []).filter(a =>
        moduleFilter === 'ALL' ? true : a.target_module === moduleFilter
      );
      if (childAllocs.length === 0) {
        return [
          {
            'Advance Date': tx.advance_date,
            'Client ID': tx.client_id,
            'Client Name': tx.client_name,
            'Advance Reference': tx.advance_reference || '—',
            'Payment Mode': tx.payment_mode,
            'Advance Received': tx.amount_received,
            'Invoice Deducted': tx.invoice_deducted,
            'Cart Deducted': tx.cart_deducted,
            'Total Deducted': tx.total_deducted,
            'Remaining Advance': tx.available_amount,
            'Transaction Status': tx.status,
            'Module': 'Unallocated Credit',
            'Target Record Ref': '—',
            'Target Record ID': '—',
            'Original Due': 0,
            'Deducted': 0,
            'Remaining Due': 0,
            'Allocation Date': '—',
            'Allocation Status': '—',
          },
        ];
      }
      return childAllocs.map(a => ({
        'Advance Date': tx.advance_date,
        'Client ID': tx.client_id,
        'Client Name': tx.client_name,
        'Advance Reference': tx.advance_reference || '—',
        'Payment Mode': tx.payment_mode,
        'Advance Received': tx.amount_received,
        'Invoice Deducted': tx.invoice_deducted,
        'Cart Deducted': tx.cart_deducted,
        'Total Deducted': tx.total_deducted,
        'Remaining Advance': tx.available_amount,
        'Transaction Status': tx.status,
        'Module': a.target_module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due',
        'Target Record Ref': a.record_ref || '—',
        'Target Record ID': a.target_record_id,
        'Original Due': a.original_outstanding,
        'Deducted': a.allocated_amount,
        'Remaining Due': a.remaining_outstanding,
        'Allocation Date': a.allocation_date,
        'Allocation Status': a.status,
      }));
    });

    const slug = (clientId || clientName || 'All_Clients').replace(/[^a-zA-Z0-9_-]/g, '_');
    exportToExcel(rows, `MaxPetZ_Advance_Deduction_History_${slug}`, 'Advance History');
  };

  const hasAvailableCredit = clientTransactions.some(t => t.status !== 'Reversed' && t.available_amount > 0);

  return (
    <div className="space-y-4 text-xs">
      {!schemaReady && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <div className="font-bold">Global Advance Database Schema Pending</div>
            <p className="text-[11px] mt-0.5">
              {syncError || 'Open Database & Settings -> Global Advance SQL and run the migration in Supabase SQL Editor.'}
            </p>
          </div>
        </div>
      )}

      {actionError && (
        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Filter & Action Toolbar */}
      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Search Advance Reference..."
              value={refSearch}
              onChange={e => setRefSearch(e.target.value)}
              className="pl-8 pr-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 w-44 text-xs"
            />
          </div>

          <select
            value={moduleFilter}
            onChange={e => setModuleFilter(e.target.value as 'ALL' | 'INVOICE_DUES' | 'CART_DUE')}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium"
          >
            <option value="ALL">All Modules</option>
            <option value="INVOICE_DUES">Invoice Dues</option>
            <option value="CART_DUE">Cart Due</option>
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as 'ALL' | GlobalAdvanceStatus)}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium"
          >
            <option value="ALL">All Statuses</option>
            <option value="Fully Allocated">Fully Allocated</option>
            <option value="Partially Allocated">Partially Allocated</option>
            <option value="Credit Available">Credit Available</option>
            <option value="Pending Allocation">Pending Allocation</option>
            <option value="Reversed">Reversed</option>
          </select>

          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono"
              title="From Date"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono"
              title="To Date"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenReceiveAdvance && (
            <button
              type="button"
              onClick={onOpenReceiveAdvance}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1.5 shadow-2xs"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>+ Receive Advance</span>
            </button>
          )}
          {onOpenAllocateAdvance && hasAvailableCredit && (
            <button
              type="button"
              onClick={() => onOpenAllocateAdvance()}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 shadow-2xs"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>Allocate Credit</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredTransactions.length === 0}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold flex items-center gap-1.5 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export to Excel</span>
          </button>
        </div>
      </div>

      {/* Advance History Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {filteredTransactions.length === 0 ? (
          <div className="p-8 text-center text-slate-400 italic">
            No advance transactions match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-2 w-7"></th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Advance Date</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Client ID</th>
                  <th className="py-2.5 px-2.5">Client Name</th>
                  <th className="py-2.5 px-2.5">Advance Reference</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Advance Received</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Invoice Deducted</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Cart Deducted</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Total Deducted</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Remaining Advance</th>
                  <th className="py-2.5 px-2.5 text-center">Status</th>
                  <th className="py-2.5 px-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTransactions.map(tx => {
                  const childAllocs = (allocationsByTx.get(tx.id) || []).filter(a =>
                    moduleFilter === 'ALL' ? true : a.target_module === moduleFilter
                  );
                  const isExpanded = Boolean(expandedTxIds[tx.id]);

                  return (
                    <React.Fragment key={tx.id}>
                      <tr
                        onClick={() => toggleExpand(tx.id)}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-2 text-slate-400">
                          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatDate(tx.advance_date)}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                          {tx.client_id}
                        </td>
                        <td className="py-2.5 px-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {tx.client_name}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-slate-600 dark:text-slate-300">
                          {tx.advance_reference || <span className="text-slate-400">—</span>}
                          <span className="block text-[10px] text-slate-400 font-sans">
                            {tx.payment_mode} · {tx.source_module}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatINR(tx.amount_received)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                          {formatINR(tx.invoice_deducted)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-indigo-600 dark:text-indigo-400 font-semibold">
                          {formatINR(tx.cart_deducted)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-bold">
                          {formatINR(tx.total_deducted)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-purple-600 dark:text-purple-400 font-bold">
                          {formatINR(tx.available_amount)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${STATUS_BADGE_MAP[tx.status]}`}>
                            {tx.status}
                          </span>
                        </td>
                        <td
                          className="py-2.5 px-2.5 text-right whitespace-nowrap"
                          onClick={e => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {tx.status !== 'Reversed' && tx.available_amount > 0 && onOpenAllocateAdvance && (
                              <button
                                type="button"
                                onClick={() => onOpenAllocateAdvance(tx.id)}
                                className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold hover:bg-emerald-100"
                              >
                                Allocate
                              </button>
                            )}
                            {tx.status !== 'Reversed' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionError(null);
                                  setReverseReason('');
                                  setReverseTarget({
                                    type: 'transaction',
                                    id: tx.id,
                                    label: `Advance ${tx.advance_reference || tx.advance_date}`,
                                    amount: tx.amount_received,
                                  });
                                }}
                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                                title="Reverse entire advance transaction"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/90 dark:bg-slate-950/60">
                          <td colSpan={12} className="p-3 border-t border-slate-200 dark:border-slate-800">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                                  Record-Level Deduction Breakdown ({childAllocs.length} record{childAllocs.length === 1 ? '' : 's'})
                                </span>
                                {tx.advance_notes && (
                                  <span className="text-slate-500 italic">Notes: {tx.advance_notes}</span>
                                )}
                              </div>

                              {childAllocs.length === 0 ? (
                                <p className="text-slate-400 italic py-2">
                                  No record-level deductions yet. Available credit ({formatINR(tx.available_amount)}) is held in client credit balance.
                                </p>
                              ) : (
                                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-[11px]">
                                    <thead>
                                      <tr className="bg-slate-100/80 dark:bg-slate-800/70 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                                        <th className="py-2 px-2.5">Module</th>
                                        <th className="py-2 px-2.5">Record ID</th>
                                        <th className="py-2 px-2.5 text-right">Original Due</th>
                                        <th className="py-2 px-2.5 text-right">Deducted</th>
                                        <th className="py-2 px-2.5 text-right">Remaining Due</th>
                                        <th className="py-2 px-2.5">Allocation Date</th>
                                        <th className="py-2 px-2.5 text-center">Mode</th>
                                        <th className="py-2 px-2.5 text-right">Action</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                      {childAllocs.map(al => (
                                        <tr key={al.id} className={al.status === 'REVERSED' ? 'opacity-60' : ''}>
                                          <td className="py-2 px-2.5">
                                            <span
                                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                                al.target_module === 'INVOICE_DUES'
                                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                                  : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                                              }`}
                                            >
                                              {al.target_module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due'}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5">
                                            <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                                              {al.record_ref || al.target_record_id.slice(0, 8)}
                                            </div>
                                            <div className="text-[10px] font-mono text-slate-400">
                                              {al.target_record_id.slice(0, 13)}…
                                            </div>
                                          </td>
                                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                            {formatINR(al.original_outstanding)}
                                          </td>
                                          <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                                            -{formatINR(al.allocated_amount)}
                                          </td>
                                          <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                                            {formatINR(al.remaining_outstanding)}
                                          </td>
                                          <td className="py-2 px-2.5 font-mono text-slate-500">
                                            {formatDate(al.allocation_date)}
                                          </td>
                                          <td className="py-2 px-2.5 text-center">
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                              {al.status === 'REVERSED' ? 'REVERSED' : al.allocation_type}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-right">
                                            {al.status === 'ACTIVE' ? (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setActionError(null);
                                                  setReverseReason('');
                                                  setReverseTarget({
                                                    type: 'allocation',
                                                    id: al.id,
                                                    label: `${al.target_module === 'INVOICE_DUES' ? 'Invoice' : 'Cart'} ${al.record_ref || ''}`,
                                                    amount: al.allocated_amount,
                                                  });
                                                }}
                                                className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10px] font-semibold hover:bg-rose-100"
                                              >
                                                Reverse
                                              </button>
                                            ) : (
                                              <span className="text-[10px] text-slate-400 italic" title={al.reversal_reason || ''}>
                                                Restored
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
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

      {/* Reversal Confirmation Modal */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-rose-600" />
              <span>Reverse {reverseTarget.type === 'allocation' ? 'Deduction Allocation' : 'Advance Transaction'}</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              This will restore <strong>{formatINR(reverseTarget.amount)}</strong> back to the linked outstanding record(s) and keep an immutable audit log entry. Historical rows are never deleted.
            </p>
            <form onSubmit={handleConfirmReversal} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reason for Reversal *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Wrong client ID or cancelled advance receipt"
                  value={reverseReason}
                  onChange={e => setReverseReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReverseTarget(null)}
                  disabled={reversing}
                  className="px-4 py-1.5 rounded-lg text-slate-600 dark:text-slate-400 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reversing}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
                >
                  {reversing ? 'Reversing...' : 'Confirm Reversal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
