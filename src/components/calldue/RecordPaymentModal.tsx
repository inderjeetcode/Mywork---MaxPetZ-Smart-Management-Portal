import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  CreditCard,
  Search,
  CheckCircle2,
  AlertCircle,
  Building2,
  User,
  Receipt,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { useFollowUp, ClientSearchResult } from '../../context/FollowUpContext';
import { useDues } from '../../context/DuesContext';
import { PaymentMode, ClientCategory } from '../../types';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedClientId?: string;
  preselectedInvoiceNo?: string;
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  isOpen,
  onClose,
  preselectedClientId,
  preselectedInvoiceNo,
}) => {
  const { recordPayment, searchClients, getClientProfile } = useFollowUp();
  const { invoices } = useDues();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClient, setSelectedClient] = useState<ClientSearchResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  // Form Fields
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientCategory, setClientCategory] = useState<ClientCategory>('NON_NGO');
  const [clinicName, setClinicName] = useState('');
  const [providerName, setProviderName] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [selectedInvoiceNo, setSelectedInvoiceNo] = useState('');
  const [invoiceOriginalAmount, setInvoiceOriginalAmount] = useState(0);
  const [currentBalance, setCurrentBalance] = useState(0);

  // Payment Input
  const [receivedAmount, setReceivedAmount] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [transactionReference, setTransactionReference] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successInfo, setSuccessInfo] = useState<{
    received: number;
    remaining: number;
    status: string;
  } | null>(null);

  // Pre-selection handling
  useEffect(() => {
    if (preselectedInvoiceNo) {
      const inv = invoices.find(i => i.invoice_no === preselectedInvoiceNo);
      if (inv) {
        setClientId(inv.client_id || '');
        setClientName(inv.client_name);
        setClientCategory(inv.client_type === 'NGO' ? 'NGO' : 'NON_NGO');
        setClinicName(inv.clinic_name);
        setProviderName(inv.user_name || '');
        setSelectedInvoiceId(inv.id);
        setSelectedInvoiceNo(inv.invoice_no);
        setInvoiceOriginalAmount(Number(inv.amount) || 0);
        setCurrentBalance(Number(inv.balance) || 0);
        setReceivedAmount(String(inv.balance)); // default to full payment
        return;
      }
    }

    if (preselectedClientId) {
      const profile = getClientProfile(preselectedClientId);
      if (profile) {
        selectClient(profile);
      }
    }
  }, [preselectedClientId, preselectedInvoiceNo, invoices, getClientProfile]);

  if (!isOpen) return null;

  const searchResults = isSearching && searchQuery.trim().length > 0 ? searchClients(searchQuery) : [];

  const selectClient = (client: ClientSearchResult) => {
    setSelectedClient(client);
    setClientId(client.clientId);
    setClientName(client.clientName);
    setClientCategory(client.category);
    setClinicName(client.clinicName);
    setProviderName(client.providerName);

    // Pick first unpaid invoice or first invoice
    const unpaid = client.invoices.find(i => Number(i.balance) > 0) || client.invoices[0];
    if (unpaid) {
      setSelectedInvoiceId(unpaid.id);
      setSelectedInvoiceNo(unpaid.invoice_no);
      setInvoiceOriginalAmount(Number(unpaid.amount) || 0);
      setCurrentBalance(Number(unpaid.balance) || 0);
      setReceivedAmount(String(unpaid.balance));
    } else {
      setSelectedInvoiceId('');
      setSelectedInvoiceNo('');
      setInvoiceOriginalAmount(client.totalOriginalAmount);
      setCurrentBalance(client.totalOutstanding);
      setReceivedAmount(String(client.totalOutstanding));
    }

    setIsSearching(false);
  };

  const handleInvoiceChange = (invNo: string) => {
    setSelectedInvoiceNo(invNo);
    const inv = invoices.find(i => i.invoice_no === invNo);
    if (inv) {
      setSelectedInvoiceId(inv.id);
      setInvoiceOriginalAmount(Number(inv.amount) || 0);
      setCurrentBalance(Number(inv.balance) || 0);
      setReceivedAmount(String(inv.balance));
      setClinicName(inv.clinic_name);
      setProviderName(inv.user_name || '');
    }
  };

  // Real-time calculation
  const numericReceived = parseFloat(receivedAmount) || 0;
  const remainingDue = Math.max(0, Math.round((currentBalance - numericReceived) * 100) / 100);
  const willBeFullyPaid = remainingDue <= 0.01;
  const isAmountOverBalance = numericReceived > currentBalance + 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || !clientName.trim()) {
      setErrorMessage('Please select a client to record payment.');
      return;
    }

    if (numericReceived <= 0) {
      setErrorMessage('Received payment amount must be greater than zero.');
      return;
    }

    if (isAmountOverBalance) {
      setErrorMessage(
        `Received amount (₹${numericReceived.toLocaleString('en-IN')}) cannot exceed current outstanding balance (₹${currentBalance.toLocaleString('en-IN')}).`
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage('');

    const res = await recordPayment({
      invoice_id: selectedInvoiceId || null,
      invoice_no: selectedInvoiceNo || 'DIRECT-RECEIPT',
      client_id: clientId.trim(),
      client_name: clientName.trim(),
      clinic_name: clinicName || 'MaxPetZ Main Hospital',
      provider_name: providerName || 'Billing Desk',
      received_amount: numericReceived,
      payment_date: paymentDate,
      payment_mode: paymentMode,
      transaction_reference: transactionReference.trim() || null,
      notes: notes.trim() || null,
      client_category: clientCategory,
    });

    setSubmitting(false);

    if (res.success) {
      setSuccessInfo({
        received: numericReceived,
        remaining: remainingDue,
        status: willBeFullyPaid ? 'Paid' : 'Partially Paid',
      });
      setTimeout(() => {
        onClose();
      }, 1400);
    } else {
      setErrorMessage(res.error || 'Payment recording failed.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/60 dark:bg-emerald-950/30">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              Record Client Payment Collection
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Immediate remaining due recalculation, invoice status update & payment receipt
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Confirmation Toast Overlay */}
        {successInfo ? (
          <div className="p-8 flex flex-col items-center justify-center text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center animate-bounce">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Payment Recorded Successfully!
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md">
              Received ₹{successInfo.received.toLocaleString('en-IN')}. Remaining balance is now{' '}
              <span className="font-bold text-slate-900 dark:text-white font-mono">
                ₹{successInfo.remaining.toLocaleString('en-IN')}
              </span>
              . Invoice status updated to{' '}
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {successInfo.status}
              </span>
              .
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
            {errorMessage && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Client Search (if not prefilled) */}
            {!preselectedInvoiceNo && (
              <div className="space-y-1.5 relative">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Search Client or Invoice</span>
                  <span className="text-[11px] text-slate-400">Matches Name, Client ID or Invoice</span>
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search by client name, client ID or invoice no..."
                    value={searchQuery}
                    onChange={e => {
                      setSearchQuery(e.target.value);
                      setIsSearching(true);
                    }}
                    onFocus={() => setIsSearching(true)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {isSearching && searchResults.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xl z-20 divide-y divide-slate-100 dark:divide-slate-700/50">
                    {searchResults.map(c => (
                      <button
                        key={c.clientId + c.clientName}
                        type="button"
                        onClick={() => selectClient(c)}
                        className="w-full text-left px-3.5 py-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors flex items-center justify-between gap-2"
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
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {c.clinicName} · {c.invoices.length} invoices
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 font-mono">
                            ₹{c.totalOutstanding.toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-slate-400">Due</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Client & Invoice Summary Card */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <User className="w-4 h-4 text-slate-500" />
                    <span>{clientName || 'No Client Selected'}</span>
                    {clientId && (
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        (ID: {clientId})
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      {clinicName || 'Clinic'}
                    </span>
                    <span>·</span>
                    <span>{providerName || 'Attending Staff'}</span>
                  </div>
                </div>

                <span
                  className={`text-xs px-2.5 py-1 rounded-md font-semibold tracking-wide ${
                    clientCategory === 'NGO'
                      ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                      : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                  }`}
                >
                  {clientCategory === 'NGO' ? 'NGO Division' : 'Normal Client'}
                </span>
              </div>

              {/* Invoice Picker */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <Receipt className="w-4 h-4 text-slate-400" />
                  <span className="font-medium text-slate-700 dark:text-slate-300">Invoice:</span>
                  {selectedClient && selectedClient.invoices.length > 1 ? (
                    <select
                      value={selectedInvoiceNo}
                      onChange={e => handleInvoiceChange(e.target.value)}
                      className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-mono font-semibold"
                    >
                      {selectedClient.invoices.map(inv => (
                        <option key={inv.id} value={inv.invoice_no}>
                          #{inv.invoice_no} — Bal: ₹{inv.balance.toLocaleString('en-IN')} [{inv.status}]
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      #{selectedInvoiceNo || 'GENERAL'}
                    </span>
                  )}
                </div>

                <div className="text-right text-xs">
                  <span className="text-slate-500">Current Outstanding: </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                    ₹{currentBalance.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Details Input */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Received Amount (₹) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    max={currentBalance > 0 ? currentBalance : undefined}
                    required
                    value={receivedAmount}
                    onChange={e => setReceivedAmount(e.target.value)}
                    placeholder="Enter collected amount"
                    className={`w-full pl-7 pr-3 py-2 text-sm font-bold font-mono rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 ${
                      isAmountOverBalance
                        ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-950'
                        : 'border-slate-300 dark:border-slate-700 focus:ring-emerald-500'
                    }`}
                  />
                </div>
                {/* Quick Shortcuts */}
                <div className="flex items-center gap-1.5 mt-1.5">
                  <button
                    type="button"
                    onClick={() => setReceivedAmount(String(currentBalance))}
                    className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-medium hover:bg-emerald-100"
                  >
                    Full Balance (₹{currentBalance.toLocaleString('en-IN')})
                  </button>
                  {currentBalance > 1000 && (
                    <button
                      type="button"
                      onClick={() => setReceivedAmount(String(Math.round(currentBalance / 2)))}
                      className="text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-200"
                    >
                      50% (₹{Math.round(currentBalance / 2).toLocaleString('en-IN')})
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Payment Date *
                </label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={e => setPaymentDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Payment Mode *
                </label>
                <select
                  value={paymentMode}
                  onChange={e => setPaymentMode(e.target.value as PaymentMode)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold"
                >
                  <option value="UPI">UPI (Google Pay / PhonePe / Paytm)</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer (NEFT / IMPS / RTGS)</option>
                  <option value="Card">Debit / Credit Card</option>
                  <option value="Other">Other / Cheque</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Transaction Reference / UTR
                </label>
                <input
                  type="text"
                  value={transactionReference}
                  onChange={e => setTransactionReference(e.target.value)}
                  placeholder="e.g. UPI Ref, Cheque No, Bank Txn ID"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            </div>

            {/* Real-Time Balance Recalculation Preview Banner */}
            <div
              className={`p-4 rounded-xl border flex items-center justify-between transition-colors ${
                willBeFullyPaid && numericReceived > 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
                  : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Immediate Balance Recalculation:</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 font-mono">
                  <span>Balance: ₹{currentBalance.toLocaleString('en-IN')}</span>
                  <ArrowRight className="w-3 h-3 text-slate-400" />
                  <span>Received: ₹{numericReceived.toLocaleString('en-IN')}</span>
                  <ArrowRight className="w-3 h-3 text-slate-400" />
                  <span className="font-bold text-slate-900 dark:text-white">
                    Remaining: ₹{remainingDue.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="text-right">
                <span
                  className={`text-xs px-2.5 py-1 rounded-md font-bold tracking-wide ${
                    willBeFullyPaid && numericReceived > 0
                      ? 'bg-emerald-600 text-white'
                      : 'bg-blue-600 text-white'
                  }`}
                >
                  {willBeFullyPaid && numericReceived > 0 ? 'STATUS: PAID' : 'STATUS: PARTIALLY PAID'}
                </span>
                <div className="text-[10px] text-slate-500 mt-1">
                  {willBeFullyPaid && numericReceived > 0
                    ? 'Moves to Collection Reports'
                    : `₹${remainingDue.toLocaleString('en-IN')} remains outstanding`}
                </div>
              </div>
            </div>

            {/* Internal Billing Note */}
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Internal Billing Notes / Remarks
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Optional notes for audit trail (e.g. Paid in full via clinic counter scanner)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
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
                disabled={submitting || isAmountOverBalance || numericReceived <= 0}
                className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600 rounded-lg transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {submitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Recording Payment...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm & Record Payment (₹{numericReceived.toLocaleString('en-IN')})</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
