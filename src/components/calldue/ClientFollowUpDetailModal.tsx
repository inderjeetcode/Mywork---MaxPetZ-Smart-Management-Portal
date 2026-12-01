import React, { useState } from 'react';
import {
  X,
  User,
  Building2,
  Calendar,
  Clock,
  Phone,
  Mail,
  Receipt,
  CreditCard,
  MessageSquare,
  Bell,
  CheckCircle2,
  AlertCircle,
  Plus,
  Send,
  History,
  Shield,
  ExternalLink,
} from 'lucide-react';
import { useFollowUp } from '../../context/FollowUpContext';
import { useDues } from '../../context/DuesContext';
import {
  ContactMethod,
  ContactResult,
  PatientStatus,
  ClientCategory,
} from '../../types';

interface ClientFollowUpDetailModalProps {
  followupId: string;
  isOpen: boolean;
  onClose: () => void;
  onOpenRecordPayment: (clientId: string, invoiceNo?: string) => void;
}

export const ClientFollowUpDetailModal: React.FC<ClientFollowUpDetailModalProps> = ({
  followupId,
  isOpen,
  onClose,
  onOpenRecordPayment,
}) => {
  const {
    getFollowUpById,
    getNotesForFollowUp,
    getRemindersForFollowUp,
    getPaymentsForClient,
    addFollowUpNote,
    addReminder,
    toggleReminderComplete,
    updatePatientStatus,
  } = useFollowUp();

  const { invoices } = useDues();

  const [activeTab, setActiveTab] = useState<'notes' | 'invoices' | 'payments' | 'reminders'>('notes');

  // Add Note Form State
  const [contactMethod, setContactMethod] = useState<ContactMethod>('Phone Call');
  const [contactResult, setContactResult] = useState<ContactResult>('Connected');
  const [noteText, setNoteText] = useState('');
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [nextFollowupTime, setNextFollowupTime] = useState('11:00');
  const [submittingNote, setSubmittingNote] = useState(false);

  // Add Reminder Form State
  const [newReminderTitle, setNewReminderTitle] = useState('');
  const [newReminderDate, setNewReminderDate] = useState(new Date().toISOString().split('T')[0]);
  const [newReminderTime, setNewReminderTime] = useState('10:00');

  if (!isOpen) return null;

  const followup = getFollowUpById(followupId);
  if (!followup) return null;

  const notes = getNotesForFollowUp(followupId);
  const reminders = getRemindersForFollowUp(followupId);
  const payments = getPaymentsForClient(followup.client_id);

  // Client's invoices
  const clientInvoices = invoices.filter(
    i => i.client_id && i.client_id.trim().toUpperCase() === followup.client_id.trim().toUpperCase()
  );

  const totalPaymentsReceived = payments.reduce(
    (sum, p) => sum + (Number(p.received_amount) || 0),
    0
  );

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;

    setSubmittingNote(true);
    await addFollowUpNote({
      followup_id: followup.id,
      client_id: followup.client_id,
      contact_method: contactMethod,
      contact_result: contactResult,
      note_text: noteText.trim(),
      next_followup_date: nextFollowupDate || null,
      next_followup_time: nextFollowupDate ? nextFollowupTime : null,
    });
    setNoteText('');
    setNextFollowupDate('');
    setSubmittingNote(false);
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReminderTitle.trim()) return;

    await addReminder({
      followup_id: followup.id,
      client_id: followup.client_id,
      client_name: followup.client_name,
      reminder_date: newReminderDate,
      reminder_time: newReminderTime,
      title: newReminderTitle.trim(),
    });

    setNewReminderTitle('');
  };

  const togglePatientAdmission = async () => {
    const nextStatus: PatientStatus = followup.patient_status === 'Admitted' ? 'Not Admitted' : 'Admitted';
    await updatePatientStatus(followup.client_id, nextStatus);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Header Card */}
        <div className="p-6 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {followup.client_name}
                </h1>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold">
                  ID: {followup.client_id}
                </span>

                {/* Category Badge */}
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-md font-semibold tracking-wide ${
                    followup.client_category === 'NGO'
                      ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                      : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                  }`}
                >
                  {followup.client_category === 'NGO' ? 'NGO Division' : 'Normal Client'}
                </span>

                {/* Patient Admission Toggle */}
                <button
                  onClick={togglePatientAdmission}
                  title="Click to toggle patient admission status"
                  className={`text-xs px-2.5 py-0.5 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                    followup.patient_status === 'Admitted'
                      ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-800'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-300'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-current" />
                  <span>Patient: {followup.patient_status}</span>
                </button>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 mt-2 flex items-center gap-4 flex-wrap">
                <span className="flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  {followup.clinic_name}
                </span>
                {followup.provider_name && (
                  <span className="flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    {followup.provider_name}
                  </span>
                )}
                {followup.extension && (
                  <span className="font-mono text-slate-400">
                    Ext: {followup.extension}
                  </span>
                )}
                {followup.mobile && (
                  <a
                    href={`tel:${followup.mobile}`}
                    className="flex items-center gap-1 text-blue-600 hover:underline font-mono"
                  >
                    <Phone className="w-3 h-3" />
                    {followup.mobile}
                  </a>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => onOpenRecordPayment(followup.client_id, followup.related_invoice_no || undefined)}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600 rounded-lg transition-colors shadow-xs"
              >
                <CreditCard className="w-4 h-4" />
                <span>Record Payment</span>
              </button>

              <button
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Quick Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-200 dark:border-slate-700/60">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Outstanding</div>
              <div className="text-base font-bold font-mono text-red-600 dark:text-red-400">
                ₹{followup.outstanding_amount.toLocaleString('en-IN')}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Collected</div>
              <div className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">
                ₹{totalPaymentsReceived.toLocaleString('en-IN')}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Next Scheduled Call</div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1 mt-0.5">
                <Calendar className="w-3.5 h-3.5 text-blue-500" />
                {followup.followup_date} {followup.followup_time || ''}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Follow-up Priority</div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 capitalize mt-0.5">
                {followup.priority} · {followup.status.replace('_', ' ')}
              </div>
            </div>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 px-6 pt-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <button
            onClick={() => setActiveTab('notes')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'notes'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Communication Notes ({notes.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('invoices')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'invoices'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Invoices Ledger ({clientInvoices.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('payments')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'payments'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Collection Receipts ({payments.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('reminders')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'reminders'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Reminders ({reminders.length})</span>
          </button>
        </div>

        {/* Tab Body Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* TAB 1: COMMUNICATION HISTORY & NOTES */}
          {activeTab === 'notes' && (
            <div className="space-y-6">
              {/* Form to Log New Communication */}
              <form
                onSubmit={handleAddNote}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-blue-600" />
                    Log New Client Interaction
                  </span>
                  <span className="text-[11px] text-slate-400">All interactions are permanently saved</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Contact Method
                    </label>
                    <select
                      value={contactMethod}
                      onChange={e => setContactMethod(e.target.value as ContactMethod)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="Phone Call">Phone Call</option>
                      <option value="WhatsApp">WhatsApp Message</option>
                      <option value="Email">Email</option>
                      <option value="In Person">In Person / At Clinic</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Call / Interaction Outcome
                    </label>
                    <select
                      value={contactResult}
                      onChange={e => setContactResult(e.target.value as ContactResult)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                    >
                      <option value="Connected">Connected & Spoke</option>
                      <option value="Payment Promised">Payment Promised</option>
                      <option value="Payment Received">Payment Received</option>
                      <option value="Call Back Requested">Call Back Requested</option>
                      <option value="No Answer">No Answer / Ringing</option>
                      <option value="Busy">Busy / Line Engaged</option>
                      <option value="Not Interested">Not Interested / Disputed</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div>
                  <textarea
                    rows={2}
                    required
                    value={noteText}
                    onChange={e => setNoteText(e.target.value)}
                    placeholder="Enter verbatim discussion notes, promised payment date, or issues raised..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">
                      Next Follow-up Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={nextFollowupDate}
                      onChange={e => setNextFollowupDate(e.target.value)}
                      className="w-full px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div className="flex items-end justify-end">
                    <button
                      type="submit"
                      disabled={submittingNote || !noteText.trim()}
                      className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Save Interaction Note</span>
                    </button>
                  </div>
                </div>
              </form>

              {/* Timeline of Historical Notes */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  Communication Timeline ({notes.length})
                </h3>

                {notes.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    No communication notes logged yet. Use the form above to record calls and client conversations.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {notes.map(note => (
                      <div
                        key={note.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/80 space-y-2 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] px-2 py-0.5 rounded font-semibold bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                              {note.contact_method}
                            </span>
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded font-semibold ${
                                note.contact_result === 'Payment Received' || note.contact_result === 'Payment Promised'
                                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {note.contact_result}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {new Date(note.created_at).toLocaleString('en-IN', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })} · By {note.created_by_name || 'Staff'}
                          </div>
                        </div>

                        <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {note.note_text}
                        </p>

                        {note.next_followup_date && (
                          <div className="text-[11px] text-blue-600 dark:text-blue-400 flex items-center gap-1 font-medium">
                            <Calendar className="w-3 h-3" />
                            <span>Next Scheduled Follow-up: {note.next_followup_date} {note.next_followup_time || ''}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: INVOICES LEDGER */}
          {activeTab === 'invoices' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Showing {clientInvoices.length} invoices linked to Client ID #{followup.client_id}
                </span>
                <span className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">
                  Total Outstanding: ₹{followup.outstanding_amount.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3">Invoice No</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Clinic</th>
                      <th className="py-2.5 px-3 text-right">Original Amount</th>
                      <th className="py-2.5 px-3 text-right">Balance Due</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {clientInvoices.map(inv => (
                      <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          #{inv.invoice_no}
                        </td>
                        <td className="py-2 px-3 text-slate-500 font-mono">{inv.date}</td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{inv.clinic_name}</td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-400">
                          ₹{inv.amount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          ₹{inv.balance.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                              inv.status === 'Paid'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                : inv.status === 'Partially Paid' || inv.status === 'Partial'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right">
                          {Number(inv.balance) > 0 ? (
                            <button
                              onClick={() => onOpenRecordPayment(followup.client_id, inv.invoice_no)}
                              className="px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded border border-emerald-200 dark:border-emerald-800 transition-colors"
                            >
                              Collect
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Settled</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: PAYMENT RECEIPTS */}
          {activeTab === 'payments' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Showing {payments.length} collection receipts for {followup.client_name}
                </span>
                <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  Total Collected: ₹{totalPaymentsReceived.toLocaleString('en-IN')}
                </span>
              </div>

              {payments.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No payments recorded for this client yet.
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-500">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Invoice No</th>
                        <th className="py-2.5 px-3">Mode</th>
                        <th className="py-2.5 px-3">Ref / UTR</th>
                        <th className="py-2.5 px-3 text-right">Amount Received</th>
                        <th className="py-2.5 px-3">Collected By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {payments.map(p => (
                        <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-mono text-slate-500">{p.payment_date}</td>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            #{p.invoice_no}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300">{p.payment_mode}</td>
                          <td className="py-2 px-3 font-mono text-slate-500">{p.transaction_reference || '—'}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            ₹{p.received_amount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-3 text-slate-500">{p.created_by_name || 'Staff'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: REMINDERS */}
          {activeTab === 'reminders' && (
            <div className="space-y-6">
              {/* Add reminder form */}
              <form
                onSubmit={handleAddReminder}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-3"
              >
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Bell className="w-4 h-4 text-amber-500" />
                  Schedule Specific Reminder
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <input
                      type="text"
                      required
                      value={newReminderTitle}
                      onChange={e => setNewReminderTitle(e.target.value)}
                      placeholder="e.g. Call back regarding promised RTGS"
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <input
                      type="date"
                      required
                      value={newReminderDate}
                      onChange={e => setNewReminderDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="time"
                      value={newReminderTime}
                      onChange={e => setNewReminderTime(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shrink-0"
                    >
                      Set
                    </button>
                  </div>
                </div>
              </form>

              {/* Reminders List */}
              <div className="space-y-2">
                {reminders.map(r => (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={r.is_completed}
                        onChange={() => toggleReminderComplete(r.id)}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <div>
                        <div
                          className={`text-xs font-semibold ${
                            r.is_completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {r.title}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          Due: {r.reminder_date} at {r.reminder_time}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-medium ${
                        r.is_completed
                          ? 'bg-slate-100 text-slate-500'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {r.is_completed ? 'Completed' : 'Pending'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
