import React, { useMemo, useState } from 'react';
import {
  Stethoscope,
  Users,
  TrendingUp,
  CheckCircle2,
  Download,
  Eye,
  X,
  Award,
  PhoneCall,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { useCartDue } from '../../context/CartDueContext';
import { formatCurrency, formatCompactNumber, formatDate } from '../../utils/formatters';

export const CartDueStaffPerformanceView: React.FC = () => {
  const {
    records,
    filteredRecords,
    filteredPayments,
    filteredFollowups,
    providerSummaries,
    totalCartOutstanding,
    totalCollectionReceived,
  } = useCartDue();

  const [drilldownProvider, setDrilldownProvider] = useState<string | null>(null);
  const [drilldownSection, setDrilldownSection] = useState<'records' | 'payments' | 'followups'>('records');

  const topProvider = providerSummaries[0] || null;
  const totalFollowupsDone = providerSummaries.reduce((s, p) => s + p.followups_completed, 0);
  const totalFollowupsAll = providerSummaries.reduce(
    (s, p) => s + p.followups_completed + p.followups_pending + p.followups_overdue,
    0
  );
  const overallFollowupCompletion =
    totalFollowupsAll > 0 ? Math.round((totalFollowupsDone / totalFollowupsAll) * 100) : 0;

  const overallOriginalAmount = filteredRecords.reduce((s, r) => s + r.original_amount, 0);
  const overallRecoveryPct =
    overallOriginalAmount > 0
      ? Math.round(((overallOriginalAmount - totalCartOutstanding) / overallOriginalAmount) * 100)
      : 0;

  // Top 10 Providers BarChart
  const top10Chart = useMemo(() => {
    return providerSummaries.slice(0, 10).map(p => ({
      name: p.provider_name.length > 18 ? `${p.provider_name.slice(0, 16)}...` : p.provider_name,
      ngoDue: p.ngo_outstanding,
      normalDue: p.normal_outstanding,
      unclassifiedDue: p.unclassified_outstanding,
      collections: p.total_collections_received,
    }));
  }, [providerSummaries]);

  // Monthly Provider Trend (Remaining Due vs Cash Collections Linked)
  const monthlyProviderTrend = useMemo(() => {
    const map = new Map<string, { month: string; outstanding: number; collections: number }>();
    filteredRecords.forEach(r => {
      const m = r.record_date ? r.record_date.slice(0, 7) : 'Unknown';
      if (!map.has(m)) map.set(m, { month: m, outstanding: 0, collections: 0 });
      map.get(m)!.outstanding += Number(r.remaining_amount || 0);
    });
    filteredPayments.forEach(p => {
      if (p.payment_method === 'Advance Credit') return;
      const m = p.payment_date ? p.payment_date.slice(0, 7) : 'Unknown';
      if (!map.has(m)) map.set(m, { month: m, outstanding: 0, collections: 0 });
      map.get(m)!.collections += Number(p.amount || 0);
    });
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [filteredRecords, filteredPayments]);

  // Daily Provider & Follow-up Activity Trend
  const dailyActivityTrend = useMemo(() => {
    const map = new Map<string, { date: string; due: number; collections: number }>();
    filteredRecords.forEach(r => {
      if (!r.record_date) return;
      if (!map.has(r.record_date)) map.set(r.record_date, { date: r.record_date, due: 0, collections: 0 });
      map.get(r.record_date)!.due += Number(r.remaining_amount || 0);
    });
    filteredPayments.forEach(p => {
      if (p.payment_method === 'Advance Credit' || !p.payment_date) return;
      if (!map.has(p.payment_date)) map.set(p.payment_date, { date: p.payment_date, due: 0, collections: 0 });
      map.get(p.payment_date)!.collections += Number(p.amount || 0);
    });
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredRecords, filteredPayments]);

  const drilldownRecords = useMemo(() => {
    if (!drilldownProvider) return [];
    return filteredRecords.filter(r => (r.provider_name || 'General Provider') === drilldownProvider);
  }, [drilldownProvider, filteredRecords]);

  const drilldownPayments = useMemo(() => {
    if (!drilldownProvider) return [];
    const recIds = new Set(drilldownRecords.map(r => r.id));
    return filteredPayments.filter(p => recIds.has(p.record_id));
  }, [drilldownProvider, drilldownRecords, filteredPayments]);

  const drilldownFollowups = useMemo(() => {
    if (!drilldownProvider) return [];
    return filteredFollowups.filter(f => (f.provider_name || 'General Provider') === drilldownProvider);
  }, [drilldownProvider, filteredFollowups]);

  const handleExportCsv = () => {
    const headers = [
      'Rank',
      'Provider / Staff',
      'Associated Clinics',
      'Clients Handled',
      'Cart Due Records',
      'Original Due',
      'Paid Amount',
      'Collections Linked (Cash)',
      'Remaining Outstanding',
      'Avg Outstanding Per Client',
      'Recovery %',
      'Follow-ups Completed',
      'Follow-ups Pending',
      'Follow-ups Overdue',
    ];
    const rows = providerSummaries.map((p, idx) => [
      idx + 1,
      `"${p.provider_name.replace(/"/g, '""')}"`,
      `"${p.associated_clinics.join('; ').replace(/"/g, '""')}"`,
      p.unique_clients,
      p.total_records,
      p.total_original_amount.toFixed(2),
      p.total_paid.toFixed(2),
      p.total_collections_received.toFixed(2),
      p.total_outstanding.toFixed(2),
      p.avg_outstanding_per_client.toFixed(2),
      p.collection_rate,
      p.followups_completed,
      p.followups_pending,
      p.followups_overdue,
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cart_due_staff_performance_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Stethoscope className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <span>Cart Due Staff / Provider Performance</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Provider-level outstanding exposure, cash collections linked to each Provider&apos;s Cart Due records, and follow-up execution
          </p>
        </div>

        {providerSummaries.length > 0 && (
          <button
            onClick={handleExportCsv}
            className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition-colors self-start sm:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      {records.length === 0 || filteredRecords.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 text-xs">
          {records.length === 0
            ? 'No Cart Due records available yet. Import your Cart Due Excel file to view staff/provider performance.'
            : 'No Cart Due records match the current filters.'}
        </div>
      ) : (
        <>
          {/* 5 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Users className="w-3 h-3" /> Active Providers
              </span>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {providerSummaries.length}
              </div>
              <span className="text-[10px] text-slate-400">Staff handling Cart Dues</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Total Provider Outstanding
              </span>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1">
                {formatCurrency(totalCartOutstanding)}
              </div>
              <span className="text-[10px] text-slate-400">
                Top: {topProvider ? topProvider.provider_name : '—'}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <TrendingUp className="w-3 h-3 text-emerald-500" /> Cash Collections Linked
              </span>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCurrency(totalCollectionReceived)}
              </div>
              <span className="text-[10px] text-slate-400">Linked to provider records</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Award className="w-3 h-3 text-indigo-500" /> Portfolio Recovery
              </span>
              <div className="text-xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
                {overallRecoveryPct}%
              </div>
              <span className="text-[10px] text-slate-400">Paid / Original Cart Due</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-amber-500" /> Follow-up Completion
              </span>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {overallFollowupCompletion}%
              </div>
              <span className="text-[10px] text-slate-400">
                {totalFollowupsDone} of {totalFollowupsAll} completed
              </span>
            </div>
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Top 10 Providers: Outstanding Exposure vs Collections
                </h3>
                <p className="text-[11px] text-slate-400">
                  Stacked NGO, Normal, and Unclassified dues against cash payments received
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={top10Chart} margin={{ top: 10, right: 10, left: -15, bottom: 30 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="name" angle={-20} textAnchor="end" tick={{ fontSize: 10, fill: '#94a3b8' }} interval={0} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={v => `₹${formatCompactNumber(v)}`} />
                    <Tooltip
                      formatter={(val: unknown) => [formatCurrency(Number(val) || 0), '']}
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="ngoDue" name="NGO Due" stackId="due" fill="#F59E0B" />
                    <Bar dataKey="normalDue" name="Normal Due" stackId="due" fill="#3B82F6" />
                    <Bar dataKey="unclassifiedDue" name="Unclassified Due" stackId="due" fill="#64748B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="collections" name="Collections" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Monthly Provider Due vs Collection Comparison
                </h3>
                <p className="text-[11px] text-slate-400">
                  Monthly comparison across active providers and date range
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyProviderTrend} margin={{ top: 10, right: 10, left: -15, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={v => `₹${formatCompactNumber(v)}`} />
                    <Tooltip
                      formatter={(val: unknown) => [formatCurrency(Number(val) || 0), '']}
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="outstanding" name="Remaining Due" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="collections" name="Cash Collections" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Daily Trend */}
          <div className="p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Daily Staff Due &amp; Collection Activity
              </h3>
              <p className="text-[11px] text-slate-400">Chronological outstanding vs cash receipts</p>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyActivityTrend} margin={{ top: 10, right: 10, left: -15, bottom: 15 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={v => `₹${formatCompactNumber(v)}`} />
                  <Tooltip
                    formatter={(val: unknown) => [formatCurrency(Number(val) || 0), '']}
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="due" name="Remaining Due" stroke="#4F46E5" strokeWidth={2.5} dot={{ r: 2 }} />
                  <Line type="monotone" dataKey="collections" name="Cash Collections" stroke="#10B981" strokeWidth={2} dot={{ r: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Staff Ranking Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Provider / Staff Performance Ranking ({providerSummaries.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Click any Provider row to inspect their Cart Due records, linked payments, and follow-up history
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                    <th className="py-2.5 px-3">Rank</th>
                    <th className="py-2.5 px-3">Provider Name</th>
                    <th className="py-2.5 px-3 text-right">Clients</th>
                    <th className="py-2.5 px-3 text-right">Records</th>
                    <th className="py-2.5 px-3 text-right">Original Due</th>
                    <th className="py-2.5 px-3 text-right">Cash Collections</th>
                    <th className="py-2.5 px-3 text-right">Remaining Due</th>
                    <th className="py-2.5 px-3 text-right">Avg / Client</th>
                    <th className="py-2.5 px-3 text-right">Recovery %</th>
                    <th className="py-2.5 px-3 text-center">Follow-ups (Done / Pend / Over)</th>
                    <th className="py-2.5 px-3 text-right">Drill-down</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {providerSummaries.map((p, idx) => (
                    <tr
                      key={p.provider_name}
                      onClick={() => {
                        setDrilldownSection('records');
                        setDrilldownProvider(p.provider_name);
                      }}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-3 font-mono text-slate-400">#{idx + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                        <div>{p.provider_name}</div>
                        <div className="text-[10px] font-normal text-slate-400 truncate max-w-[200px]">
                          {p.associated_clinics.join(', ')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.unique_clients}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">{p.total_records}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatCurrency(p.total_original_amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                        {formatCurrency(p.total_collections_received)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                        {formatCurrency(p.total_outstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatCurrency(p.avg_outstanding_per_client)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        <span
                          className={
                            p.collection_rate >= 70
                              ? 'text-emerald-600'
                              : p.collection_rate >= 35
                              ? 'text-amber-600'
                              : 'text-rose-600'
                          }
                        >
                          {p.collection_rate}%
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                        <span className="text-emerald-600 font-semibold">{p.followups_completed}</span>
                        {' / '}
                        <span className="text-amber-600 font-semibold">{p.followups_pending}</span>
                        {' / '}
                        <span className="text-rose-600 font-semibold">{p.followups_overdue}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => {
                            setDrilldownSection('records');
                            setDrilldownProvider(p.provider_name);
                          }}
                          className="px-2.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-semibold inline-flex items-center gap-1 hover:bg-indigo-100"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Provider Drill-Down Modal */}
      {drilldownProvider && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[88vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-indigo-600" />
                  <span>{drilldownProvider} — Operational Breakdown</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  {drilldownRecords.length} Records · {drilldownPayments.length} Linked Payments · {drilldownFollowups.length} Follow-ups
                </p>
              </div>
              <button
                onClick={() => setDrilldownProvider(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-slate-50/40 dark:bg-slate-900">
              <button
                onClick={() => setDrilldownSection('records')}
                className={`px-3 py-1 rounded-lg font-semibold ${
                  drilldownSection === 'records'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                Cart Due Records ({drilldownRecords.length})
              </button>
              <button
                onClick={() => setDrilldownSection('payments')}
                className={`px-3 py-1 rounded-lg font-semibold ${
                  drilldownSection === 'payments'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                Linked Payments ({drilldownPayments.length})
              </button>
              <button
                onClick={() => setDrilldownSection('followups')}
                className={`px-3 py-1 rounded-lg font-semibold ${
                  drilldownSection === 'followups'
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                Follow-ups ({drilldownFollowups.length})
              </button>
            </div>

            <div className="flex-1 overflow-auto">
              {drilldownSection === 'records' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[11px]">
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Client ID</th>
                      <th className="py-2 px-3">Client Name</th>
                      <th className="py-2 px-3">Clinic</th>
                      <th className="py-2 px-3 text-right">Original</th>
                      <th className="py-2 px-3 text-right">Paid</th>
                      <th className="py-2 px-3 text-right">Remaining</th>
                      <th className="py-2 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {drilldownRecords.map(r => (
                      <tr key={r.id}>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{formatDate(r.record_date)}</td>
                        <td className="py-2 px-3 font-mono">{r.client_id || 'Missing'}</td>
                        <td className="py-2 px-3 font-semibold">{r.client_name}</td>
                        <td className="py-2 px-3 text-slate-500">{r.resolved_clinic_name || 'Unassigned Clinic'}</td>
                        <td className="py-2 px-3 text-right font-mono">{formatCurrency(r.original_amount)}</td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-600">{formatCurrency(r.paid_amount)}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-blue-600">{formatCurrency(r.remaining_amount)}</td>
                        <td className="py-2 px-3 text-center">{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {drilldownSection === 'payments' && (
                drilldownPayments.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 italic">No payment transactions linked to this provider&apos;s records.</div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[11px]">
                        <th className="py-2 px-3">Payment Date</th>
                        <th className="py-2 px-3">Client ID</th>
                        <th className="py-2 px-3">Client</th>
                        <th className="py-2 px-3">Method</th>
                        <th className="py-2 px-3">Ref</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {drilldownPayments.map(p => (
                        <tr key={p.id}>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{formatDate(p.payment_date)}</td>
                          <td className="py-2 px-3 font-mono">{p.client_id || '—'}</td>
                          <td className="py-2 px-3 font-semibold">{p.client_name}</td>
                          <td className="py-2 px-3">{p.payment_method}</td>
                          <td className="py-2 px-3 font-mono text-slate-400">{p.reference_no || '—'}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-600">
                            {formatCurrency(p.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              )}

              {drilldownSection === 'followups' && (
                drilldownFollowups.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 italic flex flex-col items-center gap-2">
                    <PhoneCall className="w-5 h-5 text-slate-400" />
                    <span>No follow-up logs recorded under this provider.</span>
                  </div>
                ) : (
                  <div className="p-4 space-y-2.5">
                    {drilldownFollowups.map(f => (
                      <div key={f.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {f.client_name} ({f.client_id || 'No ID'}) · {f.contact_method} ({f.contact_result})
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-200 dark:bg-slate-700">
                            {f.status}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 italic mt-1">&ldquo;{f.notes}&rdquo;</p>
                        <div className="text-[10px] font-mono text-slate-400 mt-1">
                          Logged: {formatDate(f.followup_date)}
                          {f.next_followup_date ? ` · Next Scheduled: ${formatDate(f.next_followup_date)}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
