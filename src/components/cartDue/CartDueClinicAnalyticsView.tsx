import React, { useMemo, useState } from 'react';
import {
  Building2,
  TrendingUp,
  Users,
  FileSpreadsheet,
  Award,
  Download,
  MapPin,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  X,
  Eye,
  Power,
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
import { CartDueClinicMappingScope } from '../../types';
import { formatCurrency, formatCompactNumber, formatDate } from '../../utils/formatters';

export const CartDueClinicAnalyticsView: React.FC = () => {
  const {
    records,
    filteredRecords,
    filteredPayments,
    clinicSummaries,
    clinicMappings,
    clinicMappingsReady,
    availableClients,
    availableProviders,
    totalCartOutstanding,
    totalCollectionReceived,
    addClinicMapping,
    toggleClinicMappingStatus,
    deleteClinicMapping,
  } = useCartDue();

  const [drilldownClinic, setDrilldownClinic] = useState<string | null>(null);
  const [mappingModalOpen, setMappingModalOpen] = useState(false);

  // Mapping Form State
  const [mapScope, setMapScope] = useState<CartDueClinicMappingScope>('CLIENT_ID');
  const [mapClientId, setMapClientId] = useState('');
  const [mapProviderName, setMapProviderName] = useState('');
  const [mapRecordId, setMapRecordId] = useState('');
  const [mapClinicName, setMapClinicName] = useState('');
  const [mapNotes, setMapNotes] = useState('');
  const [mapSaving, setMapSaving] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const highestClinic = clinicSummaries[0] || null;
  const unassignedSummary = clinicSummaries.find(c => c.is_unassigned) || null;

  const totalFilteredClients = useMemo(() => {
    const keys = new Set(
      filteredRecords.map(r => {
        const cleanId = (r.client_id || '').trim();
        return cleanId ? cleanId.toUpperCase() : `UNCLASSIFIED_REC:${r.id}`;
      })
    );
    return keys.size;
  }, [filteredRecords]);

  const avgOutstandingOverall = totalFilteredClients > 0 ? totalCartOutstanding / totalFilteredClients : 0;

  // Top 10 Clinics Comparison BarChart
  const top10ClinicsChart = useMemo(() => {
    return clinicSummaries.slice(0, 10).map(c => ({
      name: c.clinic_name.length > 20 ? `${c.clinic_name.slice(0, 18)}...` : c.clinic_name,
      fullName: c.clinic_name,
      ngo: c.ngo_outstanding,
      normal: c.normal_outstanding,
      unclassified: c.unclassified_outstanding,
      collections: c.total_collections_received,
      outstanding: c.total_outstanding,
    }));
  }, [clinicSummaries]);

  // Top 5 clinic names for stacked Monthly Performance chart
  const topClinicNames = useMemo(() => {
    return clinicSummaries.slice(0, 5).map(c => c.clinic_name);
  }, [clinicSummaries]);

  const monthlyClinicPerformance = useMemo(() => {
    const map = new Map<string, Record<string, string | number>>();
    filteredRecords.forEach(r => {
      const m = r.record_date ? r.record_date.slice(0, 7) : 'Unknown';
      const clinic = r.resolved_clinic_name || 'Unassigned Clinic';
      const bucket = topClinicNames.includes(clinic) ? clinic : 'Other Clinics';
      if (!map.has(m)) {
        const init: Record<string, string | number> = { month: m, Total: 0 };
        topClinicNames.forEach(cn => {
          init[cn] = 0;
        });
        init['Other Clinics'] = 0;
        map.set(m, init);
      }
      const entry = map.get(m)!;
      entry[bucket] = Number(entry[bucket] || 0) + Number(r.remaining_amount || 0);
      entry['Total'] = Number(entry['Total'] || 0) + Number(r.remaining_amount || 0);
    });
    return Array.from(map.values()).sort((a, b) => String(a.month).localeCompare(String(b.month)));
  }, [filteredRecords, topClinicNames]);

  // Daily Outstanding & Collections Trend
  const dailyTrendData = useMemo(() => {
    const map = new Map<string, { date: string; due: number; collections: number }>();
    filteredRecords.forEach(r => {
      const d = r.record_date;
      if (!d) return;
      if (!map.has(d)) map.set(d, { date: d, due: 0, collections: 0 });
      map.get(d)!.due += Number(r.remaining_amount || 0);
    });
    filteredPayments.forEach(p => {
      if (p.payment_method === 'Advance Credit') return;
      const d = p.payment_date;
      if (!d) return;
      if (!map.has(d)) map.set(d, { date: d, due: 0, collections: 0 });
      map.get(d)!.collections += Number(p.amount || 0);
    });
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredRecords, filteredPayments]);

  const drilldownRecords = useMemo(() => {
    if (!drilldownClinic) return [];
    return filteredRecords.filter(r => (r.resolved_clinic_name || 'Unassigned Clinic') === drilldownClinic);
  }, [drilldownClinic, filteredRecords]);

  const handleSaveMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    setMapError(null);
    if (!mapClinicName.trim()) {
      setMapError('Verified Clinic Name is required.');
      return;
    }
    if (mapScope === 'CLIENT_ID' && !mapClientId.trim()) {
      setMapError('Client ID is required for Client ID mapping.');
      return;
    }
    if (mapScope === 'PROVIDER' && !mapProviderName.trim()) {
      setMapError('Provider Name is required for Provider mapping.');
      return;
    }
    if (mapScope === 'RECORD' && !mapRecordId.trim()) {
      setMapError('Target Cart Due record is required for Record mapping.');
      return;
    }

    setMapSaving(true);
    const res = await addClinicMapping({
      mapping_scope: mapScope,
      client_id: mapScope === 'CLIENT_ID' ? mapClientId.trim() : null,
      provider_name: mapScope === 'PROVIDER' ? mapProviderName.trim() : null,
      record_id: mapScope === 'RECORD' ? mapRecordId.trim() : null,
      clinic_name: mapClinicName.trim(),
      notes: mapNotes.trim() || undefined,
      is_active: true,
    });
    setMapSaving(false);

    if (!res.success) {
      setMapError(res.error || 'Failed to save verified clinic mapping.');
      return;
    }

    setMapClientId('');
    setMapProviderName('');
    setMapRecordId('');
    setMapClinicName('');
    setMapNotes('');
  };

  const handleExportCsv = () => {
    const headers = [
      'Rank',
      'Clinic Name',
      'Total Clients',
      'Total Records',
      'Open Records',
      'Original Cart Due',
      'Paid Amount',
      'Cash Collections Linked',
      'Remaining Outstanding',
      'NGO Outstanding',
      'Normal Outstanding',
      'Unclassified Outstanding',
      'Avg Outstanding Per Client',
      'Share %',
    ];
    const rows = clinicSummaries.map((c, idx) => [
      idx + 1,
      `"${c.clinic_name.replace(/"/g, '""')}"`,
      c.total_clients,
      c.total_records,
      c.open_records_count,
      c.total_original_amount.toFixed(2),
      c.total_paid.toFixed(2),
      c.total_collections_received.toFixed(2),
      c.total_outstanding.toFixed(2),
      c.ngo_outstanding.toFixed(2),
      c.normal_outstanding.toFixed(2),
      c.unclassified_outstanding.toFixed(2),
      c.avg_outstanding.toFixed(2),
      c.percentage_contribution.toFixed(1),
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cart_due_clinic_analytics_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const CLINIC_COLORS = ['#0284C7', '#4F46E5', '#F59E0B', '#10B981', '#EC4899'];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <span>Cart Due Clinic Analytics</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verified clinic attribution from Excel data and explicit Clinic Mappings — unmapped rows stay under &ldquo;Unassigned Clinic&rdquo;
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setMapError(null);
              setMappingModalOpen(true);
            }}
            className="px-3 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 text-white shadow-xs flex items-center gap-1.5 transition-colors"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Verified Clinic Mappings ({clinicMappings.length})</span>
          </button>
          {clinicSummaries.length > 0 && (
            <button
              onClick={handleExportCsv}
              className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Database Migration Notice if clinic mappings table missing */}
      {!clinicMappingsReady && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Clinic Mapping Schema Upgrade Pending: </span>
            Run the updated Cart Due SQL Migration under <strong>Dues Dashboard &rarr; Settings &amp; SQL</strong> to persist manual verified clinic mappings in Supabase.
          </div>
        </div>
      )}

      {/* Unassigned Clinic Transparency Banner */}
      {unassignedSummary && unassignedSummary.total_records > 0 && (
        <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <div className="text-slate-700 dark:text-slate-300">
              <strong className="font-semibold">Unassigned Clinic Notice:</strong>{' '}
              <span className="font-mono font-bold">{unassignedSummary.total_records}</span> Cart Due record
              {unassignedSummary.total_records === 1 ? '' : 's'} ({formatCurrency(unassignedSummary.total_outstanding)} remaining) have no Clinic column value or verified mapping. Clinics are never guessed automatically.
            </div>
          </div>
          <button
            onClick={() => {
              setMapError(null);
              setMappingModalOpen(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold shrink-0 hover:bg-slate-50"
          >
            Assign Verified Clinic
          </button>
        </div>
      )}

      {records.length === 0 || filteredRecords.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 text-xs">
          {records.length === 0
            ? 'No Cart Due records available yet. Import your Cart Due Excel file to view clinic analytics.'
            : 'No Cart Due records match the current filters.'}
        </div>
      ) : (
        <>
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Total Cart Outstanding
              </span>
              <div className="text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1">
                {formatCurrency(totalCartOutstanding)}
              </div>
              <span className="text-[10px] text-slate-400">Across {clinicSummaries.length} clinic group{clinicSummaries.length === 1 ? '' : 's'}</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Users className="w-3 h-3" /> Total Clients
              </span>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {totalFilteredClients}
              </div>
              <span className="text-[10px] text-slate-400">Filtered accounts</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <FileSpreadsheet className="w-3 h-3" /> Cart Due Records
              </span>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {filteredRecords.length}
              </div>
              <span className="text-[10px] text-slate-400">
                {filteredRecords.filter(r => r.remaining_amount > 0).length} open balance
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <TrendingUp className="w-3 h-3 text-emerald-500" /> Collections Linked
              </span>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCurrency(totalCollectionReceived)}
              </div>
              <span className="text-[10px] text-slate-400">Excludes Advance Credit alloc.</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Avg Outstanding / Client
              </span>
              <div className="text-lg font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
                {formatCurrency(avgOutstandingOverall)}
              </div>
              <span className="text-[10px] text-slate-400">Portfolio mean</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Award className="w-3 h-3 text-amber-500" /> Highest Clinic
              </span>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1 truncate" title={highestClinic?.clinic_name}>
                {highestClinic ? highestClinic.clinic_name : '—'}
              </div>
              <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 font-semibold">
                {highestClinic ? formatCurrency(highestClinic.total_outstanding) : '₹0'}
              </span>
            </div>
          </div>

          {/* Charts Row 1: Top 10 Clinic Comparison & Monthly Clinic Performance */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Top 10 Clinics: Category Outstanding vs Collections
                </h3>
                <p className="text-[11px] text-slate-400">
                  Stacked NGO, Normal, and Unclassified outstanding alongside linked cash collections
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={top10ClinicsChart} margin={{ top: 10, right: 10, left: -15, bottom: 30 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="name" angle={-20} textAnchor="end" tick={{ fontSize: 10, fill: '#94a3b8' }} interval={0} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={v => `₹${formatCompactNumber(v)}`} />
                    <Tooltip
                      formatter={(val: unknown) => [formatCurrency(Number(val) || 0), '']}
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="ngo" name="NGO Due" stackId="due" fill="#F59E0B" />
                    <Bar dataKey="normal" name="Normal Due" stackId="due" fill="#3B82F6" />
                    <Bar dataKey="unclassified" name="Unclassified Due" stackId="due" fill="#64748B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="collections" name="Collections" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Monthly Clinic Performance
                </h3>
                <p className="text-[11px] text-slate-400">
                  Monthly Cart Due remaining volume segmented by top clinics
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyClinicPerformance} margin={{ top: 10, right: 10, left: -15, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={v => `₹${formatCompactNumber(v)}`} />
                    <Tooltip
                      formatter={(val: unknown) => [formatCurrency(Number(val) || 0), '']}
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    {topClinicNames.map((cn, idx) => (
                      <Bar
                        key={cn}
                        dataKey={cn}
                        stackId="monthly"
                        fill={CLINIC_COLORS[idx % CLINIC_COLORS.length]}
                      />
                    ))}
                    <Bar dataKey="Other Clinics" stackId="monthly" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Daily Trend Line Chart */}
          <div className="p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Daily Outstanding Due vs Collections Trend
              </h3>
              <p className="text-[11px] text-slate-400">
                Chronological daily view for active clinic filters
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyTrendData} margin={{ top: 10, right: 10, left: -15, bottom: 15 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={v => `₹${formatCompactNumber(v)}`} />
                  <Tooltip
                    formatter={(val: unknown) => [formatCurrency(Number(val) || 0), '']}
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="due" name="Remaining Cart Due" stroke="#2563EB" strokeWidth={2.5} dot={{ r: 2.5 }} />
                  <Line type="monotone" dataKey="collections" name="Cash Collections" stroke="#10B981" strokeWidth={2} dot={{ r: 2.5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Clinic-wise Ranking Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Clinic-wise Cart Due Ranking ({clinicSummaries.length})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Click any clinic row or Inspect to drill down into matching Cart Due records
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                    <th className="py-2.5 px-3">Rank</th>
                    <th className="py-2.5 px-3">Clinic Name</th>
                    <th className="py-2.5 px-3 text-right">Clients</th>
                    <th className="py-2.5 px-3 text-right">Records</th>
                    <th className="py-2.5 px-3 text-right">NGO Due</th>
                    <th className="py-2.5 px-3 text-right">Normal Due</th>
                    <th className="py-2.5 px-3 text-right">Unclassified</th>
                    <th className="py-2.5 px-3 text-right">Collections</th>
                    <th className="py-2.5 px-3 text-right">Remaining Due</th>
                    <th className="py-2.5 px-3 text-right">Avg / Client</th>
                    <th className="py-2.5 px-3 text-right">Share %</th>
                    <th className="py-2.5 px-3 text-right">Drill-down</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {clinicSummaries.map((c, idx) => (
                    <tr
                      key={c.clinic_name}
                      onClick={() => setDrilldownClinic(c.clinic_name)}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-3 font-mono text-slate-400">#{idx + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-1.5">
                          <span>{c.clinic_name}</span>
                          {c.is_unassigned && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700">
                              Unassigned
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-normal text-slate-400">
                          {c.unique_providers} provider{c.unique_providers === 1 ? '' : 's'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {c.total_clients}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {c.total_records}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        {formatCurrency(c.ngo_outstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                        {formatCurrency(c.normal_outstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {formatCurrency(c.unclassified_outstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(c.total_collections_received)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {formatCurrency(c.total_outstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatCurrency(c.avg_outstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {c.percentage_contribution.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => setDrilldownClinic(c.clinic_name)}
                          className="px-2.5 py-1 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[10px] font-semibold inline-flex items-center gap-1 hover:bg-sky-100"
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

      {/* Clinic Records Drill-Down Modal */}
      {drilldownClinic && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[85vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-sky-600" />
                  <span>{drilldownClinic} — Cart Due Records ({drilldownRecords.length})</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Total Remaining: {formatCurrency(drilldownRecords.reduce((s, r) => s + r.remaining_amount, 0))}
                </p>
              </div>
              <button
                onClick={() => setDrilldownClinic(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 z-10">
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Client ID</th>
                    <th className="py-2.5 px-3">Client Name</th>
                    <th className="py-2.5 px-3">Provider</th>
                    <th className="py-2.5 px-3">Source</th>
                    <th className="py-2.5 px-3 text-right">Original</th>
                    <th className="py-2.5 px-3 text-right">Paid</th>
                    <th className="py-2.5 px-3 text-right">Remaining</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {drilldownRecords.map(r => (
                    <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{formatDate(r.record_date)}</td>
                      <td className="py-2 px-3 font-mono font-medium text-slate-700 dark:text-slate-300">
                        {r.client_id || <span className="italic text-slate-400">Missing</span>}
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">
                        {r.client_name}
                        <span className="ml-1.5 text-[9px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                          {r.client_type}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{r.provider_name}</td>
                      <td className="py-2 px-3 text-[10px] font-mono text-slate-400">{r.clinic_source || 'UNASSIGNED'}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatCurrency(r.original_amount)}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-600">{formatCurrency(r.paid_amount)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-blue-600">{formatCurrency(r.remaining_amount)}</td>
                      <td className="py-2 px-3 text-center">{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Verified Clinic Mapping Manager Modal */}
      {mappingModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[88vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-sky-600" />
                  <span>Verified Cart Due Clinic Mapping Table</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Explicitly map Client IDs, Providers, or individual Cart Records to verified Clinic names without modifying Excel history.
                </p>
              </div>
              <button
                onClick={() => setMappingModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Create New Verified Mapping Form */}
              <form onSubmit={handleSaveMapping} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-sky-600" />
                  <span>Add Verified Clinic Mapping</span>
                </div>

                {mapError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                    {mapError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Mapping Scope *
                    </label>
                    <select
                      value={mapScope}
                      onChange={e => setMapScope(e.target.value as CartDueClinicMappingScope)}
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="CLIENT_ID">Client ID</option>
                      <option value="PROVIDER">Provider Name</option>
                      <option value="RECORD">Specific Record</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {mapScope === 'CLIENT_ID' ? 'Target Client ID *' : mapScope === 'PROVIDER' ? 'Target Provider *' : 'Target Record *'}
                    </label>
                    {mapScope === 'CLIENT_ID' ? (
                      <select
                        value={mapClientId}
                        onChange={e => setMapClientId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono"
                      >
                        <option value="">-- Select Client ID --</option>
                        {availableClients.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.id} — {c.name}
                          </option>
                        ))}
                      </select>
                    ) : mapScope === 'PROVIDER' ? (
                      <select
                        value={mapProviderName}
                        onChange={e => setMapProviderName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="">-- Select Provider --</option>
                        {availableProviders.map(p => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        value={mapRecordId}
                        onChange={e => setMapRecordId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="">-- Select Cart Record --</option>
                        {records.slice(0, 200).map(r => (
                          <option key={r.id} value={r.id}>
                            {r.client_name} ({r.client_id || 'No ID'}) · {r.provider_name} · {formatDate(r.record_date)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Verified Clinic Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. MaxPetZ Greater Kailash"
                      value={mapClinicName}
                      onChange={e => setMapClinicName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                  <input
                    type="text"
                    placeholder="Optional verification notes..."
                    value={mapNotes}
                    onChange={e => setMapNotes(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                  <button
                    type="submit"
                    disabled={mapSaving || !clinicMappingsReady}
                    className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{mapSaving ? 'Saving...' : 'Save Verified Mapping'}</span>
                  </button>
                </div>
              </form>

              {/* Existing Clinic Mappings Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-800 dark:text-slate-200">
                  Saved Verified Mappings ({clinicMappings.length})
                </div>
                {clinicMappings.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 italic">
                    No manual verified clinic mappings created yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[11px]">
                          <th className="py-2 px-3">Scope</th>
                          <th className="py-2 px-3">Target</th>
                          <th className="py-2 px-3">Verified Clinic</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {clinicMappings.map(m => (
                          <tr key={m.id}>
                            <td className="py-2 px-3 font-mono text-[10px] font-semibold">{m.mapping_scope}</td>
                            <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                              {m.mapping_scope === 'CLIENT_ID'
                                ? m.client_id
                                : m.mapping_scope === 'PROVIDER'
                                ? m.provider_name
                                : m.record_id}
                            </td>
                            <td className="py-2 px-3 font-semibold text-sky-700 dark:text-sky-300">
                              {m.clinic_name}
                              {m.notes && <span className="block text-[10px] text-slate-400 font-normal">{m.notes}</span>}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                  m.is_active
                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                }`}
                              >
                                {m.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right space-x-1">
                              <button
                                onClick={() => toggleClinicMappingStatus(m.id)}
                                className="p-1 rounded text-slate-400 hover:text-amber-600"
                                title={m.is_active ? 'Deactivate Mapping' : 'Activate Mapping'}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => deleteClinicMapping(m.id)}
                                className="p-1 rounded text-slate-400 hover:text-rose-600"
                                title="Delete Mapping"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
