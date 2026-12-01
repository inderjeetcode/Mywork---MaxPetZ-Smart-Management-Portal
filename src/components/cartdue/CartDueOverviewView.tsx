import React, { useState, useMemo } from 'react';
import {
  IndianRupee,
  Users,
  FileSpreadsheet,
  PhoneCall,
  AlertCircle,
  Wallet,
  CreditCard,
  Plus,
  Search,
  RotateCcw,
  UploadCloud,
  X,
  Eye,
} from 'lucide-react';
import { useCartDue, CartDueClientProfile } from '../../context/CartDueContext';
import { CartDueRecord, CartDueStatus } from '../../types';
import { formatINR, formatIndianNumber, formatDate } from '../../utils/formatters';
import { CartDuePaymentModal } from './CartDuePaymentModal';
import { CartDueAdvanceModal } from './CartDueAdvanceModal';
import { CartDueClientDetailModal } from './CartDueClientDetailModal';

interface CartDueOverviewViewProps {
  onNavigateImport: () => void;
  onNavigateFollowUps: (preselectClientId?: string) => void;
}

export const CartDueOverviewView: React.FC<CartDueOverviewViewProps> = ({
  onNavigateImport,
  onNavigateFollowUps,
}) => {
  const {
    filteredRecords,
    availableProviders,
    filters,
    setFilters,
    resetFilters,
    totalCartOutstanding,
    totalCartClients,
    totalCartRecords,
    todayFollowUpsCount,
    overdueFollowUpsCount,
    totalCartCollectionReceived,
    availableAdvanceCreditTotal,
    getAllocatedAdvanceForRecord,
    getClientProfile,
    addManualRecord,
    loading,
    dbError,
  } = useCartDue();

  const [payRecord, setPayRecord] = useState<CartDueRecord | null>(null);
  const [showPayModal, setShowPayModal] = useState(false);
  const [advanceModalState, setAdvanceModalState] = useState<{
    open: boolean;
    mode: 'deposit' | 'allocate';
    clientId?: string;
  }>({ open: false, mode: 'deposit' });
  const [detailProfile, setDetailProfile] = useState<CartDueClientProfile | null>(null);

  // Add Record modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newSrNo, setNewSrNo] = useState('');
  const [newClientId, setNewClientId] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [newProvider, setNewProvider] = useState('');
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [newExtension, setNewExtension] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [savingNew, setSavingNew] = useState(false);

  const filteredSummary = useMemo(() => {
    let orig = 0;
    let rem = 0;
    filteredRecords.forEach(r => {
      orig += Number(r.original_amount) || 0;
      if (r.status !== 'Paid') rem += Number(r.remaining_amount) || 0;
    });
    return { orig, rem };
  }, [filteredRecords]);

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const amt = Number(newExtension);
    if (!newClientId.trim() || !newClientName.trim() || isNaN(amt) || amt < 0) {
      setAddError('Provide valid Client ID, Client Name, and Extension amount.');
      return;
    }
    setSavingNew(true);
    const res = await addManualRecord({
      sr_no: newSrNo.trim() || null,
      client_id: newClientId.trim(),
      client_name: newClientName.trim(),
      provider_name: newProvider.trim() || 'Unassigned',
      record_date: newDate,
      original_amount: amt,
      client_type: 'NON_NGO',
      ngo_name: null,
      import_batch_id: null,
    });
    setSavingNew(false);
    if (res.success) {
      setAddModalOpen(false);
      setNewSrNo('');
      setNewClientId('');
      setNewClientName('');
      setNewProvider('');
      setNewExtension('');
    } else {
      setAddError(res.error || 'Failed to save Cart Due record.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Quick Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cart Due Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Independent Cart Due ledger sourced from cart due auto format · Extension mapped to Outstanding Due
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setAddModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Record</span>
          </button>

          <button
            onClick={() => {
              setPayRecord(null);
              setShowPayModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Record Payment</span>
          </button>

          <button
            onClick={() => setAdvanceModalState({ open: true, mode: 'deposit' })}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 rounded-lg transition-colors"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Advance Credit</span>
          </button>

          <button
            onClick={onNavigateImport}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Import Cart Due Excel</span>
          </button>
        </div>
      </div>

      {dbError && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>{dbError}</span>
        </div>
      )}

      {/* 7 Executive Cart Due KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-xs font-semibold">Total Cart Outstanding</span>
            <IndianRupee className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 tracking-tight">
            {formatINR(totalCartOutstanding)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Remaining unpaid balance from Extension dues
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-xs font-semibold">Total Cart Collection Received</span>
            <CreditCard className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 tracking-tight">
            {formatINR(totalCartCollectionReceived)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Verified receipts in cart_due_payments
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-xs font-semibold">Available Advance Credit</span>
            <Wallet className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 tracking-tight">
            {formatINR(availableAdvanceCreditTotal)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Ready for manual allocation to dues
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-xs font-semibold">Cart Clients & Records</span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatIndianNumber(totalCartClients)}
            </span>
            <span className="text-xs text-slate-400 font-mono">
              clients · {formatIndianNumber(totalCartRecords)} records
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Unique Client IDs stored as TEXT
          </div>
        </div>
      </div>

      {/* Secondary Operational KPI Row (Today's Follow-ups, Overdue Follow-ups, Records Summary) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          onClick={() => onNavigateFollowUps()}
          className="text-left p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 transition-colors flex items-center justify-between"
        >
          <div>
            <div className="text-[11px] font-semibold text-slate-400">Today&apos;s Follow-ups</div>
            <div className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
              {todayFollowUpsCount}
            </div>
          </div>
          <PhoneCall className="w-5 h-5 text-blue-500" />
        </button>

        <button
          onClick={() => onNavigateFollowUps()}
          className="text-left p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-red-300 dark:hover:border-red-700 transition-colors flex items-center justify-between"
        >
          <div>
            <div className="text-[11px] font-semibold text-slate-400">Overdue Follow-ups</div>
            <div className="text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 mt-0.5">
              {overdueFollowUpsCount}
            </div>
          </div>
          <AlertCircle className="w-5 h-5 text-red-500" />
        </button>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-slate-400">Total Cart Records</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {formatIndianNumber(totalCartRecords)}
            </div>
          </div>
          <FileSpreadsheet className="w-5 h-5 text-slate-400" />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[210px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.search}
            onChange={e => setFilters(prev => ({ ...prev, search: e.target.value }))}
            placeholder="Search client name, Client ID, provider, Sr.No..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <select
          value={filters.provider}
          onChange={e => setFilters(prev => ({ ...prev, provider: e.target.value }))}
          className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Providers</option>
          {availableProviders.map(p => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          value={filters.status}
          onChange={e =>
            setFilters(prev => ({ ...prev, status: e.target.value as 'all' | CartDueStatus }))
          }
          className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Statuses</option>
          <option value="Outstanding">Outstanding</option>
          <option value="Partially Paid">Partially Paid</option>
          <option value="Paid">Paid</option>
        </select>

        <select
          value={filters.clientType}
          onChange={e =>
            setFilters(prev => ({ ...prev, clientType: e.target.value as 'all' | 'NGO' | 'NON_NGO' }))
          }
          className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Categories</option>
          <option value="NGO">NGO Only</option>
          <option value="NON_NGO">Non-NGO Only</option>
        </select>

        <select
          value={filters.datePreset}
          onChange={e =>
            setFilters(prev => ({
              ...prev,
              datePreset: e.target.value as typeof prev.datePreset,
            }))
          }
          className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Dates</option>
          <option value="today">Today</option>
          <option value="last_7_days">Last 7 Days</option>
          <option value="last_30_days">Last 30 Days</option>
          <option value="this_month">This Month</option>
          <option value="custom">Custom Range</option>
        </select>

        {filters.datePreset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={filters.startDate || ''}
              onChange={e => setFilters(prev => ({ ...prev, startDate: e.target.value }))}
              className="px-2 py-1 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={filters.endDate || ''}
              onChange={e => setFilters(prev => ({ ...prev, endDate: e.target.value }))}
              className="px-2 py-1 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
          </div>
        )}

        <button
          onClick={resetFilters}
          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>

        <div className="ml-auto text-[11px] font-mono text-slate-500">
          {filteredRecords.length} shown · Rem: <strong className="text-slate-800 dark:text-slate-200">{formatINR(filteredSummary.rem)}</strong>
        </div>
      </div>

      {/* Cart Due Records Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Sr.No</th>
                <th className="py-3 px-4">Client & ID</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Provider</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4 text-right">Extension (Due)</th>
                <th className="py-3 px-4 text-right">Paid + Adv</th>
                <th className="py-3 px-4 text-right">Remaining</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400 font-mono">
                    Loading Cart Due ledger from Supabase...
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center space-y-2">
                    <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                      No Cart Due records match your filters
                    </div>
                    <p className="text-xs text-slate-400">
                      Import <span className="font-mono">cart due auto format.xlsx</span> or click &quot;Add Record&quot; to begin.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRecords.map(rec => {
                  const paidWithAdv =
                    (Number(rec.paid_amount) || 0) + getAllocatedAdvanceForRecord(rec.id);
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono text-slate-500">{rec.sr_no || '—'}</td>
                      <td className="py-2.5 px-4">
                        <button
                          onClick={() => {
                            const prof = getClientProfile(rec.client_id);
                            if (prof) setDetailProfile(prof);
                          }}
                          className="text-left group"
                        >
                          <div className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                            {rec.client_name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">ID: {rec.client_id}</div>
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-[11px]">
                        {rec.client_type === 'NGO' ? (
                          <span className="font-semibold text-purple-600 dark:text-purple-400">
                            NGO · {rec.ngo_name || 'Cart NGO'}
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">Normal Client</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-700 dark:text-slate-300">
                        {rec.provider_name}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDate(rec.record_date)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatINR(rec.original_amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatINR(paidWithAdv)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                        {formatINR(rec.remaining_amount)}
                      </td>
                      <td className="py-2.5 px-4 font-semibold whitespace-nowrap">
                        <span
                          className={
                            rec.status === 'Paid'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : rec.status === 'Partially Paid'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {rec.status !== 'Paid' && (
                            <button
                              onClick={() => {
                                setPayRecord(rec);
                                setShowPayModal(true);
                              }}
                              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                            >
                              Collect
                            </button>
                          )}
                          <button
                            onClick={() => onNavigateFollowUps(rec.client_id)}
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            Follow-up
                          </button>
                          <button
                            onClick={() => {
                              const prof = getClientProfile(rec.client_id);
                              if (prof) setDetailProfile(prof);
                            }}
                            title="View Client Detail"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Manual Cart Due Record Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Add Cart Due Record
              </h3>
              <button
                onClick={() => setAddModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateRecord} className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Client id (TEXT) *
                  </label>
                  <input
                    type="text"
                    value={newClientId}
                    onChange={e => setNewClientId(e.target.value)}
                    required
                    placeholder="e.g. 00452"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Sr.No
                  </label>
                  <input
                    type="text"
                    value={newSrNo}
                    onChange={e => setNewSrNo(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Client Name *
                </label>
                <input
                  type="text"
                  value={newClientName}
                  onChange={e => setNewClientName(e.target.value)}
                  required
                  placeholder="Client full name"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Provider *
                  </label>
                  <input
                    type="text"
                    value={newProvider}
                    onChange={e => setNewProvider(e.target.value)}
                    required
                    placeholder="Doctor / Staff name"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Record Date *
                  </label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={e => setNewDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Extension (Cart Outstanding Amount ₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={newExtension}
                  onChange={e => setNewExtension(e.target.value)}
                  required
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono font-bold rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>

              {addError && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-600 dark:text-red-300">
                  {addError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg"
                >
                  {savingNew ? 'Saving...' : 'Save Cart Due Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPayModal && (
        <CartDuePaymentModal
          record={payRecord}
          onClose={() => {
            setShowPayModal(false);
            setPayRecord(null);
          }}
        />
      )}

      {/* Advance Credit Modal */}
      {advanceModalState.open && (
        <CartDueAdvanceModal
          initialMode={advanceModalState.mode}
          preselectedClientId={advanceModalState.clientId}
          onClose={() => setAdvanceModalState({ open: false, mode: 'deposit' })}
        />
      )}

      {/* Client Detail Modal */}
      {detailProfile && (
        <CartDueClientDetailModal
          profile={detailProfile}
          onClose={() => setDetailProfile(null)}
          onOpenPayModal={rec => {
            setDetailProfile(null);
            setPayRecord(rec);
            setShowPayModal(true);
          }}
          onOpenAdvanceModal={cId => {
            setDetailProfile(null);
            setAdvanceModalState({ open: true, mode: 'allocate', clientId: cId });
          }}
          onScheduleFollowUp={cId => {
            setDetailProfile(null);
            onNavigateFollowUps(cId);
          }}
        />
      )}
    </div>
  );
};
