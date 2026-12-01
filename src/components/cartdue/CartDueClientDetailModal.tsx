import React, { useState } from 'react';
import {
  X,
  CreditCard,
  Wallet,
  PhoneCall,
  Calendar,
  FileText,
  ArrowRightLeft,
} from 'lucide-react';
import { CartDueClientProfile, useCartDue } from '../../context/CartDueContext';
import { CartDueRecord } from '../../types';
import { formatINR, formatDate } from '../../utils/formatters';

interface CartDueClientDetailModalProps {
  profile: CartDueClientProfile;
  onClose: () => void;
  onOpenPayModal: (record: CartDueRecord) => void;
  onOpenAdvanceModal: (clientId: string) => void;
  onScheduleFollowUp?: (clientId: string) => void;
}

export const CartDueClientDetailModal: React.FC<CartDueClientDetailModalProps> = ({
  profile,
  onClose,
  onOpenPayModal,
  onOpenAdvanceModal,
  onScheduleFollowUp,
}) => {
  const { getAllocatedAdvanceForRecord, getNotesForFollowUp } = useCartDue();
  const [activeTab, setActiveTab] = useState<'records' | 'payments' | 'followups'>('records');

  const firstOpenRecord =
    profile.records.find(r => r.status !== 'Paid' && (Number(r.remaining_amount) || 0) > 0) ||
    profile.records[0] ||
    null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {profile.clientName}
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                ID: {profile.clientId}
              </span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span
                className={`text-xs font-semibold ${
                  profile.clientType === 'NGO'
                    ? 'text-purple-600 dark:text-purple-400'
                    : 'text-blue-600 dark:text-blue-400'
                }`}
              >
                {profile.clientType === 'NGO'
                  ? `NGO (${profile.ngoName || 'Registered'})`
                  : 'Normal Cart Client'}
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
              <span>
                Provider(s):{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {profile.providers.join(', ') || profile.primaryProvider}
                </strong>
              </span>
              <span>·</span>
              <span>Latest Record Date: {formatDate(profile.latestRecordDate)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {firstOpenRecord && firstOpenRecord.status !== 'Paid' && (
              <button
                onClick={() => onOpenPayModal(firstOpenRecord)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Collect Payment</span>
              </button>
            )}
            <button
              onClick={() => onOpenAdvanceModal(profile.clientId)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 rounded-lg"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Advance Credit</span>
            </button>
            {onScheduleFollowUp && (
              <button
                onClick={() => onScheduleFollowUp(profile.clientId)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Follow-up</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 px-6 py-3.5 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Original Cart Due
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {formatINR(profile.originalTotal)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Payments Received
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {formatINR(profile.paidTotal)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Allocated Advance
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
              {formatINR(profile.allocatedAdvanceTotal)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Remaining Cart Due
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-red-600 dark:text-red-400 mt-0.5">
              {formatINR(profile.remainingTotal)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Available Advance Credit
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5">
              {formatINR(profile.availableAdvanceCredit)}
            </div>
          </div>
        </div>

        {/* Sub-navigation tabs */}
        <div className="flex items-center gap-4 px-6 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('records')}
            className={`py-2.5 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'records'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Cart Due Records ({profile.records.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('payments')}
            className={`py-2.5 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'payments'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>
              Payments & Allocations ({profile.payments.length + profile.allocations.length})
            </span>
          </button>
          <button
            onClick={() => setActiveTab('followups')}
            className={`py-2.5 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'followups'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Follow-up History ({profile.followUps.length})</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'records' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Sr.No</th>
                    <th className="py-2 pr-3">Record Date</th>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3 text-right">Original (Ext)</th>
                    <th className="py-2 pr-3 text-right">Paid + Adv</th>
                    <th className="py-2 pr-3 text-right">Remaining</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {profile.records.map(r => {
                    const paidPlusAdv =
                      (Number(r.paid_amount) || 0) + getAllocatedAdvanceForRecord(r.id);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-mono text-slate-500">{r.sr_no || '—'}</td>
                        <td className="py-2.5 pr-3 font-mono">{formatDate(r.record_date)}</td>
                        <td className="py-2.5 pr-3 font-medium">{r.provider_name}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {formatINR(r.original_amount)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatINR(paidPlusAdv)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                          {formatINR(r.remaining_amount)}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold">
                          <span
                            className={
                              r.status === 'Paid'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : r.status === 'Partially Paid'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400'
                            }
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          {r.status !== 'Paid' && (
                            <button
                              onClick={() => onOpenPayModal(r)}
                              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              Record Pay
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {profile.records.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-400">
                        No Cart Due records for this client yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="space-y-5">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Cash / Direct Payments Received
                </h4>
                {profile.payments.length === 0 ? (
                  <p className="text-xs text-slate-400">No payments recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {profile.payments.map(p => (
                      <div
                        key={p.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs bg-white dark:bg-slate-900"
                      >
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {p.payment_method}
                            {p.reference_no ? ` · Ref: ${p.reference_no}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDate(p.payment_date)}
                            {p.notes ? ` · ${p.notes}` : ''}
                          </div>
                        </div>
                        <div className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          +{formatINR(p.amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Manual Advance Credit Allocations
                </h4>
                {profile.allocations.length === 0 ? (
                  <p className="text-xs text-slate-400">No manual advance allocations recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {profile.allocations.map(a => (
                      <div
                        key={a.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs bg-white dark:bg-slate-900"
                      >
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            Allocated to Record {a.record_id.slice(0, 8)}...
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDate(a.created_at)}
                            {a.notes ? ` · ${a.notes}` : ''}
                          </div>
                        </div>
                        <div className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                          {formatINR(a.allocated_amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'followups' && (
            <div className="space-y-3">
              {profile.followUps.length === 0 ? (
                <p className="text-xs text-slate-400">No follow-ups logged for this client yet.</p>
              ) : (
                profile.followUps.map(fu => {
                  const fuNotes = getNotesForFollowUp(fu.id);
                  return (
                    <div
                      key={fu.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          Follow-up Date: {formatDate(fu.followup_date)}{' '}
                          <span className="text-slate-400 font-normal">·</span>{' '}
                          <span className="uppercase text-[11px] text-blue-600 dark:text-blue-400">
                            {fu.status.replace('_', ' ')}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {fu.contact_method || 'Phone'} {fu.contact_result ? `· ${fu.contact_result}` : ''}
                        </span>
                      </div>
                      {fu.notes && <p className="text-slate-600 dark:text-slate-300">{fu.notes}</p>}
                      {fuNotes.length > 0 && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1">
                          {fuNotes.map(n => (
                            <div key={n.id} className="text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-mono text-slate-400 mr-1.5">
                                {formatDate(n.created_at)}:
                              </span>
                              <span>{n.note_text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
