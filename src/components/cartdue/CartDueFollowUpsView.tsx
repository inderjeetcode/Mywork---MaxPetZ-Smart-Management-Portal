import React, { useState, useMemo, useEffect } from 'react';
import {
  PhoneCall,
  Calendar,
  Clock,
  AlertCircle,
  CheckCircle2,
  Plus,
  Bell,
  MessageSquarePlus,
  Search,
  X,
} from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import { CartDueFollowUp, ContactMethod, ContactResult } from '../../types';
import { formatINR, formatDate } from '../../utils/formatters';

interface CartDueFollowUpsViewProps {
  preselectClientId?: string;
}

const CONTACT_METHODS: ContactMethod[] = ['Phone Call', 'WhatsApp', 'Email', 'In Person', 'Other'];
const CONTACT_RESULTS: ContactResult[] = [
  'Connected',
  'No Answer',
  'Busy',
  'Call Back Requested',
  'Payment Promised',
  'Payment Received',
  'Not Interested',
  'Other',
];

export const CartDueFollowUpsView: React.FC<CartDueFollowUpsViewProps> = ({ preselectClientId }) => {
  const {
    followUps,
    reminders,
    clientProfiles,
    records,
    addCartFollowUp,
    updateCartFollowUp,
    addCartFollowUpNote,
    dismissReminder,
    getNotesForFollowUp,
    getClientProfile,
  } = useCartDue();

  const [tab, setTab] = useState<'all' | 'today' | 'upcoming' | 'overdue' | 'completed'>('all');
  const [search, setSearch] = useState('');

  // Add Follow-up Modal
  const [addOpen, setAddOpen] = useState(Boolean(preselectClientId));
  const [clientLookup, setClientLookup] = useState(preselectClientId || '');
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [providerName, setProviderName] = useState('');
  const [recordId, setRecordId] = useState('');
  const [phone, setPhone] = useState('');
  const [followUpDate, setFollowUpDate] = useState(new Date().toISOString().split('T')[0]);
  const [contactMethod, setContactMethod] = useState<ContactMethod>('Phone Call');
  const [notes, setNotes] = useState('');
  const [hasReminder, setHasReminder] = useState(false);
  const [reminderDateTime, setReminderDateTime] = useState('');
  const [savingFu, setSavingFu] = useState(false);
  const [fuError, setFuError] = useState<string | null>(null);

  // Note Logger Drawer / Modal
  const [activeFollowUp, setActiveFollowUp] = useState<CartDueFollowUp | null>(null);
  const [logMethod, setLogMethod] = useState<ContactMethod>('Phone Call');
  const [logResult, setLogResult] = useState<ContactResult>('Connected');
  const [logNoteText, setLogNoteText] = useState('');
  const [logNextDate, setLogNextDate] = useState('');
  const [logReminderDt, setLogReminderDt] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Pre-populate if preselectClientId passed
  useEffect(() => {
    if (preselectClientId) {
      const prof = getClientProfile(preselectClientId);
      if (prof) {
        setClientId(prof.clientId);
        setClientName(prof.clientName);
        setProviderName(prof.primaryProvider);
        const openRec = prof.records.find(r => r.status !== 'Paid');
        setRecordId(openRec?.id || prof.records[0]?.id || '');
        setAddOpen(true);
      }
    }
  }, [preselectClientId, getClientProfile]);

  const todayStr = new Date().toISOString().split('T')[0];

  const activeReminders = useMemo(() => {
    return reminders.filter(r => !r.is_dismissed);
  }, [reminders]);

  const counts = useMemo(() => {
    let today = 0;
    let upcoming = 0;
    let overdue = 0;
    let completed = 0;
    followUps.forEach(f => {
      if (f.status === 'completed') {
        completed++;
      } else if (f.status !== 'cancelled') {
        if (f.followup_date === todayStr) today++;
        else if (f.followup_date > todayStr) upcoming++;
        else if (f.followup_date < todayStr) overdue++;
      }
    });
    return { all: followUps.length, today, upcoming, overdue, completed };
  }, [followUps, todayStr]);

  const filteredFollowUps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return followUps.filter(f => {
      if (tab === 'today' && (f.status === 'completed' || f.status === 'cancelled' || f.followup_date !== todayStr)) {
        return false;
      }
      if (tab === 'upcoming' && (f.status === 'completed' || f.status === 'cancelled' || f.followup_date <= todayStr)) {
        return false;
      }
      if (tab === 'overdue' && (f.status === 'completed' || f.status === 'cancelled' || f.followup_date >= todayStr)) {
        return false;
      }
      if (tab === 'completed' && f.status !== 'completed') {
        return false;
      }
      if (!q) return true;
      return (
        f.client_name.toLowerCase().includes(q) ||
        f.client_id.toLowerCase().includes(q) ||
        (f.provider_name && f.provider_name.toLowerCase().includes(q)) ||
        (f.phone && f.phone.toLowerCase().includes(q))
      );
    });
  }, [followUps, tab, search, todayStr]);

  const matchingClients = useMemo(() => {
    const q = clientLookup.trim().toLowerCase();
    if (!q) return [];
    return clientProfiles
      .filter(
        c => c.clientName.toLowerCase().includes(q) || c.clientId.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [clientProfiles, clientLookup]);

  const handleSelectClient = (cId: string) => {
    const prof = getClientProfile(cId);
    if (prof) {
      setClientId(prof.clientId);
      setClientName(prof.clientName);
      setProviderName(prof.primaryProvider);
      const openRec = prof.records.find(r => r.status !== 'Paid');
      setRecordId(openRec?.id || prof.records[0]?.id || '');
      setClientLookup('');
    }
  };

  const handleCreateFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFuError(null);
    if (!clientId.trim() || !clientName.trim()) {
      setFuError('Client ID and Client Name are required.');
      return;
    }

    setSavingFu(true);
    const res = await addCartFollowUp(
      {
        record_id: recordId || null,
        client_id: clientId.trim(),
        client_name: clientName.trim(),
        provider_name: providerName.trim() || null,
        phone: phone.trim() || null,
        followup_date: followUpDate,
        next_followup_date: null,
        contact_method: contactMethod,
        contact_result: null,
        status: 'pending',
        notes: notes.trim() || null,
        has_reminder: hasReminder && Boolean(reminderDateTime),
      },
      notes.trim() || undefined,
      hasReminder && reminderDateTime ? new Date(reminderDateTime).toISOString() : undefined
    );
    setSavingFu(false);

    if (res.success) {
      setAddOpen(false);
      setClientId('');
      setClientName('');
      setProviderName('');
      setRecordId('');
      setPhone('');
      setNotes('');
      setHasReminder(false);
      setReminderDateTime('');
    } else {
      setFuError(res.error || 'Failed to schedule follow-up.');
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFollowUp || !logNoteText.trim()) return;
    setSavingNote(true);
    await addCartFollowUpNote({
      followupId: activeFollowUp.id,
      contactMethod: logMethod,
      contactResult: logResult,
      noteText: logNoteText,
      nextFollowUpDate: logNextDate || undefined,
      reminderIso: logReminderDt ? new Date(logReminderDt).toISOString() : undefined,
    });
    setSavingNote(false);
    setLogNoteText('');
    setLogNextDate('');
    setLogReminderDt('');
    setActiveFollowUp(null);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cart Due Call Follow-ups &amp; Reminders
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Dedicated Cart Due follow-up schedule, communication log, and reminders (stored in Supabase)
          </p>
        </div>

        <button
          onClick={() => setAddOpen(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Schedule Cart Follow-up</span>
        </button>
      </div>

      {/* Active Reminders Banner */}
      {activeReminders.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
            <Bell className="w-4 h-4 text-amber-600" />
            <span>Active Cart Due Follow-up Reminders ({activeReminders.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {activeReminders.map(rem => {
              const fu = followUps.find(f => f.id === rem.followup_id);
              return (
                <div
                  key={rem.id}
                  className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/60 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {fu ? `${fu.client_name} (ID: ${fu.client_id})` : 'Cart Due Follow-up'}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      Reminder: {new Date(rem.reminder_time).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <button
                    onClick={() => dismissReminder(rem.id)}
                    className="px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/50 hover:bg-amber-200 rounded"
                  >
                    Dismiss
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'All Follow-ups', count: counts.all, icon: PhoneCall },
            { id: 'today', label: "Today's", count: counts.today, icon: Calendar },
            { id: 'upcoming', label: 'Upcoming', count: counts.upcoming, icon: Clock },
            { id: 'overdue', label: 'Overdue', count: counts.overdue, icon: AlertCircle },
            { id: 'completed', label: 'Completed', count: counts.completed, icon: CheckCircle2 },
          ].map(t => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  active
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                <span className="font-mono text-[11px] opacity-80">({t.count})</span>
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search client, ID, provider..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          />
        </div>
      </div>

      {/* Follow-ups Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Client &amp; ID</th>
                <th className="py-3 px-4">Provider</th>
                <th className="py-3 px-4 text-right">Client Cart Due</th>
                <th className="py-3 px-4">Follow-up Date</th>
                <th className="py-3 px-4">Last Outcome</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredFollowUps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No Cart Due follow-ups in this view.
                  </td>
                </tr>
              ) : (
                filteredFollowUps.map(fu => {
                  const prof = getClientProfile(fu.client_id);
                  const fuNotes = getNotesForFollowUp(fu.id);
                  const isOverdue =
                    fu.status !== 'completed' &&
                    fu.status !== 'cancelled' &&
                    fu.followup_date < todayStr;
                  return (
                    <tr key={fu.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {fu.client_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          ID: {fu.client_id}
                          {fu.phone ? ` · ${fu.phone}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                        {fu.provider_name || prof?.primaryProvider || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                        {formatINR(prof?.remainingTotal || 0)}
                      </td>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                        <span className={isOverdue ? 'text-red-600 dark:text-red-400 font-bold' : ''}>
                          {formatDate(fu.followup_date)}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 max-w-[230px]">
                        <div className="text-slate-700 dark:text-slate-300 truncate">
                          {fu.contact_method || 'Phone Call'}
                          {fu.contact_result ? ` · ${fu.contact_result}` : ''}
                        </div>
                        {fuNotes[0] && (
                          <div className="text-[11px] text-slate-400 truncate">
                            {fuNotes[0].note_text}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-semibold uppercase text-[11px]">
                        <span
                          className={
                            fu.status === 'completed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isOverdue
                              ? 'text-red-600 dark:text-red-400'
                              : fu.status === 'payment_promised'
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {isOverdue ? 'Overdue' : fu.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => setActiveFollowUp(fu)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            <span>Log Call</span>
                          </button>
                          {fu.status !== 'completed' && (
                            <button
                              onClick={() => updateCartFollowUp(fu.id, { status: 'completed' })}
                              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                            >
                              Complete
                            </button>
                          )}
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

      {/* Add Follow-up Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Schedule Cart Due Follow-up
              </h3>
              <button onClick={() => setAddOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateFollowUp} className="p-5 space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Search Existing Cart Client
                </label>
                <input
                  type="text"
                  value={clientLookup}
                  onChange={e => setClientLookup(e.target.value)}
                  placeholder="Type Client Name or Client ID to auto-fill..."
                  className="w-full px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
                {matchingClients.length > 0 && (
                  <div className="mt-1 max-h-28 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                    {matchingClients.map(c => (
                      <button
                        type="button"
                        key={c.clientId}
                        onClick={() => handleSelectClient(c.clientId)}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center justify-between"
                      >
                        <span>
                          <strong>{c.clientName}</strong> · ID: <span className="font-mono">{c.clientId}</span>
                        </span>
                        <span className="font-mono text-red-600">{formatINR(c.remainingTotal)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Client ID *
                  </label>
                  <input
                    type="text"
                    value={clientId}
                    onChange={e => setClientId(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Client Name *
                  </label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={e => setClientName(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Provider
                  </label>
                  <input
                    type="text"
                    value={providerName}
                    onChange={e => setProviderName(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Phone / Contact
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+91..."
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>

              {clientId && (
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Link Specific Cart Due Record (Optional)
                  </label>
                  <select
                    value={recordId}
                    onChange={e => setRecordId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="">-- Client-level Follow-up --</option>
                    {records
                      .filter(r => r.client_id.trim().toUpperCase() === clientId.trim().toUpperCase())
                      .map(r => (
                        <option key={r.id} value={r.id}>
                          {formatDate(r.record_date)} · {r.provider_name} · Rem {formatINR(r.remaining_amount)}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Follow-up Date *
                  </label>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={e => setFollowUpDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Contact Method
                  </label>
                  <select
                    value={contactMethod}
                    onChange={e => setContactMethod(e.target.value as ContactMethod)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  >
                    {CONTACT_METHODS.map(m => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Initial Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Call objective or payment reminder details..."
                  className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={hasReminder}
                    onChange={e => setHasReminder(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Set Reminder Alert</span>
                </label>
                {hasReminder && (
                  <input
                    type="datetime-local"
                    value={reminderDateTime}
                    onChange={e => setReminderDateTime(e.target.value)}
                    required
                    className="px-2.5 py-1 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                )}
              </div>

              {fuError && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-600">
                  {fuError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingFu}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg"
                >
                  {savingFu ? 'Saving...' : 'Save Follow-up'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Communication Note Logger Modal */}
      {activeFollowUp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Log Call / Note · {activeFollowUp.client_name}
                </h3>
                <p className="text-[11px] font-mono text-slate-500">ID: {activeFollowUp.client_id}</p>
              </div>
              <button onClick={() => setActiveFollowUp(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Previous Notes */}
              {getNotesForFollowUp(activeFollowUp.id).length > 0 && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Previous Call Notes
                  </div>
                  {getNotesForFollowUp(activeFollowUp.id).map(n => (
                    <div key={n.id} className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                        {formatDate(n.created_at)}:
                      </span>
                      {n.note_text}
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleSaveNote} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                      Contact Method
                    </label>
                    <select
                      value={logMethod}
                      onChange={e => setLogMethod(e.target.value as ContactMethod)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                    >
                      {CONTACT_METHODS.map(m => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                      Outcome
                    </label>
                    <select
                      value={logResult}
                      onChange={e => setLogResult(e.target.value as ContactResult)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                    >
                      {CONTACT_RESULTS.map(r => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Discussion Summary *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={logNoteText}
                    onChange={e => setLogNoteText(e.target.value)}
                    placeholder="Record client commitment, promised date, or objection..."
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                      Reschedule Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={logNextDate}
                      onChange={e => setLogNextDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                      Reminder Alert (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={logReminderDt}
                      onChange={e => setLogReminderDt(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActiveFollowUp(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={savingNote}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                  >
                    {savingNote ? 'Saving Note...' : 'Save Note to Supabase'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
