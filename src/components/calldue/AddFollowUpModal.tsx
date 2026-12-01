import React, { useState, useEffect } from 'react';
import {
  X,
  Search,
  User,
  Building2,
  Calendar,
  Clock,
  AlertCircle,
  FileText,
  Phone,
  Mail,
  Receipt,
  Bell,
  Check,
} from 'lucide-react';
import { useFollowUp, ClientSearchResult } from '../../context/FollowUpContext';
import {
  FollowUpPriority,
  FollowUpReason,
  PatientStatus,
  ClientCategory,
} from '../../types';

interface AddFollowUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedClientId?: string;
}

export const AddFollowUpModal: React.FC<AddFollowUpModalProps> = ({
  isOpen,
  onClose,
  preselectedClientId,
}) => {
  const { searchClients, addFollowUp, getClientProfile } = useFollowUp();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClient, setSelectedClient] = useState<ClientSearchResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  // Form Fields
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientCategory, setClientCategory] = useState<ClientCategory>('NON_NGO');
  const [patientStatus, setPatientStatus] = useState<PatientStatus>('Not Admitted');
  const [clinicName, setClinicName] = useState('');
  const [providerName, setProviderName] = useState('');
  const [relatedInvoiceNo, setRelatedInvoiceNo] = useState('');
  const [outstandingAmount, setOutstandingAmount] = useState<number>(0);
  const [followupDate, setFollowupDate] = useState(new Date().toISOString().split('T')[0]);
  const [followupTime, setFollowupTime] = useState('11:00');
  const [priority, setPriority] = useState<FollowUpPriority>('Medium');
  const [reason, setReason] = useState<FollowUpReason>('Payment Reminder');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [extension, setExtension] = useState('');
  const [initialNote, setInitialNote] = useState('');
  const [hasReminder, setHasReminder] = useState(false);
  const [reminderDate, setReminderDate] = useState(new Date().toISOString().split('T')[0]);
  const [reminderTime, setReminderTime] = useState('10:00');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Handle preselected client
  useEffect(() => {
    if (preselectedClientId) {
      const profile = getClientProfile(preselectedClientId);
      if (profile) {
        selectClient(profile);
      } else {
        setClientId(preselectedClientId);
      }
    }
  }, [preselectedClientId, getClientProfile]);

  if (!isOpen) return null;

  const searchResults = isSearching && searchQuery.trim().length > 0 ? searchClients(searchQuery) : [];

  const selectClient = (client: ClientSearchResult) => {
    setSelectedClient(client);
    setClientId(client.clientId);
    setClientName(client.clientName);
    setClientCategory(client.category);
    setPatientStatus(client.patientStatus || 'Not Admitted');
    setClinicName(client.clinicName || '');
    setProviderName(client.providerName || '');
    setOutstandingAmount(client.totalOutstanding);
    setMobile(client.mobile || '');
    setEmail(client.email || '');
    setExtension(client.extension || '');
    if (client.invoices.length > 0) {
      setRelatedInvoiceNo(client.invoices[0].invoice_no);
    }
    setIsSearching(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || !clientName.trim()) {
      setErrorMessage('Client ID and Client Name are required.');
      return;
    }

    setSubmitting(true);
    setErrorMessage('');

    const res = await addFollowUp(
      {
        client_id: clientId.trim(),
        client_name: clientName.trim(),
        client_category: clientCategory,
        patient_status: patientStatus,
        clinic_name: clinicName || 'MaxPetZ Main Hospital',
        provider_name: providerName || 'Assigned Staff',
        related_invoice_no: relatedInvoiceNo || null,
        outstanding_amount: Number(outstandingAmount) || 0,
        followup_date: followupDate,
        followup_time: followupTime,
        priority,
        reason,
        status: 'pending',
        mobile: mobile || null,
        email: email || null,
        extension: extension || null,
        has_reminder: hasReminder,
        reminder_date: hasReminder ? reminderDate : null,
        reminder_time: hasReminder ? reminderTime : null,
      },
      initialNote
    );

    setSubmitting(false);

    if (res.success) {
      onClose();
    } else {
      setErrorMessage(res.error || 'Failed to create follow-up.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Schedule Client Follow-Up
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create follow-up reminder, set communication notes and dual classification
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMessage && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Section 1: Client Search & Auto-Population */}
          <div className="space-y-2 relative">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Search Existing Client</span>
              <span className="text-[11px] font-normal text-slate-400">
                Matches Client Name, Client ID, Mobile or Invoice No.
              </span>
            </label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Type name, client ID (e.g. 10245), mobile or invoice no..."
                value={searchQuery}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  setIsSearching(true);
                }}
                onFocus={() => setIsSearching(true)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Dropdown Suggestions */}
            {isSearching && searchResults.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xl z-20 divide-y divide-slate-100 dark:divide-slate-700/50">
                {searchResults.slice(0, 8).map(c => (
                  <button
                    key={c.clientId + c.clientName}
                    type="button"
                    onClick={() => selectClient(c)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <span>{c.clientName}</span>
                        <span className="text-[10px] font-mono text-slate-400">ID: {c.clientId}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                            c.category === 'NGO'
                              ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                              : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {c.category}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {c.clinicName} · {c.invoiceCount} invoices · {c.providerName}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 font-mono">
                        ₹{c.totalOutstanding.toLocaleString('en-IN')}
                      </div>
                      <div className="text-[10px] text-slate-400">Outstanding</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Section 2: Dual Classification Badges */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
            {/* Category: NGO vs Normal Client */}
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Client Category (Auto-Classified)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setClientCategory('NGO')}
                  className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-lg border transition-all text-center ${
                    clientCategory === 'NGO'
                      ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  NGO Client
                </button>
                <button
                  type="button"
                  onClick={() => setClientCategory('NON_NGO')}
                  className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-lg border transition-all text-center ${
                    clientCategory === 'NON_NGO'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  Normal Client
                </button>
              </div>
            </div>

            {/* Patient Status: Admitted vs Not Admitted */}
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Patient Status (Independent Flag)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPatientStatus('Admitted')}
                  className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-lg border transition-all text-center ${
                    patientStatus === 'Admitted'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  Admitted (In-Patient)
                </button>
                <button
                  type="button"
                  onClick={() => setPatientStatus('Not Admitted')}
                  className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-lg border transition-all text-center ${
                    patientStatus === 'Not Admitted'
                      ? 'bg-slate-700 text-white border-slate-700 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  Not Admitted
                </button>
              </div>
            </div>
          </div>

          {/* Section 3: Client Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Client ID *
              </label>
              <div className="relative">
                <User className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  required
                  value={clientId}
                  onChange={e => setClientId(e.target.value)}
                  placeholder="e.g. 10245 or CL-001"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Client Name *
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                placeholder="Full Name / NGO Organization"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Clinic Location
              </label>
              <div className="relative">
                <Building2 className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={clinicName}
                  onChange={e => setClinicName(e.target.value)}
                  placeholder="e.g. MaxPetZ East of Kailash"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Provider / Doctor
              </label>
              <input
                type="text"
                value={providerName}
                onChange={e => setProviderName(e.target.value)}
                placeholder="Attending Vet / Staff"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Mobile Number
              </label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="tel"
                  value={mobile}
                  onChange={e => setMobile(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Outstanding Balance (₹)
              </label>
              <div className="relative">
                <Receipt className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="number"
                  step="0.01"
                  value={outstandingAmount}
                  onChange={e => setOutstandingAmount(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            </div>
          </div>

          {/* Related Invoices selector if client has multiple */}
          {selectedClient && selectedClient.invoices.length > 0 && (
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Associated Invoice
              </label>
              <select
                value={relatedInvoiceNo}
                onChange={e => {
                  setRelatedInvoiceNo(e.target.value);
                  const inv = selectedClient.invoices.find(i => i.invoice_no === e.target.value);
                  if (inv) {
                    setOutstandingAmount(inv.balance);
                  }
                }}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
              >
                <option value="">All invoices aggregated (Total: ₹{selectedClient.totalOutstanding.toLocaleString('en-IN')})</option>
                {selectedClient.invoices.map(inv => (
                  <option key={inv.id} value={inv.invoice_no}>
                    #{inv.invoice_no} ({inv.date}) — Due: ₹{inv.balance.toLocaleString('en-IN')} / ₹{inv.amount.toLocaleString('en-IN')} [{inv.status}]
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Section 4: Schedule & Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Follow-Up Date *
              </label>
              <input
                type="date"
                required
                value={followupDate}
                onChange={e => setFollowupDate(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Preferred Time
              </label>
              <input
                type="time"
                value={followupTime}
                onChange={e => setFollowupTime(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={e => setPriority(e.target.value as FollowUpPriority)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="Urgent">Urgent</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          {/* Reason & Extension */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Follow-Up Reason
              </label>
              <select
                value={reason}
                onChange={e => setReason(e.target.value as FollowUpReason)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="Payment Reminder">Payment Reminder</option>
                <option value="Outstanding Due">Outstanding Due</option>
                <option value="Payment Confirmation">Payment Confirmation</option>
                <option value="Invoice Clarification">Invoice Clarification</option>
                <option value="Admission Follow-up">Admission Follow-up</option>
                <option value="General Client Follow-up">General Client Follow-up</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Extension / Branch Code
              </label>
              <input
                type="text"
                value={extension}
                onChange={e => setExtension(e.target.value)}
                placeholder="e.g. EXT-204"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
          </div>

          {/* Initial Note */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Initial Note / Discussion Context
            </label>
            <textarea
              rows={2}
              value={initialNote}
              onChange={e => setInitialNote(e.target.value)}
              placeholder="e.g. Client stated they will clear pending balance of ₹15,000 by Friday once insurance claim is processed."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Reminder Toggle */}
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-500" />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Set Reminder Alert
                </span>
              </div>
              <input
                type="checkbox"
                checked={hasReminder}
                onChange={e => setHasReminder(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
              />
            </div>
            {hasReminder && (
              <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-slate-200 dark:border-slate-700">
                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Reminder Date</label>
                  <input
                    type="date"
                    value={reminderDate}
                    onChange={e => setReminderDate(e.target.value)}
                    className="w-full px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">Reminder Time</label>
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={e => setReminderTime(e.target.value)}
                    className="w-full px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 rounded-lg transition-colors shadow-xs flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Scheduling...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Schedule Follow-Up</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
