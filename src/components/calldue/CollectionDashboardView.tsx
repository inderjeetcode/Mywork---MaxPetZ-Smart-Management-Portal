import React, { useState, useMemo } from 'react';
import {
  CreditCard,
  TrendingUp,
  Calendar,
  Building2,
  Users,
  Receipt,
  Download,
  Search,
  Filter,
  CheckCircle2,
  Plus,
  ArrowUpRight,
  PieChart as PieIcon,
  Layers,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { useFollowUp } from '../../context/FollowUpContext';
import { useDues } from '../../context/DuesContext';
import { RecordPaymentModal } from './RecordPaymentModal';
import { PaymentMode } from '../../types';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#64748b'];

export const CollectionDashboardView: React.FC = () => {
  const { paymentTransactions } = useFollowUp();
  const { invoices, totalOutstanding, availableClinics } = useDues();

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [clinicFilter, setClinicFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'this_month' | 'last_month'>('all');

  const todayStr = new Date().toISOString().split('T')[0];
  const thisMonthStr = todayStr.substring(0, 7); // YYYY-MM

  // KPI Calculations
  const {
    totalReceived,
    todayReceived,
    thisMonthReceived,
    fullyPaidCount,
    partiallyPaidCount,
  } = useMemo(() => {
    let tot = 0;
    let today = 0;
    let month = 0;

    paymentTransactions.forEach(p => {
      const amt = Number(p.received_amount) || 0;
      tot += amt;
      if (p.payment_date === todayStr) today += amt;
      if (p.payment_date.startsWith(thisMonthStr)) month += amt;
    });

    const fullyPaid = invoices.filter(i => i.status === 'Paid' || Number(i.balance) <= 0.01).length;
    const partiallyPaid = invoices.filter(
      i => (i.status === 'Partially Paid' || i.status === 'Partial') && Number(i.balance) > 0.01
    ).length;

    return {
      totalReceived: tot,
      todayReceived: today,
      thisMonthReceived: month,
      fullyPaidCount: fullyPaid,
      partiallyPaidCount: partiallyPaid,
    };
  }, [paymentTransactions, invoices, todayStr, thisMonthStr]);

  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    return paymentTransactions.filter(p => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          p.client_name.toLowerCase().includes(q) ||
          p.client_id.toLowerCase().includes(q) ||
          p.invoice_no.toLowerCase().includes(q) ||
          (p.transaction_reference && p.transaction_reference.toLowerCase().includes(q)) ||
          p.clinic_name.toLowerCase().includes(q);
        if (!matches) return false;
      }

      // Clinic
      if (clinicFilter !== 'all' && p.clinic_name !== clinicFilter) {
        return false;
      }

      // Mode
      if (modeFilter !== 'all' && p.payment_mode !== modeFilter) {
        return false;
      }

      // Date
      if (dateFilter === 'today' && p.payment_date !== todayStr) return false;
      if (dateFilter === 'this_month' && !p.payment_date.startsWith(thisMonthStr)) return false;

      return true;
    });
  }, [paymentTransactions, searchQuery, clinicFilter, modeFilter, dateFilter, todayStr, thisMonthStr]);

  // Daily Trend Chart Data (Last 14 days or grouped)
  const dailyTrendData = useMemo(() => {
    const map = new Map<string, number>();
    paymentTransactions.forEach(p => {
      const d = p.payment_date;
      map.set(d, (map.get(d) || 0) + (Number(p.received_amount) || 0));
    });

    return Array.from(map.entries())
      .map(([date, amount]) => ({ date, amount }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
  }, [paymentTransactions]);

  // Clinic Breakdown Data
  const clinicBreakdownData = useMemo(() => {
    const map = new Map<string, number>();
    paymentTransactions.forEach(p => {
      const c = p.clinic_name || 'Other';
      map.set(c, (map.get(c) || 0) + (Number(p.received_amount) || 0));
    });

    return Array.from(map.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);
  }, [paymentTransactions]);

  // Mode Distribution Data
  const modeDistributionData = useMemo(() => {
    const map = new Map<string, number>();
    paymentTransactions.forEach(p => {
      const m = p.payment_mode || 'Other';
      map.set(m, (map.get(m) || 0) + (Number(p.received_amount) || 0));
    });

    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [paymentTransactions]);

  // NGO vs Non-NGO split
  const ngoVsNonNgoData = useMemo(() => {
    let ngoAmt = 0;
    let nonNgoAmt = 0;

    paymentTransactions.forEach(p => {
      const amt = Number(p.received_amount) || 0;
      if (p.client_category === 'NGO') ngoAmt += amt;
      else nonNgoAmt += amt;
    });

    return [
      { name: 'NGO Division', value: ngoAmt },
      { name: 'Normal Clients', value: nonNgoAmt },
    ];
  }, [paymentTransactions]);

  const handleExportCSV = () => {
    const headers = [
      'Transaction ID',
      'Payment Date',
      'Invoice No',
      'Client ID',
      'Client Name',
      'Client Category',
      'Clinic Name',
      'Payment Mode',
      'Transaction Ref',
      'Received Amount',
      'Recorded By',
      'Notes',
    ];

    const rows = filteredTransactions.map(p => [
      `"${p.id}"`,
      p.payment_date,
      `"${p.invoice_no}"`,
      `"${p.client_id}"`,
      `"${p.client_name.replace(/"/g, '""')}"`,
      p.client_category,
      `"${p.clinic_name.replace(/"/g, '""')}"`,
      p.payment_mode,
      `"${(p.transaction_reference || '').replace(/"/g, '""')}"`,
      p.received_amount,
      `"${(p.created_by_name || '').replace(/"/g, '""')}"`,
      `"${(p.notes || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `MaxPetZ_Payment_Collection_Ledger_${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <CreditCard className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            Payment Collection & Realized Revenue
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verified receipts ledger, recovery rate analytics & daily financial reconciliations
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 shadow-2xs transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Collection Ledger</span>
          </button>

          <button
            onClick={() => setPaymentModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 text-white shadow-2xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>+ Record New Payment</span>
          </button>
        </div>
      </div>

      {/* 6 Collection KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Total Collection Received */}
        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-1">
            <span className="text-[11px] font-semibold">Total Recovered</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-300 truncate">
            ₹{totalReceived.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
            {paymentTransactions.length} receipts
          </div>
        </div>

        {/* Card 2: Today's Collection */}
        <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 shadow-2xs">
          <div className="flex items-center justify-between text-blue-600 dark:text-blue-400 mb-1">
            <span className="text-[11px] font-semibold">Today's Receipts</span>
            <Calendar className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-lg font-bold font-mono text-blue-700 dark:text-blue-300 truncate">
            ₹{todayReceived.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-blue-500 dark:text-blue-400 mt-0.5">Collected today</div>
        </div>

        {/* Card 3: This Month's Collection */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-semibold">This Month</span>
            <Receipt className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100 truncate">
            ₹{thisMonthReceived.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Current billing cycle</div>
        </div>

        {/* Card 4: Fully Paid Invoices */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-semibold">Fully Settled</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">
            {fullyPaidCount}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Zero due invoices</div>
        </div>

        {/* Card 5: Partially Paid Invoices */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-semibold">Partially Paid</span>
            <Layers className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg font-bold font-mono text-amber-600 dark:text-amber-400">
            {partiallyPaidCount}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Partial recoveries</div>
        </div>

        {/* Card 6: Remaining Outstanding */}
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 shadow-2xs">
          <div className="flex items-center justify-between text-red-600 dark:text-red-400 mb-1">
            <span className="text-[11px] font-semibold">Remaining Dues</span>
            <CreditCard className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-lg font-bold font-mono text-red-700 dark:text-red-300 truncate">
            ₹{totalOutstanding.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-red-500 dark:text-red-400 mt-0.5">Across all clinics</div>
        </div>
      </div>

      {/* Analytics Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: Daily Collection Trend */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Daily Realized Collection Trend
              </h3>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                Receipts by payment date
              </p>
            </div>
          </div>
          <div className="h-64">
            {dailyTrendData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No collection transactions recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyTrendData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#64748b" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#64748b" tickFormatter={v => `₹${v / 1000}k`} />
                  <Tooltip
                    formatter={(v: any) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Received Amount']}
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '12px' }}
                  />
                  <Bar dataKey="amount" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 2: Clinic-wise Realized Collection */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Clinic-Wise Collection Distribution
              </h3>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                Top performing hospital branches
              </p>
            </div>
          </div>
          <div className="h-64">
            {clinicBreakdownData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No clinic payment data available.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={clinicBreakdownData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#334155" opacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 11 }} stroke="#64748b" tickFormatter={v => `₹${v / 1000}k`} />
                  <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 11 }} stroke="#64748b" />
                  <Tooltip
                    formatter={(v: any) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Collected']}
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '12px' }}
                  />
                  <Bar dataKey="amount" fill="#2563eb" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 3: Payment Mode Distribution */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Payment Channel Breakdown
              </h3>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                UPI vs Cash vs Bank Transfer vs Card
              </p>
            </div>
          </div>
          <div className="h-60">
            {modeDistributionData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No payment mode records yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={modeDistributionData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {modeDistributionData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: any) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Amount']}
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 4: NGO vs Non-NGO Realized Collection */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Category Recovery Ratio
              </h3>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                NGO Division vs Normal Retail Clients
              </p>
            </div>
          </div>
          <div className="h-60">
            {ngoVsNonNgoData.every(d => d.value === 0) ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No categorical payment records yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={ngoVsNonNgoData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    <Cell fill="#8b5cf6" />
                    <Cell fill="#2563eb" />
                  </Pie>
                  <Tooltip
                    formatter={(v: any) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Recovered']}
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Filterable Transactions Table */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-600" />
            <span>Complete Realized Collection Ledger ({filteredTransactions.length} receipts)</span>
          </h2>

          {/* Quick Filters */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search receipt, invoice, client..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 w-52"
              />
            </div>

            <select
              value={clinicFilter}
              onChange={e => setClinicFilter(e.target.value)}
              className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="all">All Clinics</option>
              {availableClinics.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={modeFilter}
              onChange={e => setModeFilter(e.target.value)}
              className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="all">All Modes</option>
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Card">Card</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
          {filteredTransactions.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              No payment transactions found matching your filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Payment Date</th>
                    <th className="py-3 px-3">Invoice No</th>
                    <th className="py-3 px-3">Client & ID</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Clinic</th>
                    <th className="py-3 px-3">Payment Mode</th>
                    <th className="py-3 px-3">Reference / UTR</th>
                    <th className="py-3 px-3 text-right">Received Amount</th>
                    <th className="py-3 px-4">Recorded By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredTransactions.map(item => (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-700 dark:text-slate-300">
                        {item.payment_date}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-slate-100">
                        #{item.invoice_no}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {item.client_name}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          ID: {item.client_id}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                            item.client_category === 'NGO'
                              ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                              : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {item.client_category === 'NGO' ? 'NGO' : 'Normal'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {item.clinic_name}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                        {item.payment_mode}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">
                        {item.transaction_reference || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
                        ₹{item.received_amount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 text-[11px]">
                        {item.created_by_name || 'Staff'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Record Payment Modal */}
      {paymentModalOpen && (
        <RecordPaymentModal
          isOpen={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
        />
      )}
    </div>
  );
};
