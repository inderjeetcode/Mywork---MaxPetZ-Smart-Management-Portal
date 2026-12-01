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
  CreditCard,
  Wallet,
  Download,
} from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import { useGlobalAdvance } from '../../context/GlobalAdvanceContext';
import { CartDueRecord, ClientAdvanceTransaction, GlobalAdvanceClientSummary } from '../../types';
import { normalizeClientIdKey } from '../../services/globalAdvanceEngine';
import { GlobalAdvancePreviewModal } from '../shared/GlobalAdvancePreviewModal';
import { ClientGlobalFinancialProfile } from '../shared/ClientGlobalFinancialProfile';
import { RecordPaymentModal } from './RecordPaymentModal';
import { AddFollowupModal } from './AddFollowupModal';
import { formatCurrency, formatDate, exportToExcel } from '../../utils/formatters';

const getRecordClientKey = (r: { id: string; client_id?: string | null }) => {
  const cleanId = (r.client_id || '').trim();
  return cleanId ? cleanId.toUpperCase() : `UNCLASSIFIED_REC:${r.id}`;
};

export const CartDueClientsView: React.FC = () => {
  const {
    clientSummaries,
    filteredRecords,
    payments,
    followups,
    advanceCredits,
    availableClinics,
    availableProviders,
    addCartDueRecord,
    updateCartDueRecord,
    deleteCartDueRecord,
  } = useCartDue();

  const {
    transactions: globalTransactions,
    allocations: globalAllocations,
    clientSummaries: globalClientSummaries,
  } = useGlobalAdvance();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientKey, setSelectedClientKey] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'records' | 'financial'>('records');
  const [clientTypeFilter, setClientTypeFilter] = useState<'all' | 'ngo' | 'normal' | 'unclassified'>('all');
  const [clinicFilter, setClinicFilter] = useState('ALL');
  const [providerFilter, setProviderFilter] = useState('ALL');
  const [minOutstanding, setMinOutstanding] = useState('');
  const [maxOutstanding, setMaxOutstanding] = useState('');

  // Modals
  const [paymentRecord, setPaymentRecord] = useState<CartDueRecord | null>(null);
  const [followupClient, setFollowupClient] = useState<{ id: string; name: string; provider?: string } | null>(null);

  // Global Advance Preview Modal State
  const [globalAdvanceModal, setGlobalAdvanceModal] = useState<{
    mode: 'receive' | 'allocate';
    clientId: string;
    clientName: string;
    existingTransaction?: ClientAdvanceTransaction;
  } | null>(null);
  const [globalAdvanceBanner, setGlobalAdvanceBanner] = useState<string | null>(null);

  // Add/Edit Record Modal state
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
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [confirmDeleteRecordId, setConfirmDeleteRecordId] = useState<string | null>(null);

  const openAddRecordModal = (prefill?: { client_id?: string; client_name?: string; clinic_name?: string }) => {
    setEditingRecord(null);
    setRecForm({
      sr_no: '',
      client_id: prefill?.client_id ?? '',
      client_name: prefill?.client_name ?? '',
      provider_name: '',
      clinic_name: prefill?.clinic_name && prefill.clinic_name !== 'Unassigned Clinic' ? prefill.clinic_name : '',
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
      clinic_name: rec.clinic_name || '',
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
        clinic_name: recForm.clinic_name.trim() || null,
        record_date: recForm.record_date,
        original_amount: amount,
        notes: recForm.notes.trim() || undefined,
      });
      setRecSaving(false);
      if (!res.success) {
        setRecError(res.error || 'Failed to update record.');
        return;
      }
      setSelectedClientKey(
        getRecordClientKey({ id: editingRecord.id, client_id: recForm.client_id })
      );
    } else {
      const res = await addCartDueRecord({
        sr_no: recForm.sr_no.trim() || undefined,
        client_id: recForm.client_id.trim(),
        client_name: recForm.client_name.trim(),
        provider_name: recForm.provider_name.trim(),
        clinic_name: recForm.clinic_name.trim() || null,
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
    const minVal = minOutstanding.trim() !== '' ? parseFloat(minOutstanding) : null;
    const maxVal = maxOutstanding.trim() !== '' ? parseFloat(maxOutstanding) : null;

    return clientSummaries.filter(c => {
      if (clientTypeFilter !== 'all') {
        if (clientTypeFilter === 'ngo' && c.client_type !== 'NGO') return false;
        if (clientTypeFilter === 'normal' && c.client_type !== 'NORMAL') return false;
        if (clientTypeFilter === 'unclassified' && c.client_type !== 'UNCLASSIFIED') return false;
      }

      if (clinicFilter !== 'ALL') {
        const clientClinics = c.clinics || c.clinic_name.split(',').map(s => s.trim()).filter(Boolean);
        if (!clientClinics.includes(clinicFilter)) {
          return false;
        }
      }

      if (providerFilter !== 'ALL' && !c.providers.includes(providerFilter)) {
        return false;
      }

      if (minVal !== null && !isNaN(minVal) && c.remaining_due < minVal) {
        return false;
      }
      if (maxVal !== null && !isNaN(maxVal) && c.remaining_due > maxVal) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          c.client_name.toLowerCase().includes(q) ||
          c.client_id.toLowerCase().includes(q) ||
          c.clinic_name.toLowerCase().includes(q) ||
          (c.ngo_name && c.ngo_name.toLowerCase().includes(q));
        if (!matches) return false;
      }

      return true;
    });
  }, [clientSummaries, searchQuery, clientTypeFilter, clinicFilter, providerFilter, minOutstanding, maxOutstanding]);

  // Selected Client Data for Detail Drawer
  const activeClientSummary = useMemo(() => {
    if (!selectedClientKey) return null;
    return clientSummaries.find(c => c.client_key === selectedClientKey) || null;
  }, [selectedClientKey, clientSummaries]);

  const activeClientRecords = useMemo(() => {
    if (!selectedClientKey) return [];
    return filteredRecords.filter(r => getRecordClientKey(r) === selectedClientKey);
  }, [selectedClientKey, filteredRecords]);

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
      const recIds = new Set(activeClientRecords.map(r => r.id));
      return followups.filter(f => (f.record_id ? recIds.has(f.record_id) : false));
    }
    return followups.filter(f => (f.client_id || '').trim().toUpperCase() === normId);
  }, [activeClientSummary, activeClientRecords, followups]);

  const globalClientMap = useMemo(() => {
    const map = new Map<string, GlobalAdvanceClientSummary>();
    globalClientSummaries.forEach(item => {
      map.set(item.normalizedClientId, item);
    });
    return map;
  }, [globalClientSummaries]);

  const activeGlobalTxByClient = useMemo(() => {
    const map = new Map<string, ClientAdvanceTransaction>();
    const sorted = [...globalTransactions]
      .filter(
        t =>
          Number(t.available_amount) > 0 &&
          t.review_status !== 'NEEDS_REVIEW' &&
          t.review_status !== 'REJECTED'
      )
      .sort((a, b) => a.advance_date.localeCompare(b.advance_date));
    for (const tx of sorted) {
      const key = normalizeClientIdKey(tx.client_id);
      if (key && !map.has(key)) {
        map.set(key, tx);
      }
    }
    return map;
  }, [globalTransactions]);

  const activeClientGlobalSummary = useMemo(() => {
    if (!activeClientSummary || !activeClientSummary.client_id.trim()) return null;
    return globalClientMap.get(normalizeClientIdKey(activeClientSummary.client_id)) || null;
  }, [activeClientSummary, globalClientMap]);

  const activeClientGlobalCredit = useMemo(() => {
    if (!activeClientSummary || !activeClientSummary.client_id.trim()) return 0;
    const normKey = normalizeClientIdKey(activeClientSummary.client_id);
    const centralBal = globalClientMap.get(normKey)?.availableAdvanceCredit ?? 0;
    if (centralBal > 0) return centralBal;
    const legacy = advanceCredits.find(a => normalizeClientIdKey(a.client_id) === normKey);
    return legacy ? legacy.available_credit : 0;
  }, [activeClientSummary, globalClientMap, advanceCredits]);

  const activeClientGlobalAllocations = useMemo(() => {
    if (!activeClientSummary || !activeClientSummary.client_id.trim()) return [];
    const normKey = normalizeClientIdKey(activeClientSummary.client_id);
    return globalAllocations.filter(al => normalizeClientIdKey(al.client_id) === normKey);
  }, [activeClientSummary, globalAllocations]);

  const openGlobalAdvanceModalForClient = (
    clientId: string,
    clientName: string,
    preferAllocate = false
  ) => {
    const normKey = normalizeClientIdKey(clientId);
    const existingTx = normKey ? activeGlobalTxByClient.get(normKey) : undefined;
    const globalSum = normKey ? globalClientMap.get(normKey) : undefined;
    if (preferAllocate && existingTx && (globalSum?.combinedOutstanding ?? 0) > 0) {
      setGlobalAdvanceModal({
        mode: 'allocate',
        clientId: existingTx.client_id,
        clientName: existingTx.client_name,
        existingTransaction: existingTx,
      });
    } else {
      setGlobalAdvanceModal({
        mode: 'receive',
        clientId,
        clientName,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <span>Cart Due Client Management ({filteredClients.length})</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consolidated exclusively by normalized Client ID — records with blank Client IDs remain isolated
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

            {filteredClients.length > 0 && (
              <button
                onClick={() =>
                  exportToExcel(
                    filteredClients.map(c => ({
                      'Client ID': c.client_id || '(Missing ID)',
                      'Client Name': c.client_name,
                      Category: c.client_type,
                      'NGO Name': c.ngo_name || '',
                      'Clinic Name': c.clinic_name,
                      Providers: c.providers.join(', '),
                      Records: c.record_count,
                      'Original Due': c.total_original_due,
                      Collections: c.total_collections_received,
                      'Remaining Cart Due': c.remaining_due,
                      'Follow-up Status': c.followup_status || 'None',
                      'Client Status': c.client_status,
                    })),
                    `Cart_Due_Clients_${new Date().toISOString().split('T')[0]}`,
                    'Cart Due Clients'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Clients</span>
              </button>
            )}

            <button
              onClick={() => openAddRecordModal()}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Cart Record</span>
            </button>
          </div>
        </div>

        {/* Local Search, Clinic, Provider & Amount Range Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search Client Name, Client ID, NGO, or Clinic..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <select
            value={clinicFilter}
            onChange={e => setClinicFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Clinics ({availableClinics.length})</option>
            {availableClinics.map(cl => (
              <option key={cl} value={cl}>
                {cl}
              </option>
            ))}
          </select>

          <select
            value={providerFilter}
            onChange={e => setProviderFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Providers ({availableProviders.length})</option>
            {availableProviders.map(pr => (
              <option key={pr} value={pr}>
                {pr}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              placeholder="Min Due ₹"
              value={minOutstanding}
              onChange={e => setMinOutstanding(e.target.value)}
              className="w-1/2 px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <input
              type="number"
              placeholder="Max Due ₹"
              value={maxOutstanding}
              onChange={e => setMaxOutstanding(e.target.value)}
              className="w-1/2 px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>
      </div>

      {globalAdvanceBanner && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{globalAdvanceBanner}</span>
          </div>
          <button
            onClick={() => setGlobalAdvanceBanner(null)}
            className="text-emerald-600 hover:text-emerald-800 text-xs font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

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
                  <th className="py-2.5 px-3">Client &amp; Category</th>
                  <th className="py-2.5 px-3">Clinic Name</th>
                  <th className="py-2.5 px-3">Providers</th>
                  <th className="py-2.5 px-3 text-right">Records</th>
                  <th className="py-2.5 px-3 text-right">Original Due</th>
                  <th className="py-2.5 px-3 text-right">Collections</th>
                  <th className="py-2.5 px-3 text-right">Remaining Cart</th>
                  <th className="py-2.5 px-3 text-right">Combined Due</th>
                  <th className="py-2.5 px-3 text-right">Global Advance</th>
                  <th className="py-2.5 px-3">Follow-up</th>
                  <th className="py-2.5 px-3 text-center">Client Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredClients.map(client => {
                  const firstOpenRecord = filteredRecords.find(
                    r => getRecordClientKey(r) === client.client_key && r.remaining_amount > 0
                  );
                  const normKey = normalizeClientIdKey(client.client_id);
                  const globalSum = normKey ? globalClientMap.get(normKey) : undefined;
                  const combinedDue = globalSum ? globalSum.combinedOutstanding : client.remaining_due;
                  const globalCredit =
                    globalSum && globalSum.availableAdvanceCredit > 0
                      ? globalSum.availableAdvanceCredit
                      : client.available_advance_credit;
                  const hasActiveCentralTx = !!(normKey && activeGlobalTxByClient.has(normKey));
                  return (
                    <tr
                      key={client.client_key}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                      onClick={() => {
                        setDrawerError(null);
                        setConfirmDeleteRecordId(null);
                        setDrawerTab('records');
                        setSelectedClientKey(client.client_key);
                      }}
                    >
                      <td className="py-3 px-3 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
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
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`text-[11px] ${
                            client.clinic_source === 'UNASSIGNED'
                              ? 'text-slate-400 italic'
                              : 'text-sky-700 dark:text-sky-300 font-medium'
                          }`}
                        >
                          {client.clinic_name}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-400 max-w-[160px] truncate">
                        {client.providers.join(', ') || 'General Provider'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {client.record_count}
                        <span className="block text-[10px] text-slate-400">({client.open_records_count} open)</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatCurrency(client.total_original_due)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(client.total_collections_received)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                        {formatCurrency(client.remaining_due)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(combinedDue)}
                        {globalSum && globalSum.invoiceOutstanding > 0 && (
                          <span className="block text-[10px] font-normal text-amber-600 dark:text-amber-400">
                            +{formatCurrency(globalSum.invoiceOutstanding)} Inv
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-purple-600 dark:text-purple-400 font-semibold">
                        {globalCredit > 0 ? formatCurrency(globalCredit) : '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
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
                        {(client.next_followup_date || client.last_followup_date) && (
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                            {client.next_followup_date
                              ? `Next: ${formatDate(client.next_followup_date)}`
                              : `Last: ${formatDate(client.last_followup_date!)}`}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                            client.client_status === 'Cleared'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : client.client_status === 'Overdue Follow-up'
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                              : client.client_status === 'Partial Payment'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                              : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {client.client_status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          {firstOpenRecord && (
                            <button
                              onClick={() => setPaymentRecord(firstOpenRecord)}
                              className="p-1 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                              title="Record Payment"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() =>
                              openGlobalAdvanceModalForClient(
                                client.client_id,
                                client.client_name,
                                hasActiveCentralTx && combinedDue > 0
                              )
                            }
                            className="p-1 rounded text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/50"
                            title={
                              hasActiveCentralTx && combinedDue > 0
                                ? 'Allocate Global Advance Credit (Invoice + Cart Due)'
                                : 'Receive / Preview Global Advance'
                            }
                          >
                            <Wallet className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              setFollowupClient({
                                id: client.client_id,
                                name: client.client_name,
                                provider: client.providers[0],
                              })
                            }
                            className="p-1 rounded text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                            title="Log Follow-up"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              setDrawerError(null);
                              setConfirmDeleteRecordId(null);
                              setDrawerTab('records');
                              setSelectedClientKey(client.client_key);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            title="View Full Client Ledger"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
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
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl h-full flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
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
                  Clinic: {activeClientSummary.clinic_name} · Providers: {activeClientSummary.providers.join(', ') || 'General Provider'}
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
            <div className="p-4 bg-slate-100/60 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Original Cart Due</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {formatCurrency(activeClientSummary.total_original_due)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Cart Collections</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {formatCurrency(activeClientSummary.total_collections_received)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Cart Remaining</span>
                <span className="font-mono font-bold text-blue-600 dark:text-blue-400 text-sm">
                  {formatCurrency(activeClientSummary.remaining_due)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Combined Due (Inv+Cart)</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-sm">
                  {formatCurrency(activeClientGlobalSummary ? activeClientGlobalSummary.combinedOutstanding : activeClientSummary.remaining_due)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-medium">Global Avail. Advance</span>
                <span className="font-mono font-bold text-purple-600 dark:text-purple-400 text-sm">
                  {formatCurrency(activeClientGlobalCredit)}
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
                    provider: activeClientSummary.providers[0],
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
                    clinic_name: activeClientSummary.clinic_name,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Cart Record</span>
              </button>
              <button
                onClick={() => {
                  const normKey = normalizeClientIdKey(activeClientSummary.client_id);
                  const hasActiveTx = !!(normKey && activeGlobalTxByClient.has(normKey));
                  const combinedOut = activeClientGlobalSummary?.combinedOutstanding ?? activeClientSummary.remaining_due;
                  openGlobalAdvanceModalForClient(
                    activeClientSummary.client_id,
                    activeClientSummary.client_name,
                    hasActiveTx && combinedOut > 0
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>
                  {activeClientGlobalSummary &&
                  activeClientGlobalSummary.availableAdvanceCredit > 0 &&
                  activeClientGlobalSummary.combinedOutstanding > 0
                    ? 'Allocate Global Advance'
                    : 'Receive Global Advance'}
                </span>
              </button>
            </div>

            {/* Drawer Tab Switcher */}
            <div className="px-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-slate-900 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setDrawerTab('records')}
                className={`px-3 py-2.5 border-b-2 transition-colors whitespace-nowrap ${
                  drawerTab === 'records'
                    ? 'border-indigo-600 text-indigo-700 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Records &amp; Collections ({activeClientRecords.length})
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('financial')}
                className={`px-3 py-2.5 border-b-2 transition-colors whitespace-nowrap ${
                  drawerTab === 'financial'
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Financial Overview &amp; Advance History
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

              {drawerTab === 'financial' ? (
                <ClientGlobalFinancialProfile
                  clientId={activeClientSummary.client_id}
                  clientName={activeClientSummary.client_name}
                  onRequestReceiveAdvance={() =>
                    setGlobalAdvanceModal({
                      mode: 'receive',
                      clientId: activeClientSummary.client_id,
                      clientName: activeClientSummary.client_name,
                    })
                  }
                  onRequestAllocateAdvance={txn =>
                    setGlobalAdvanceModal({
                      mode: 'allocate',
                      clientId: txn.client_id,
                      clientName: txn.client_name,
                      existingTransaction: txn,
                    })
                  }
                />
              ) : (
                <>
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
                          Date: {formatDate(r.record_date)} · Clinic: {r.resolved_clinic_name || 'Unassigned Clinic'} · Status: <span className="font-semibold">{r.status}</span>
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

              {/* 2b. Cross-Module Global Advance Allocations */}
              {activeClientGlobalAllocations.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider text-[11px] mb-2.5">
                    Cross-Module Global Advance Allocations ({activeClientGlobalAllocations.length})
                  </h4>
                  <div className="space-y-2">
                    {activeClientGlobalAllocations.map(al => (
                      <div
                        key={al.id}
                        className="p-2.5 rounded-lg border border-purple-200 dark:border-purple-900/60 bg-purple-50/50 dark:bg-purple-950/20 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                            <span>
                              {al.target_module === 'INVOICE_DUES' ? 'Invoice Dues' : 'Cart Due'} ·{' '}
                              {al.target_record_ref || al.target_record_id}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            Allocated {formatDate(al.allocation_date)}
                            {al.target_record_date ? ` · Due Date ${formatDate(al.target_record_date)}` : ''}
                            {al.notes ? ` · ${al.notes}` : ''}
                          </p>
                        </div>
                        <div className="font-mono font-bold text-purple-600 dark:text-purple-400">
                          {formatCurrency(al.allocated_amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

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
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Global Client Advance Receive / Allocate Modal */}
      {globalAdvanceModal && (
        <GlobalAdvancePreviewModal
          mode={globalAdvanceModal.mode}
          initialClientId={globalAdvanceModal.clientId}
          initialClientName={globalAdvanceModal.clientName}
          existingTransaction={globalAdvanceModal.existingTransaction}
          onClose={() => setGlobalAdvanceModal(null)}
          onSuccess={msg => {
            setGlobalAdvanceBanner(msg);
          }}
        />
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Clinic Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. MaxPetZ South Delhi"
                    value={recForm.clinic_name}
                    onChange={e => setRecForm(prev => ({ ...prev, clinic_name: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Original Cart Due (₹) *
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
          initialProviderName={followupClient.provider}
          onClose={() => setFollowupClient(null)}
        />
      )}
    </div>
  );
};
