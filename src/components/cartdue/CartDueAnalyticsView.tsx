import React, { useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { BarChart3, RotateCcw, Search } from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import { formatINR } from '../../utils/formatters';

const STATUS_COLORS = ['#3b82f6', '#10b981', '#6366f1', '#f59e0b', '#ef4444', '#64748b'];

export const CartDueAnalyticsView: React.FC = () => {
  const {
    records,
    payments,
    followUps,
    availableProviders,
    getAllocatedAdvanceForRecord,
  } = useCartDue();

  const [providerFilter, setProviderFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const scopedRecords = useMemo(() => {
    const q = clientFilter.trim().toLowerCase();
    return records.filter(r => {
      if (providerFilter !== 'all' && r.provider_name !== providerFilter) return false;
      if (startDate && r.record_date < startDate) return false;
      if (endDate && r.record_date > endDate) return false;
      if (q) {
        return (
          r.client_name.toLowerCase().includes(q) || r.client_id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [records, providerFilter, clientFilter, startDate, endDate]);

  const scopedPayments = useMemo(() => {
    const q = clientFilter.trim().toLowerCase();
    return payments.filter(p => {
      if (startDate && p.payment_date < startDate) return false;
      if (endDate && p.payment_date > endDate) return false;
      if (q) {
        return p.client_name.toLowerCase().includes(q) || p.client_id.toLowerCase().includes(q);
      }
      return true;
    });
  }, [payments, clientFilter, startDate, endDate]);

  // 1. Provider-wise Cart Outstanding
  const providerData = useMemo(() => {
    const map = new Map<string, { name: string; remaining: number; original: number; count: number }>();
    scopedRecords.forEach(r => {
      const k = r.provider_name || 'Unassigned';
      if (!map.has(k)) map.set(k, { name: k, remaining: 0, original: 0, count: 0 });
      const e = map.get(k)!;
      e.original += Number(r.original_amount) || 0;
      e.remaining += r.status !== 'Paid' ? Number(r.remaining_amount) || 0 : 0;
      e.count += 1;
    });
    return Array.from(map.values())
      .map(v => ({
        ...v,
        remaining: Math.round(v.remaining * 100) / 100,
        original: Math.round(v.original * 100) / 100,
      }))
      .sort((a, b) => b.remaining - a.remaining);
  }, [scopedRecords]);

  // 2. Client-wise Cart Outstanding & Top 10 Outstanding Clients
  const clientOutstandingList = useMemo(() => {
    const map = new Map<
      string,
      { clientId: string; clientName: string; remaining: number; original: number; paidPlusAdv: number; count: number }
    >();
    scopedRecords.forEach(r => {
      const key = r.client_id.trim().toUpperCase();
      if (!map.has(key)) {
        map.set(key, {
          clientId: r.client_id,
          clientName: r.client_name,
          remaining: 0,
          original: 0,
          paidPlusAdv: 0,
          count: 0,
        });
      }
      const e = map.get(key)!;
      e.original += Number(r.original_amount) || 0;
      e.paidPlusAdv += (Number(r.paid_amount) || 0) + getAllocatedAdvanceForRecord(r.id);
      e.remaining += r.status !== 'Paid' ? Number(r.remaining_amount) || 0 : 0;
      e.count += 1;
    });
    return Array.from(map.values()).sort((a, b) => b.remaining - a.remaining);
  }, [scopedRecords, getAllocatedAdvanceForRecord]);

  const top10Clients = useMemo(() => clientOutstandingList.slice(0, 10), [clientOutstandingList]);

  // 3. Daily Cart Due Trend
  const dailyTrend = useMemo(() => {
    const map = new Map<string, { date: string; billed: number; remaining: number }>();
    scopedRecords.forEach(r => {
      const d = r.record_date || 'Unknown';
      if (!map.has(d)) map.set(d, { date: d, billed: 0, remaining: 0 });
      const e = map.get(d)!;
      e.billed += Number(r.original_amount) || 0;
      e.remaining += r.status !== 'Paid' ? Number(r.remaining_amount) || 0 : 0;
    });
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [scopedRecords]);

  // 4. Monthly Cart Due Trend
  const monthlyTrend = useMemo(() => {
    const map = new Map<string, { month: string; billed: number; remaining: number }>();
    scopedRecords.forEach(r => {
      const m = (r.record_date || '').slice(0, 7) || 'Unknown';
      if (!map.has(m)) map.set(m, { month: m, billed: 0, remaining: 0 });
      const e = map.get(m)!;
      e.billed += Number(r.original_amount) || 0;
      e.remaining += r.status !== 'Paid' ? Number(r.remaining_amount) || 0 : 0;
    });
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [scopedRecords]);

  // 5. Client-wise Collection Report
  const clientCollectionReport = useMemo(() => {
    const map = new Map<string, { clientId: string; clientName: string; collected: number; txCount: number }>();
    scopedPayments.forEach(p => {
      const k = p.client_id.trim().toUpperCase();
      if (!map.has(k)) {
        map.set(k, { clientId: p.client_id, clientName: p.client_name, collected: 0, txCount: 0 });
      }
      const e = map.get(k)!;
      e.collected += Number(p.amount) || 0;
      e.txCount += 1;
    });
    return Array.from(map.values()).sort((a, b) => b.collected - a.collected);
  }, [scopedPayments]);

  // 6. Follow-up Status Distribution
  const followUpStatusDist = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const counts: Record<string, number> = {
      pending: 0,
      connected: 0,
      payment_promised: 0,
      completed: 0,
      overdue: 0,
      cancelled: 0,
    };
    followUps.forEach(f => {
      if (f.status !== 'completed' && f.status !== 'cancelled' && f.followup_date < todayStr) {
        counts.overdue++;
      } else {
        counts[f.status] = (counts[f.status] || 0) + 1;
      }
    });
    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name: name.replace('_', ' ').toUpperCase(), value }));
  }, [followUps]);

  return (
    <div className="space-y-5">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cart Due Analytics &amp; Reports
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Client-wise, provider-wise, daily/monthly trends, Top 10 outstanding clients &amp; collection insights
          </p>
        </div>
      </div>

      <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={clientFilter}
            onChange={e => setClientFilter(e.target.value)}
            placeholder="Filter by client name or Client ID..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          />
        </div>

        <select
          value={providerFilter}
          onChange={e => setProviderFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
        >
          <option value="all">All Providers</option>
          {availableProviders.map(p => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5 text-xs">
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            className="px-2 py-1 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            className="px-2 py-1 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          />
        </div>

        <button
          onClick={() => {
            setProviderFilter('all');
            setClientFilter('');
            setStartDate('');
            setEndDate('');
          }}
          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Charts Grid Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Provider-wise Cart Outstanding */}
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-500" />
            <span>Provider-wise Cart Outstanding (₹)</span>
          </h3>
          {providerData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No Cart Due records for selected filters.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={providerData.slice(0, 8)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.15} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                  <Bar dataKey="remaining" name="Remaining Due" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Daily Cart Due Trend */}
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            Daily Cart Due Trend (₹)
          </h3>
          {dailyTrend.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No date trend available.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.15} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                  <Area
                    type="monotone"
                    dataKey="remaining"
                    name="Remaining Due"
                    stroke="#6366f1"
                    fill="#6366f1"
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Charts Grid Row 2: Monthly Trend + Follow-up Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            Monthly Cart Due Trend (₹)
          </h3>
          {monthlyTrend.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No monthly data available.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.15} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                  <Bar dataKey="billed" name="Original Billed" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="remaining" name="Remaining Due" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            Cart Due Follow-up Status Distribution
          </h3>
          {followUpStatusDist.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No Cart Due follow-ups scheduled yet.
            </div>
          ) : (
            <div className="h-56 flex items-center">
              <ResponsiveContainer width="60%" height="100%">
                <PieChart>
                  <Pie
                    data={followUpStatusDist}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {followUpStatusDist.map((_, idx) => (
                      <Cell key={idx} fill={STATUS_COLORS[idx % STATUS_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="w-[40%] space-y-1.5 text-xs">
                {followUpStatusDist.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 truncate text-slate-600 dark:text-slate-300">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: STATUS_COLORS[idx % STATUS_COLORS.length] }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-mono font-bold">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Top 10 Outstanding Clients & Client-wise Collection Report */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Top 10 Outstanding Cart Clients
            </h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 px-4">Client</th>
                <th className="py-2 px-4 text-right">Records</th>
                <th className="py-2 px-4 text-right">Remaining Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {top10Clients.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-slate-400">
                    No client records yet.
                  </td>
                </tr>
              ) : (
                top10Clients.map(c => (
                  <tr key={c.clientId}>
                    <td className="py-2 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {c.clientName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">ID: {c.clientId}</div>
                    </td>
                    <td className="py-2 px-4 text-right font-mono">{c.count}</td>
                    <td className="py-2 px-4 text-right font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                      {formatINR(c.remaining)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Client-wise Collection Report
            </h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 px-4">Client</th>
                <th className="py-2 px-4 text-right">Payments</th>
                <th className="py-2 px-4 text-right">Total Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {clientCollectionReport.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-slate-400">
                    No collections recorded yet.
                  </td>
                </tr>
              ) : (
                clientCollectionReport.slice(0, 12).map(c => (
                  <tr key={c.clientId}>
                    <td className="py-2 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {c.clientName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">ID: {c.clientId}</div>
                    </td>
                    <td className="py-2 px-4 text-right font-mono">{c.txCount}</td>
                    <td className="py-2 px-4 text-right font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatINR(c.collected)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Client-wise Cart Outstanding Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Client-wise Cart Outstanding Summary ({clientOutstandingList.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
                <th className="py-2.5 px-4">Client ID</th>
                <th className="py-2.5 px-4">Client Name</th>
                <th className="py-2.5 px-4 text-right">Records</th>
                <th className="py-2.5 px-4 text-right">Original (Ext)</th>
                <th className="py-2.5 px-4 text-right">Paid + Adv</th>
                <th className="py-2.5 px-4 text-right">Remaining Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {clientOutstandingList.slice(0, 25).map(c => (
                <tr key={c.clientId}>
                  <td className="py-2 px-4 font-mono">{c.clientId}</td>
                  <td className="py-2 px-4 font-semibold">{c.clientName}</td>
                  <td className="py-2 px-4 text-right font-mono">{c.count}</td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums">
                    {formatINR(c.original)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatINR(c.paidPlusAdv)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                    {formatINR(c.remaining)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
