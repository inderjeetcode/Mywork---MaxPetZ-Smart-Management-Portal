import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  Building2,
  Copy,
  Plus,
  CheckCircle2,
  AlertCircle,
  Eye,
  X,
  CreditCard,
  Wallet,
} from 'lucide-react';
import { useCartDue, CartDueClientProfile } from '../../context/CartDueContext';
import { useDues } from '../../context/DuesContext';
import { CartDueRecord } from '../../types';
import { formatINR, formatDate } from '../../utils/formatters';
import { CartDueClientDetailModal } from './CartDueClientDetailModal';
import { CartDuePaymentModal } from './CartDuePaymentModal';
import { CartDueAdvanceModal } from './CartDueAdvanceModal';

interface CartDueClientRecordsViewProps {
  onNavigateFollowUps: (preselectClientId?: string) => void;
}

export const CartDueClientRecordsView: React.FC<CartDueClientRecordsViewProps> = ({
  onNavigateFollowUps,
}) => {
  const {
    clientProfiles,
    cartNgos,
    addCartNgo,
    updateCartNgoStatus,
    copyNgosFromDues,
  } = useCartDue();
  const { ngos: duesNgos } = useDues();

  const [subView, setSubView] = useState<'clients' | 'ngos'>('clients');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'NGO' | 'NON_NGO'>('all');

  // Modals
  const [selectedProfile, setSelectedProfile] = useState<CartDueClientProfile | null>(null);
  const [payRecord, setPayRecord] = useState<CartDueRecord | null>(null);
  const [advanceClientId, setAdvanceClientId] = useState<string | null>(null);

  // Add Cart NGO Modal
  const [addNgoOpen, setAddNgoOpen] = useState(false);
  const [ngoClientId, setNgoClientId] = useState('');
  const [ngoName, setNgoName] = useState('');
  const [ngoContact, setNgoContact] = useState('');
  const [ngoPhone, setNgoPhone] = useState('');
  const [ngoEmail, setNgoEmail] = useState('');
  const [ngoNotes, setNgoNotes] = useState('');
  const [savingNgo, setSavingNgo] = useState(false);
  const [ngoFeedback, setNgoFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copying, setCopying] = useState(false);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clientProfiles.filter(c => {
      if (categoryFilter !== 'all' && c.clientType !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.clientName.toLowerCase().includes(q) ||
        c.clientId.toLowerCase().includes(q) ||
        c.providers.some(p => p.toLowerCase().includes(q)) ||
        (c.ngoName && c.ngoName.toLowerCase().includes(q))
      );
    });
  }, [clientProfiles, search, categoryFilter]);

  const handleAddCartNgo = async (e: React.FormEvent) => {
    e.preventDefault();
    setNgoFeedback(null);
    setSavingNgo(true);
    const res = await addCartNgo({
      client_id: ngoClientId.trim(),
      ngo_name: ngoName.trim(),
      contact_person: ngoContact.trim() || null,
      phone: ngoPhone.trim() || null,
      email: ngoEmail.trim() || null,
      notes: ngoNotes.trim() || null,
      status: 'ACTIVE',
    });
    setSavingNgo(false);

    if (res.success) {
      setAddNgoOpen(false);
      setNgoClientId('');
      setNgoName('');
      setNgoContact('');
      setNgoPhone('');
      setNgoEmail('');
      setNgoNotes('');
      setNgoFeedback({
        type: 'success',
        message: 'NGO added to Cart Due NGO Master and matching Cart Due records tagged automatically.',
      });
    } else {
      setNgoFeedback({ type: 'error', message: res.error || 'Failed to add Cart NGO.' });
    }
  };

  const handleCopyFromDues = async () => {
    setCopying(true);
    setNgoFeedback(null);
    const res = await copyNgosFromDues(duesNgos);
    setCopying(false);
    if (res.error) {
      setNgoFeedback({ type: 'error', message: res.error });
    } else {
      setNgoFeedback({
        type: 'success',
        message: `Copied ${res.copied} NGO(s) from Dues NGO Master (${res.skipped} already present or inactive). Independent copy created without coupling.`,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Sub-tab Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cart Due Client Records &amp; NGO Classification
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Search Cart Due clients by Name or Client ID · Independent Cart Due NGO list with one-click copy from Dues
          </p>
        </div>

        <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
          <button
            onClick={() => setSubView('clients')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subView === 'clients'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Cart Clients ({clientProfiles.length})</span>
          </button>
          <button
            onClick={() => setSubView('ngos')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subView === 'ngos'
                ? 'bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Cart NGO Master ({cartNgos.length})</span>
          </button>
        </div>
      </div>

      {ngoFeedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
            ngoFeedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          {ngoFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{ngoFeedback.message}</span>
        </div>
      )}

      {subView === 'clients' ? (
        <div className="space-y-4">
          {/* Search & Category Bar */}
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search Cart Due clients by Client Name, Client ID, Provider or NGO..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value as 'all' | 'NGO' | 'NON_NGO')}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              <option value="all">All Categories</option>
              <option value="NGO">Cart NGOs</option>
              <option value="NON_NGO">Normal Cart Clients</option>
            </select>
          </div>

          {/* Client Profiles Table */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Client Name &amp; ID</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Provider(s)</th>
                    <th className="py-3 px-4 text-right">Records</th>
                    <th className="py-3 px-4 text-right">Original Due</th>
                    <th className="py-3 px-4 text-right">Paid + Adv</th>
                    <th className="py-3 px-4 text-right">Remaining Due</th>
                    <th className="py-3 px-4 text-right">Avail. Advance</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredClients.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        No Cart Due clients found.
                      </td>
                    </tr>
                  ) : (
                    filteredClients.map(prof => {
                      const openRec =
                        prof.records.find(
                          r => r.status !== 'Paid' && (Number(r.remaining_amount) || 0) > 0
                        ) || null;
                      return (
                        <tr
                          key={prof.clientId}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                        >
                          <td className="py-2.5 px-4">
                            <button
                              onClick={() => setSelectedProfile(prof)}
                              className="text-left group"
                            >
                              <div className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                                {prof.clientName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                ID: {prof.clientId} · Latest: {formatDate(prof.latestRecordDate)}
                              </div>
                            </button>
                          </td>
                          <td className="py-2.5 px-4 text-[11px]">
                            {prof.clientType === 'NGO' ? (
                              <span className="font-semibold text-purple-600 dark:text-purple-400">
                                NGO · {prof.ngoName || 'Cart NGO'}
                              </span>
                            ) : (
                              <span className="text-slate-500">Normal Client</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 max-w-[180px] truncate">
                            {prof.providers.join(', ') || prof.primaryProvider}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {prof.recordsCount}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {formatINR(prof.originalTotal)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatINR(prof.paidTotal + prof.allocatedAdvanceTotal)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                            {formatINR(prof.remainingTotal)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                            {formatINR(prof.availableAdvanceCredit)}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => setSelectedProfile(prof)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Detail</span>
                              </button>
                              {openRec && (
                                <button
                                  onClick={() => setPayRecord(openRec)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>Pay</span>
                                </button>
                              )}
                              <button
                                onClick={() => setAdvanceClientId(prof.clientId)}
                                title="Add or Allocate Advance Credit"
                                className="text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                              >
                                <Wallet className="w-3.5 h-3.5" />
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
        </div>
      ) : (
        /* Independent Cart Due NGO Master */
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Independent Cart Due NGO Master (<span className="font-mono">cart_due_ngo_master</span>)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Maintains Cart Due NGO classification separately from Dues Management. Adding or modifying here never touches regular Invoice Dues.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleCopyFromDues}
                disabled={copying || duesNgos.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 hover:bg-purple-100 disabled:opacity-50 rounded-lg"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {copying ? 'Copying...' : `Copy NGOs from Dues (${duesNgos.filter(n => n.status === 'ACTIVE').length})`}
                </span>
              </button>
              <button
                onClick={() => setAddNgoOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Cart NGO</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Client ID (TEXT)</th>
                  <th className="py-3 px-4">NGO Name</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4 text-right">Matched Cart Records</th>
                  <th className="py-3 px-4 text-right">Cart Remaining Due</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {cartNgos.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Cart Due NGO Master is empty. Click &quot;Add Cart NGO&quot; or &quot;Copy NGOs from Dues&quot;.
                    </td>
                  </tr>
                ) : (
                  cartNgos.map(ngo => {
                    const prof = clientProfiles.find(
                      c => c.clientId.trim().toUpperCase() === ngo.client_id.trim().toUpperCase()
                    );
                    return (
                      <tr key={ngo.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {ngo.client_id}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {ngo.ngo_name}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">
                          {[ngo.contact_person, ngo.phone].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {prof?.recordsCount || 0}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                          {formatINR(prof?.remainingTotal || 0)}
                        </td>
                        <td className="py-2.5 px-4 font-semibold">
                          <span
                            className={
                              ngo.status === 'ACTIVE'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400'
                            }
                          >
                            {ngo.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            onClick={() =>
                              updateCartNgoStatus(
                                ngo.id,
                                ngo.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
                              )
                            }
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {ngo.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Cart NGO Modal */}
      {addNgoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Add NGO to Cart Due Master
              </h3>
              <button
                onClick={() => setAddNgoOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddCartNgo} className="p-5 space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Client ID (TEXT, exact match) *
                </label>
                <input
                  type="text"
                  value={ngoClientId}
                  onChange={e => setNgoClientId(e.target.value)}
                  required
                  placeholder="e.g. NGO-00042 or 00452"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  NGO Name *
                </label>
                <input
                  type="text"
                  value={ngoName}
                  onChange={e => setNgoName(e.target.value)}
                  required
                  placeholder="e.g. Friendicoes Rescue"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    value={ngoContact}
                    onChange={e => setNgoContact(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={ngoPhone}
                    onChange={e => setNgoPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={ngoEmail}
                  onChange={e => setNgoEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={ngoNotes}
                  onChange={e => setNgoNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setAddNgoOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNgo}
                  className="px-4 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50 rounded-lg"
                >
                  {savingNgo ? 'Saving...' : 'Save Cart NGO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedProfile && (
        <CartDueClientDetailModal
          profile={selectedProfile}
          onClose={() => setSelectedProfile(null)}
          onOpenPayModal={rec => {
            setSelectedProfile(null);
            setPayRecord(rec);
          }}
          onOpenAdvanceModal={cId => {
            setSelectedProfile(null);
            setAdvanceClientId(cId);
          }}
          onScheduleFollowUp={cId => {
            setSelectedProfile(null);
            onNavigateFollowUps(cId);
          }}
        />
      )}

      {payRecord && <CartDuePaymentModal record={payRecord} onClose={() => setPayRecord(null)} />}

      {advanceClientId !== null && (
        <CartDueAdvanceModal
          initialMode="deposit"
          preselectedClientId={advanceClientId}
          onClose={() => setAdvanceClientId(null)}
        />
      )}
    </div>
  );
};
