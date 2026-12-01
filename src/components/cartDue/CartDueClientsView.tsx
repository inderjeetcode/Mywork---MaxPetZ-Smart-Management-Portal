import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  PhoneCall,
  ChevronRight,
  X,
  AlertCircle,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import { CartDueRecord } from '../../types';
import { RecordPaymentModal } from './RecordPaymentModal';
import { AddFollowupModal } from './AddFollowupModal';
import { formatCurrency, formatDate } from '../../utils/formatters';

const getClientKey = (clientId: string, clientName: string) => {
  const cleanId = (clientId || '').trim();
  return cleanId ? cleanId.toUpperCase() : `UNCLASSIFIED:${clientName.trim().toUpperCase()}`;
};

export const CartDueClientsView: React.FC = () => {
  const {
    clientSummaries,
    records,
    payments,
    followups,
    advanceCredits,
    addCartDueRecord,
    updateCartDueRecord,
    deleteCartDueRecord,
  } = useCartDue();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientKey, setSelectedClientKey] = useState<string | null>(null);
  const [clientTypeFilter, setClientTypeFilter] = useState<'all' | 'ngo' | 'normal' | 'unclassified'>('all');

  // Modals
  const [paymentRecord, setPaymentRecord] = useState<CartDueRecord | null>(null);
  const [followupClient, setFollowupClient] = useState<{ id: string; name: string } | null>(null);

  // Add/Edit Record Modal state
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<CartDueRecord | null>(null);
  const [recForm, setRecForm] = useState({
    sr_no: '',
    client_id: '',
    client_name: '',
    provider_name: '',
    record_date: new Date().toISOString().split('T')[0],
    original_amount: '',
    notes: '',
  });
  const [recSaving, setRecSaving] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [confirmDeleteRecordId, setConfirmDeleteRecordId] = useState<string | null>(null);

  const openAddRecordModal = (prefill?: { client_id?: string; client_name?: string }) => {
    setEditingRecord(null);
    setRecForm({
      sr_no: '',
      client_id: prefill?.client_id ?? '',
      client_name: prefill?.client_name ?? '',
      provider_name: '',
      record_date: new Date().toISOString().split('T')[0],
      original_amount: '',
      notes: '',
    });
    setRecError(null);
    setRecordModalOpen(true);
  };

  const openEditRecordModal = (rec: CartDueRecord) => {
    setEditingRecord(rec);
    setRecForm({
      sr_no: rec.sr_no !== undefined && rec.sr_no !== null ? String(rec.sr_no) : '',
      client_id: rec.client_id || '',
      client_name: rec.client_name,
      provider_name: rec.provider_name,
      record_date: rec.record_date,
      original_amount: String(rec.original_amount),
      notes: rec.notes || '',
    });
    setRecError(null);
    setRecordModalOpen(true);
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecError(null);
    const amount = parseFloat(recForm.original_amount);
    if (isNaN(amount) || amount < 0) {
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
        record_date: recForm.record_date,
        original_amount: amount,
        notes: recForm.notes.trim() || undefined,
      });
      setRecSaving(false);
      if (!res.success) {
        setRecError(res.error || 'Failed to update record.');
        return;
      }
      setSelectedClientKey(getClientKey(recForm.client_id, recForm.client_name));
    } else {
      const res = await addCartDueRecord({
        sr_no: recForm.sr_no.trim() || undefined,
        client_id: recForm.client_id.trim(),
        client_name: recForm.client_name.trim(),
        provider_name: recForm.provider_name.trim(),
        record_date: recForm.record_date,
        original_amount: amount,
        notes: recForm.notes.trim() || undefined,
      });
      setRecSaving(false);
      if (!res.success) {
        setRecError(res.error || 'Failed to add record.');
        return;
      }
    }

    setRecordModalOpen(false);
  };

  const handleDeleteRecord = async (id: string) => {
    setDrawerError(null);
    const res = await deleteCartDueRecord(id);
    setConfirmDeleteRecordId(null);
    if (!res.success) {
      setDrawerError(res.error || 'Failed to delete Cart Due record.');
    }
  };

  // Filtered Client Summaries
  const filteredClients = useMemo(() => {
    return clientSummaries.filter(c => {
      if (clientTypeFilter !== 'all') {
        if (clientTypeFilter === 'ngo' && c.client_type !== 'NGO') return false;
        if (clientTypeFilter === 'normal' && c.client_type !== 'NORMAL') return false;
        if (clientTypeFilter === 'unclassified' && c.client_type !== 'UNCLASSIFIED') return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          c.client_name.toLowerCase().includes(q) ||
          c.client_id.toLowerCase().includes(q) ||
          (c.ngo_name && c.ngo_name.toLowerCase().includes(q));
        if (!matches) return false;
      }

      return true;
    });
  }, [clientSummaries, searchQuery, clientTypeFilter]);

  // Selected Client Data for Detail Drawer
  const activeClientSummary = useMemo(() => {
    if (!selectedClientKey) return null;
    return (
      clientSummaries.find(c => getClientKey(c.client_id, c.client_name) === selectedClientKey) || null
    );
  }, [selectedClientKey, clientSummaries]);

  const activeClientRecords = useMemo(() => {
    if (!selectedClientKey) return [];
    return records.filter(r => getClientKey(r.client_id, r.client_name) === selectedClientKey);
  }, [selectedClientKey, records]);

  const activeClientPayments = useMemo(() => {
    if (!activeClientSummary) return [];
    const normId = activeClientSummary.client_id.trim().toUpperCase();
    if (!normId) {
      const recIds = new Set(activeClientRecords.map(r => r.id));
      return payments.filter(p => recIds.has(p.record_id));
    }
    return payments.filter(p => (p.client_id || '').trim().toUpperCase() === normId);
  }, [activeClientSummary, activeClientRecords, payments]);

  const activeClientFollowups = useMemo(() => {
    if (!activeClientSummary) return [];
    const normId = activeClientSummary.client_id.trim().toUpperCase();
    if (!normId) {
      const targetName = activeClientSummary.client_name.trim().toLowerCase();
      return followups.filter(f => f.client_name.trim().toLowerCase() === targetName);
    }
    return followups.filter(f => (f.client_id || '').trim().toUpperCase() === normId);
  }, [activeClientSummary, followups]);

  const activeClientCredit = useMemo(() => {
    if (!activeClientSummary || !activeClientSummary.client_id.trim()) return 0;
    const normId = activeClientSummary.client_id.trim().toUpperCase();
    const found = advanceCredits.find(a => a.client_id.trim().toUpperCase() === normId);
    return found ? found.available_credit : 0;
  }, [activeClientSummary, advanceCredits]);

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <span>Cart Due Client Accounts ({clientSummaries.length})</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Dedicated client directory tracking provider dues, advance credits, and collection history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Category Filter Pills */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-lg">
            {(['all', 'ngo', 'normal', 'unclassified'] as const).map(cat => (
              <button
                key={cat}
                onClick={() => setClientTypeFilter(cat)}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold capitalize transition-colors ${
                  clientTypeFilter === cat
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

          {/* Search by Client Name or Client ID */}
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search Client Name or ID..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <button
            onClick={() => openAddRecordModal()}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Cart Record</span>
          </button>
        </div>
      </div>

      {/* Clients Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        {filteredClients.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-xs">
            No matching Cart Due clients found. Import records or click &quot;Add Cart Record&quot; to build the client ledger.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="py-2.5 px-3">Client ID</th>
                  <th className="py-2.5 px-3">Client Name</th>
                  <th className="py-2.5 px-3">Associated Providers</th>
                  <th className="py-2.5 px-3 text-right">Original Cart Due</th>
                  <th className="py-2.5 px-3 text-right">Paid Amount</th>
                  <th className="py-2.5 px-3 text-right">Remaining Due</th>
                  <th className="py-2.5 px-3 text-right">Advance Credit</th>
                  <th className="py-2.5 px-3 text-center">Follow-up</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredClients.map(client => {
                  const key = getClientKey(client.client_id, client.client_name);
                  return (
                    <tr
                      key={key}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                      onClick={() => {
                        setDrawerError(null);
                        setConfirmDeleteRecordId(null);
                        setSelectedClientKey(key);
                      }}
                    >
                      <td className="py-3 px-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                        {client.client_id ? (
                          client.client_id
                        ) : (
                          <span className="text-slate-400 italic font-normal">(Missing ID)</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-1.5">
                          <span>{client.client_name}</span>
                          {client.client_type === 'NGO' ? (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              NGO
                            </span>
                          ) : client.client_type === 'UNCLASSIFIED' ? (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                              Unclassified
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                              Normal
                            </span>
                          )}
                        </div>
                        {client.ngo_name && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400 font-normal">
                            {client.ngo_name}
                          </div>
                        )}
                        <span className="block text-[10px] font-normal text-slate-400">
                          {client.record_count} total record{client.record_count === 1 ? '' : 's'} ({client.open_records_count} open)
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                        {client.providers.join(', ') || 'General Provider'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-600 dark:text-slate-400">
                        {formatCurrency(client.total_original_due)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(client.total_paid)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-blue-600 dark:text-blue-400">
                        {formatCurrency(client.remaining_due)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-purple-600 dark:text-purple-400 font-semibold">
                        {client.available_advance_credit > 0
                          ? formatCurrency(client.available_advance_credit)
                          : '—'}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                            client.followup_status === 'Overdue'
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                              : client.followup_status === 'Today'
                              ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                              : client.followup_status === 'Upcoming'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {client.followup_status === 'None' ? 'No Call' : client.followup_status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => {
                            setDrawerError(null);
                            setConfirmDeleteRecordId(null);
                            setSelectedClientKey(key);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          title="View Full Client Ledger"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Slide-over Client Detail Ledger Drawer */}
      {selectedClientKey && activeClientSummary && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl h-full flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
            {/* Drawer Header */}
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between bg-slate-50/50 dark:bg-slate-800/40">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {activeClientSummary.client_name}
                  </h3>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-semibold">
                    {activeClientSummary.client_id || 'Missing ID'}
                  </span>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                      activeClientSummary.client_type === 'NGO'
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        : activeClientSummary.client_type === 'UNCLASSIFIED'
                        ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        : 'bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                    }`}
                  >
                    {activeClientSummary.client_type}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Associated Providers: {activeClientSummary.providers.join(', ') || 'General Provider'}
                </p>
              </div>
              <button
                onClick={() => setSelectedClientKey(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Financial Summary Strip */}
            <div className="p-4 bg-slate-100/60 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Original Cart Due</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {formatCurrency(activeClientSummary.total_original_due)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Payment Received</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {formatCurrency(activeClientSummary.total_paid)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Remaining Due</span>
                <span className="font-mono font-bold text-blue-600 dark:text-blue-400 text-sm">
                  {formatCurrency(activeClientSummary.remaining_due)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Available Advance</span>
                <span className="font-mono font-bold text-purple-600 dark:text-purple-400 text-sm">
                  {formatCurrency(activeClientCredit)}
                </span>
              </div>
            </div>

            {/* Quick Action Buttons */}
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  setFollowupClient({
                    id: activeClientSummary.client_id,
                    name: activeClientSummary.client_name,
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Log Follow-up Call</span>
              </button>
              <button
                onClick={() =>
                  openAddRecordModal({
                    client_id: activeClientSummary.client_id,
                    client_name: activeClientSummary.client_name,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Cart Record</span>
              </button>
            </div>

            {/* Drawer Content Tabs / Sections */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6 text-xs">
              {drawerError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{drawerError}</span>
                </div>
              )}

              {/* 1. Outstanding / Past Cart Records */}
              <div>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider text-[11px] mb-2.5">
                  Cart Due Records ({activeClientRecords.length})
                </h4>
                <div className="space-y-2">
                  {activeClientRecords.map(r => (
                    <div
                      key={r.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {r.provider_name}
                          {r.sr_no ? (
                            <span className="ml-2 text-[10px] font-mono text-slate-400">#{r.sr_no}</span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Date: {formatDate(r.record_date)} · Status: <span className="font-semibold">{r.status}</span>
                        </p>
                        {r.notes && (
                          <p className="text-[10px] text-slate-400 italic truncate mt-0.5">{r.notes}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-bold text-blue-600 dark:text-blue-400">
                          Remaining: {formatCurrency(r.remaining_amount)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          Original: {formatCurrency(r.original_amount)}
                        </div>
                        <div className="mt-1.5 flex items-center justify-end gap-1.5">
                          {r.remaining_amount > 0 && (
                            <button
                              onClick={() => setPaymentRecord(r)}
                              className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px] border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                            >
                              Pay Due
                            </button>
                          )}
                          <button
                            onClick={() => openEditRecordModal(r)}
                            className="p-1 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Edit Record"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteRecordId === r.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDeleteRecord(r.id)}
                                className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-semibold"
                              >
                                Confirm
                              </button>
                              <button
                                onClick={() => setConfirmDeleteRecordId(null)}
                                className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteRecordId(r.id)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Delete Record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Payment History */}
              <div>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider text-[11px] mb-2.5">
                  Payment History ({activeClientPayments.length})
                </h4>
                {activeClientPayments.length === 0 ? (
                  <p className="text-slate-400 text-xs italic">No payments recorded for this client yet.</p>
                ) : (
                  <div className="space-y-2">
                    {activeClientPayments.map(p => (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                            <span>Method: {p.payment_method}</span>
                            {p.reference_no && (
                              <span className="font-mono text-[10px] text-slate-400">({p.reference_no})</span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400">
                            Date: {formatDate(p.payment_date)} {p.notes ? `· ${p.notes}` : ''}
                          </p>
                        </div>
                        <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          +{formatCurrency(p.amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 3. Follow-up History */}
              <div>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider text-[11px] mb-2.5">
                  Follow-up Log &amp; Contact History ({activeClientFollowups.length})
                </h4>
                {activeClientFollowups.length === 0 ? (
                  <p className="text-slate-400 text-xs italic">No collection calls logged for this client yet.</p>
                ) : (
                  <div className="space-y-2">
                    {activeClientFollowups.map(f => (
                      <div
                        key={f.id}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {f.contact_method} · {f.contact_result}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {formatDate(f.followup_date)}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 italic">
                          &ldquo;{f.notes}&rdquo;
                        </p>
                        {f.next_followup_date && (
                          <div className="text-[10px] font-mono text-blue-600 dark:text-blue-400 pt-1">
                            Next Call Scheduled: {formatDate(f.next_followup_date)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Cart Due Record Modal */}
      {recordModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingRecord ? 'Edit Cart Due Record' : 'Add Cart Due Record'}
              </h3>
              <button
                onClick={() => setRecordModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {recError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{recError}</span>
              </div>
            )}

            <form onSubmit={handleSaveRecord} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Client ID (TEXT)
                  </label>
                  <input
                    type="text"
                    placeholder="Blank = Unclassified"
                    value={recForm.client_id}
                    onChange={e => setRecForm(prev => ({ ...prev, client_id: e.target.value }))}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Sr.No (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 101"
                    value={recForm.sr_no}
                    onChange={e => setRecForm(prev => ({ ...prev, sr_no: e.target.value }))}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Client Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Aarav Mehta"
                  value={recForm.client_name}
                  onChange={e => setRecForm(prev => ({ ...prev, client_name: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Provider Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Dr. Rohan Sharma"
                    value={recForm.provider_name}
                    onChange={e => setRecForm(prev => ({ ...prev, provider_name: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Record Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={recForm.record_date}
                    onChange={e => setRecForm(prev => ({ ...prev, record_date: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Original Cart Due (Extension ₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="e.g. 12500"
                  value={recForm.original_amount}
                  onChange={e => setRecForm(prev => ({ ...prev, original_amount: e.target.value }))}
                  className="w-full px-3 py-2 font-mono font-bold text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Optional reference notes"
                  value={recForm.notes}
                  onChange={e => setRecForm(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRecordModalOpen(false)}
                  disabled={recSaving}
                  className="px-4 py-2 rounded-lg text-slate-600 dark:text-slate-400 font-semibold"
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

      {/* Record Payment Modal */}
      {paymentRecord && (
        <RecordPaymentModal
          record={paymentRecord}
          onClose={() => setPaymentRecord(null)}
        />
      )}

      {/* Add Follow-up Modal */}
      {followupClient && (
        <AddFollowupModal
          initialClientId={followupClient.id}
          initialClientName={followupClient.name}
          onClose={() => setFollowupClient(null)}
        />
      )}
    </div>
  );
};
