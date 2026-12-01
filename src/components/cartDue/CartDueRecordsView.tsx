import React, { useState, useEffect, useCallback } from 'react';
import {
  FileSpreadsheet,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Eye,
  Edit2,
  Trash2,
  CreditCard,
  PhoneCall,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useCartDue, PaginatedCartDueRecordsParams } from '../../context/CartDueContext';
import { CartDueRecord } from '../../types';
import { exportCartDueRecordsToExcel } from '../../services/cartDueImportService';
import { RecordPaymentModal } from './RecordPaymentModal';
import { AddFollowupModal } from './AddFollowupModal';
import { formatCurrency, formatDate } from '../../utils/formatters';

type SortField = PaginatedCartDueRecordsParams['sortBy'];

export const CartDueRecordsView: React.FC = () => {
  const {
    records,
    filteredRecords,
    payments,
    followups,
    filters,
    fetchPaginatedCartDueRecords,
    addCartDueRecord,
    updateCartDueRecord,
    deleteCartDueRecord,
  } = useCartDue();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortBy, setSortBy] = useState<SortField>('record_date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [rows, setRows] = useState<CartDueRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loadingPage, setLoadingPage] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);

  // Modals
  const [detailsRecord, setDetailsRecord] = useState<CartDueRecord | null>(null);
  const [paymentRecord, setPaymentRecord] = useState<CartDueRecord | null>(null);
  const [followupTarget, setFollowupTarget] = useState<CartDueRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add / Edit Record Modal
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<CartDueRecord | null>(null);
  const [recForm, setRecForm] = useState({
    sr_no: '',
    client_id: '',
    client_name: '',
    provider_name: '',
    clinic_name: '',
    record_date: new Date().toISOString().split('T')[0],
    original_amount: '',
    notes: '',
  });
  const [recSaving, setRecSaving] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);

  const loadPage = useCallback(async () => {
    setLoadingPage(true);
    setQueryError(null);
    const res = await fetchPaginatedCartDueRecords({
      page,
      pageSize,
      sortBy,
      sortDir,
      search: filters.search,
      clientIdSearch: filters.clientIdSearch,
      providerSearch: filters.providerSearch,
      providers: filters.providers,
      clinics: filters.clinics,
      statuses: filters.statuses,
      clientType: filters.clientType,
      datePreset: filters.datePreset,
      startDate: filters.startDate,
      endDate: filters.endDate,
    });
    setRows(res.rows);
    setTotalCount(res.totalCount);
    if (res.error) setQueryError(res.error);
    setLoadingPage(false);
  }, [page, pageSize, sortBy, sortDir, filters, fetchPaginatedCartDueRecords]);

  useEffect(() => {
    loadPage();
  }, [loadPage, records]);

  // Reset to page 1 when filters or pageSize change
  useEffect(() => {
    setPage(1);
  }, [filters, pageSize]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'client_name' || field === 'provider_name' || field === 'clinic_name' ? 'asc' : 'desc');
    }
  };

  const openAddModal = () => {
    setEditingRecord(null);
    setRecForm({
      sr_no: '',
      client_id: '',
      client_name: '',
      provider_name: '',
      clinic_name: '',
      record_date: new Date().toISOString().split('T')[0],
      original_amount: '',
      notes: '',
    });
    setRecError(null);
    setRecordModalOpen(true);
  };

  const openEditModal = (r: CartDueRecord) => {
    setEditingRecord(r);
    setRecForm({
      sr_no: r.sr_no !== undefined && r.sr_no !== null ? String(r.sr_no) : '',
      client_id: r.client_id || '',
      client_name: r.client_name,
      provider_name: r.provider_name,
      clinic_name: r.clinic_name || '',
      record_date: r.record_date,
      original_amount: String(r.original_amount),
      notes: r.notes || '',
    });
    setRecError(null);
    setRecordModalOpen(true);
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecError(null);
    const amt = parseFloat(recForm.original_amount);
    if (isNaN(amt) || amt < 0) {
      setRecError('Original Cart Due amount must be 0 or greater.');
      return;
    }

    setRecSaving(true);
    if (editingRecord) {
      const res = await updateCartDueRecord(editingRecord.id, {
        sr_no: recForm.sr_no.trim() || undefined,
        client_id: recForm.client_id.trim(),
        client_name: recForm.client_name.trim(),
        provider_name: recForm.provider_name.trim(),
        clinic_name: recForm.clinic_name.trim() || null,
        record_date: recForm.record_date,
        original_amount: amt,
        notes: recForm.notes.trim() || undefined,
      });
      setRecSaving(false);
      if (!res.success) {
        setRecError(res.error || 'Failed to update record.');
        return;
      }
    } else {
      const res = await addCartDueRecord({
        sr_no: recForm.sr_no.trim() || undefined,
        client_id: recForm.client_id.trim(),
        client_name: recForm.client_name.trim(),
        provider_name: recForm.provider_name.trim(),
        clinic_name: recForm.clinic_name.trim() || null,
        record_date: recForm.record_date,
        original_amount: amt,
        notes: recForm.notes.trim() || undefined,
      });
      setRecSaving(false);
      if (!res.success) {
        setRecError(res.error || 'Failed to create record.');
        return;
      }
    }
    setRecordModalOpen(false);
  };

  const handleDelete = async (id: string) => {
    setQueryError(null);
    const res = await deleteCartDueRecord(id);
    setConfirmDeleteId(null);
    if (!res.success) {
      setQueryError(res.error || 'Failed to delete record.');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Sr.No',
      'Record Date',
      'Client ID',
      'Client Name',
      'Category',
      'NGO Name',
      'Provider',
      'Clinic Name',
      'Clinic Source',
      'Original Amount',
      'Paid Amount',
      'Remaining Amount',
      'Status',
    ];
    const csvRows = filteredRecords.map(r => [
      r.sr_no ?? '',
      r.record_date,
      `"${(r.client_id || '').replace(/"/g, '""')}"`,
      `"${r.client_name.replace(/"/g, '""')}"`,
      r.client_type || '',
      `"${(r.ngo_name || '').replace(/"/g, '""')}"`,
      `"${r.provider_name.replace(/"/g, '""')}"`,
      `"${(r.resolved_clinic_name || 'Unassigned Clinic').replace(/"/g, '""')}"`,
      r.clinic_source || 'UNASSIGNED',
      r.original_amount.toFixed(2),
      r.paid_amount.toFixed(2),
      r.remaining_amount.toFixed(2),
      r.status,
    ]);
    const csv = [headers.join(','), ...csvRows.map(c => c.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cart_due_records_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const detailsPayments = detailsRecord
    ? payments.filter(p => p.record_id === detailsRecord.id)
    : [];

  const detailsFollowups = detailsRecord
    ? followups.filter(f => {
        if (f.record_id === detailsRecord.id) return true;
        const normRecId = (detailsRecord.client_id || '').trim().toUpperCase();
        if (normRecId) return (f.client_id || '').trim().toUpperCase() === normRecId;
        return f.client_name.trim().toLowerCase() === detailsRecord.client_name.trim().toLowerCase();
      })
    : [];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Cart Due Records Ledger ({totalCount})</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Paginated Cart Due records ledger backed directly by Supabase <span className="font-mono">cart_due_records</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openAddModal}
            className="px-3 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Cart Record</span>
          </button>
          {filteredRecords.length > 0 && (
            <>
              <button
                onClick={handleExportCsv}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                onClick={() => exportCartDueRecordsToExcel(filteredRecords)}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
            </>
          )}
        </div>
      </div>

      {queryError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{queryError}</span>
        </div>
      )}

      {/* Main Paginated Records Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-500">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={e => setPageSize(Number(e.target.value))}
              className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
            >
              {[15, 25, 50, 100].map(sz => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
            {loadingPage && <span className="text-blue-600 animate-pulse">Loading...</span>}
            <span>
              Page {page} of {totalPages} ({totalCount} total)
            </span>
          </div>
        </div>

        {rows.length === 0 && !loadingPage ? (
          <div className="p-12 text-center text-slate-500 text-xs">
            No Cart Due records match your active filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="py-2.5 px-3">Sr.No</th>
                  <th
                    onClick={() => toggleSort('record_date')}
                    className="py-2.5 px-3 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1">
                      Date <ArrowUpDown className="w-3 h-3" />
                    </span>
                  </th>
                  <th className="py-2.5 px-3">Client ID</th>
                  <th
                    onClick={() => toggleSort('client_name')}
                    className="py-2.5 px-3 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1">
                      Client &amp; Category <ArrowUpDown className="w-3 h-3" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('provider_name')}
                    className="py-2.5 px-3 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1">
                      Provider <ArrowUpDown className="w-3 h-3" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('clinic_name')}
                    className="py-2.5 px-3 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1">
                      Clinic Name <ArrowUpDown className="w-3 h-3" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('original_amount')}
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1 justify-end">
                      Original (Ext) <ArrowUpDown className="w-3 h-3" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('paid_amount')}
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1 justify-end">
                      Paid <ArrowUpDown className="w-3 h-3" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('remaining_amount')}
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1 justify-end">
                      Remaining <ArrowUpDown className="w-3 h-3" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('status')}
                    className="py-2.5 px-3 text-center cursor-pointer hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1 justify-center">
                      Status <ArrowUpDown className="w-3 h-3" />
                    </span>
                  </th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r, idx) => (
                  <tr
                    key={r.id}
                    onClick={() => setDetailsRecord(r)}
                    className="hover:bg-slate-50/75 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                      {r.sr_no ?? (page - 1) * pageSize + idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDate(r.record_date)}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {r.client_id ? (
                        r.client_id
                      ) : (
                        <span className="text-slate-400 italic font-normal">(Missing ID)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span>{r.client_name}</span>
                        {r.client_type === 'NGO' ? (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            NGO
                          </span>
                        ) : r.client_type === 'UNCLASSIFIED' ? (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                            Unclassified
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                            Normal
                          </span>
                        )}
                      </div>
                      {r.ngo_name && (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400 font-normal">
                          {r.ngo_name}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{r.provider_name}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`text-[11px] ${
                          r.clinic_source === 'UNASSIGNED'
                            ? 'text-slate-400 italic'
                            : 'text-sky-700 dark:text-sky-300 font-medium'
                        }`}
                      >
                        {r.resolved_clinic_name || 'Unassigned Clinic'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatCurrency(r.original_amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(r.paid_amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                      {formatCurrency(r.remaining_amount)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                          r.status === 'Paid'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : r.status === 'Partial'
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                            : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setDetailsRecord(r)}
                          className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Record Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {r.remaining_amount > 0 && (
                          <button
                            onClick={() => setPaymentRecord(r)}
                            className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Record Payment"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => setFollowupTarget(r)}
                          className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Log Follow-up"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => openEditModal(r)}
                          className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit Record"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === r.id ? (
                          <div className="inline-flex items-center gap-1 ml-1">
                            <button
                              onClick={() => handleDelete(r.id)}
                              className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-semibold"
                            >
                              Delete
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(r.id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Delete Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

        {/* Pagination Controls */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <div className="text-slate-500 font-mono text-[11px]">
            Showing {totalCount === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount}
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Record Details Modal */}
      {detailsRecord && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[88vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {detailsRecord.client_name} · {detailsRecord.provider_name}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                  Client ID: {detailsRecord.client_id || 'Missing ID'} · Clinic: {detailsRecord.resolved_clinic_name || 'Unassigned Clinic'} ({detailsRecord.clinic_source || 'UNASSIGNED'})
                </p>
              </div>
              <button
                onClick={() => setDetailsRecord(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 grid grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-[10px] text-slate-400 block">Original Due</span>
                <span className="font-mono font-bold text-sm">{formatCurrency(detailsRecord.original_amount)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Paid Amount</span>
                <span className="font-mono font-bold text-sm text-emerald-600">{formatCurrency(detailsRecord.paid_amount)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Remaining Due</span>
                <span className="font-mono font-bold text-sm text-blue-600">{formatCurrency(detailsRecord.remaining_amount)}</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <div>
                <h4 className="font-bold uppercase tracking-wider text-[11px] text-slate-500 mb-2">
                  Linked Payments ({detailsPayments.length})
                </h4>
                {detailsPayments.length === 0 ? (
                  <p className="text-slate-400 italic">No payment transactions linked to this record yet.</p>
                ) : (
                  <div className="space-y-2">
                    {detailsPayments.map(p => (
                      <div key={p.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <div>
                          <div className="font-semibold">{p.payment_method} {p.reference_no ? `(${p.reference_no})` : ''}</div>
                          <div className="text-[10px] text-slate-400">{formatDate(p.payment_date)} {p.notes ? `· ${p.notes}` : ''}</div>
                        </div>
                        <span className="font-mono font-bold text-emerald-600">+{formatCurrency(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-bold uppercase tracking-wider text-[11px] text-slate-500 mb-2">
                  Related Follow-ups ({detailsFollowups.length})
                </h4>
                {detailsFollowups.length === 0 ? (
                  <p className="text-slate-400 italic">No follow-ups logged for this record or client.</p>
                ) : (
                  <div className="space-y-2">
                    {detailsFollowups.map(f => (
                      <div key={f.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30">
                        <div className="flex justify-between font-semibold">
                          <span>{f.contact_method} · {f.contact_result}</span>
                          <span className="font-mono text-[10px] text-slate-400">{formatDate(f.followup_date)}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 italic mt-1">&ldquo;{f.notes}&rdquo;</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Record Modal */}
      {recordModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingRecord ? 'Edit Cart Due Record' : 'Add Cart Due Record'}
              </h3>
              <button
                onClick={() => setRecordModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {recError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                {recError}
              </div>
            )}

            <form onSubmit={handleSaveRecord} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Client ID (TEXT)</label>
                  <input
                    type="text"
                    placeholder="Blank = Unclassified"
                    value={recForm.client_id}
                    onChange={e => setRecForm(prev => ({ ...prev, client_id: e.target.value }))}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Sr.No (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. 101"
                    value={recForm.sr_no}
                    onChange={e => setRecForm(prev => ({ ...prev, sr_no: e.target.value }))}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1">Client Name *</label>
                <input
                  type="text"
                  required
                  value={recForm.client_name}
                  onChange={e => setRecForm(prev => ({ ...prev, client_name: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Provider Name *</label>
                  <input
                    type="text"
                    required
                    value={recForm.provider_name}
                    onChange={e => setRecForm(prev => ({ ...prev, provider_name: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Record Date *</label>
                  <input
                    type="date"
                    required
                    value={recForm.record_date}
                    onChange={e => setRecForm(prev => ({ ...prev, record_date: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Clinic Name</label>
                  <input
                    type="text"
                    placeholder="e.g. MaxPetZ South Delhi"
                    value={recForm.clinic_name}
                    onChange={e => setRecForm(prev => ({ ...prev, clinic_name: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Original Cart Due (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={recForm.original_amount}
                    onChange={e => setRecForm(prev => ({ ...prev, original_amount: e.target.value }))}
                    className="w-full px-3 py-2 font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={recForm.notes}
                  onChange={e => setRecForm(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRecordModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-500 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recSaving}
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{recSaving ? 'Saving...' : editingRecord ? 'Save Changes' : 'Create Record'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {paymentRecord && (
        <RecordPaymentModal
          record={paymentRecord}
          onClose={() => setPaymentRecord(null)}
        />
      )}

      {/* Follow-up Modal */}
      {followupTarget && (
        <AddFollowupModal
          initialClientId={followupTarget.client_id}
          initialClientName={followupTarget.client_name}
          initialProviderName={followupTarget.provider_name}
          initialRecordId={followupTarget.id}
          onClose={() => setFollowupTarget(null)}
        />
      )}
    </div>
  );
};
