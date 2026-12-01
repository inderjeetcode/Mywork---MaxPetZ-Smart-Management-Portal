import React, { useMemo, useState } from 'react';
import {
  Lightbulb,
  AlertTriangle,
  TrendingUp,
  PhoneCall,
  Wallet,
  Calendar,
  ArrowUpRight,
  Eye,
  X,
} from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import { CartDueRecord } from '../../types';
import { CartDueTab } from '../layout/Sidebar';
import { formatCurrency, formatDate } from '../../utils/formatters';

interface CartDueSmartInsightsViewProps {
  onNavigateTab?: (tab: CartDueTab) => void;
}

interface InsightItem {
  id: string;
  section: 'outstanding' | 'collection' | 'followup' | 'advance' | 'trend';
  title: string;
  severity: 'info' | 'warning' | 'positive';
  actualData: string;
  calculatedMetric: string;
  suggestedAction: string;
  scopeSummary: string;
  drilldownRecords: CartDueRecord[];
  targetTab: CartDueTab;
  targetTabLabel: string;
}

export const CartDueSmartInsightsView: React.FC<CartDueSmartInsightsViewProps> = ({
  onNavigateTab,
}) => {
  const {
    records,
    filteredRecords,
    filteredPayments,
    filteredFollowups,
    advanceCredits,
    clinicSummaries,
    providerSummaries,
    clientSummaries,
    dailyTrends,
    monthlyTrends,
    filters,
    totalCartOutstanding,
    totalUnclassifiedOutstanding,
    totalCollectionReceived,
    overdueFollowupsCount,
    todayFollowupsCount,
  } = useCartDue();

  const [inspectInsight, setInspectInsight] = useState<InsightItem | null>(null);

  const dateRangeLabel = useMemo(() => {
    if (filters.datePreset === 'custom') {
      return `${filters.startDate || 'Start'} to ${filters.endDate || 'Today'}`;
    }
    const labels: Record<string, string> = {
      all: 'All Recorded Dates',
      today: 'Today',
      yesterday: 'Yesterday',
      last_7_days: 'Last 7 Days',
      last_30_days: 'Last 30 Days',
      this_month: 'This Month',
      last_month: 'Last Month',
    };
    return labels[filters.datePreset] || 'All Dates';
  }, [filters]);

  const insights = useMemo<InsightItem[]>(() => {
    if (filteredRecords.length === 0) return [];

    const items: InsightItem[] = [];
    const totalOrig = filteredRecords.reduce((s, r) => s + r.original_amount, 0);
    const openRecords = filteredRecords.filter(r => r.remaining_amount > 0);
    const scopeText = `${dateRangeLabel} · ${filteredRecords.length} record(s) evaluated`;

    // 1. Outstanding Insights
    const topClient = clientSummaries.find(c => c.remaining_due > 0);
    if (topClient && totalCartOutstanding > 0) {
      const topShare = Math.round((topClient.remaining_due / totalCartOutstanding) * 100);
      const clientRecs = filteredRecords.filter(r => {
        const cleanId = (r.client_id || '').trim();
        const key = cleanId ? cleanId.toUpperCase() : `UNCLASSIFIED_REC:${r.id}`;
        return key === topClient.client_key && r.remaining_amount > 0;
      });
      items.push({
        id: 'top-client-concentration',
        section: 'outstanding',
        title: `Highest Open Client Balance: ${topClient.client_name}`,
        severity: topShare >= 25 ? 'warning' : 'info',
        actualData: `Remaining due of ${formatCurrency(topClient.remaining_due)} across ${topClient.open_records_count} open record(s) (Client ID: ${topClient.client_id || 'Missing ID'}).`,
        calculatedMetric: `${topShare}% of total filtered Cart Outstanding (${formatCurrency(totalCartOutstanding)}).`,
        suggestedAction: 'Prioritize account reconciliation and verify scheduled settlement with the client.',
        scopeSummary: scopeText,
        drilldownRecords: clientRecs,
        targetTab: 'cart_clients',
        targetTabLabel: 'Open Client Management',
      });
    }

    const unassignedClinic = clinicSummaries.find(c => c.is_unassigned && c.total_outstanding > 0);
    if (unassignedClinic && totalCartOutstanding > 0) {
      const share = Math.round((unassignedClinic.total_outstanding / totalCartOutstanding) * 100);
      const unassignedRecs = filteredRecords.filter(
        r => (r.resolved_clinic_name || 'Unassigned Clinic') === 'Unassigned Clinic'
      );
      items.push({
        id: 'unassigned-clinic-exposure',
        section: 'outstanding',
        title: 'Records Pending Verified Clinic Attribution',
        severity: share >= 20 ? 'warning' : 'info',
        actualData: `${unassignedRecs.length} record(s) holding ${formatCurrency(unassignedClinic.total_outstanding)} remaining due currently map to Unassigned Clinic.`,
        calculatedMetric: `${share}% of active Cart Outstanding lacks a Clinic column value or verified mapping.`,
        suggestedAction: 'Assign verified clinics using the Clinic Mapping table in Clinic Analytics.',
        scopeSummary: scopeText,
        drilldownRecords: unassignedRecs,
        targetTab: 'cart_clinics',
        targetTabLabel: 'Open Clinic Analytics',
      });
    }

    if (totalUnclassifiedOutstanding > 0 && totalCartOutstanding > 0) {
      const unclassRecs = filteredRecords.filter(r => r.client_type === 'UNCLASSIFIED');
      const unclassShare = Math.round((totalUnclassifiedOutstanding / totalCartOutstanding) * 100);
      items.push({
        id: 'missing-client-id-share',
        section: 'outstanding',
        title: 'Missing Client ID (Unclassified) Receivables',
        severity: 'warning',
        actualData: `${unclassRecs.length} record(s) totaling ${formatCurrency(totalUnclassifiedOutstanding)} have blank Client IDs.`,
        calculatedMetric: `${unclassShare}% of total remaining due cannot be merged or classified as NGO/Normal until Client ID is populated.`,
        suggestedAction: 'Review Unclassified records and edit Client IDs once verified from the hospital billing system.',
        scopeSummary: scopeText,
        drilldownRecords: unclassRecs,
        targetTab: 'cart_records',
        targetTabLabel: 'Inspect Cart Due Records',
      });
    }

    // 2. Collection Insights
    const cashPayments = filteredPayments.filter(p => p.payment_method !== 'Advance Credit');
    const advanceAllocatedSum = filteredPayments
      .filter(p => p.payment_method === 'Advance Credit')
      .reduce((s, p) => s + p.amount, 0);
    const totalSettledOnFiltered = filteredRecords.reduce((s, r) => s + r.paid_amount, 0);
    const recoveryRate = totalOrig > 0 ? Math.round((totalSettledOnFiltered / totalOrig) * 100) : 0;

    items.push({
      id: 'collection-recovery-summary',
      section: 'collection',
      title: 'Portfolio Collection & Settlement Ratio',
      severity: recoveryRate >= 50 ? 'positive' : 'info',
      actualData: `${formatCurrency(totalCollectionReceived)} received via ${cashPayments.length} cash/digital payment(s) and ${formatCurrency(advanceAllocatedSum)} settled via Advance Credit.`,
      calculatedMetric: `${recoveryRate}% cumulative settlement against ${formatCurrency(totalOrig)} original Cart Due.`,
      suggestedAction: 'Focus collection follow-ups on the lowest-recovery Providers shown in Staff Performance.',
      scopeSummary: `${dateRangeLabel} · ${filteredPayments.length} payment txn(s)`,
      drilldownRecords: filteredRecords.filter(r => r.paid_amount > 0),
      targetTab: 'cart_collections',
      targetTabLabel: 'Open Cart Due Collections',
    });

    const unpaidZeroRecs = filteredRecords.filter(r => r.status === 'Unpaid' && r.paid_amount === 0);
    if (unpaidZeroRecs.length > 0) {
      const zeroDueSum = unpaidZeroRecs.reduce((s, r) => s + r.remaining_amount, 0);
      const pctOfOpen = openRecords.length > 0 ? Math.round((unpaidZeroRecs.length / openRecords.length) * 100) : 0;
      items.push({
        id: 'zero-payment-records',
        section: 'collection',
        title: 'Open Records With Zero Payments Recorded',
        severity: pctOfOpen >= 60 ? 'warning' : 'info',
        actualData: `${unpaidZeroRecs.length} Unpaid record(s) representing ${formatCurrency(zeroDueSum)} have ₹0 collected so far.`,
        calculatedMetric: `${pctOfOpen}% of open records have not yet received a partial or full payment.`,
        suggestedAction: 'Initiate initial reminder calls or verify pending Advance Credits eligible for allocation.',
        scopeSummary: scopeText,
        drilldownRecords: unpaidZeroRecs,
        targetTab: 'cart_staff',
        targetTabLabel: 'Check Staff Performance',
      });
    }

    // 3. Follow-up Insights
    const followupClientKeys = new Set(
      filteredFollowups.map(f => {
        const cid = (f.client_id || '').trim();
        return cid ? cid.toUpperCase() : f.client_name.trim().toLowerCase();
      })
    );
    const openWithoutFollowup = openRecords.filter(r => {
      const cid = (r.client_id || '').trim();
      const key = cid ? cid.toUpperCase() : r.client_name.trim().toLowerCase();
      return !followupClientKeys.has(key);
    });

    if (openWithoutFollowup.length > 0) {
      const uncoveredSum = openWithoutFollowup.reduce((s, r) => s + r.remaining_amount, 0);
      items.push({
        id: 'open-without-followup',
        section: 'followup',
        title: 'Open Cart Dues Without Logged Follow-up',
        severity: 'warning',
        actualData: `${openWithoutFollowup.length} open record(s) totaling ${formatCurrency(uncoveredSum)} have no matching follow-up entry in the current view.`,
        calculatedMetric: `${Math.round((openWithoutFollowup.length / Math.max(1, openRecords.length)) * 100)}% of open records lack a logged call or reminder.`,
        suggestedAction: 'Schedule initial follow-up calls starting with the highest remaining balance clients.',
        scopeSummary: `${dateRangeLabel} · ${filteredFollowups.length} follow-up(s) checked`,
        drilldownRecords: openWithoutFollowup,
        targetTab: 'cart_followups',
        targetTabLabel: 'Open Follow-ups CRM',
      });
    }

    if (overdueFollowupsCount > 0 || todayFollowupsCount > 0) {
      items.push({
        id: 'urgent-followup-workload',
        section: 'followup',
        title: 'Immediate Follow-up Call Queue',
        severity: overdueFollowupsCount > 0 ? 'warning' : 'info',
        actualData: `${overdueFollowupsCount} overdue follow-up(s) and ${todayFollowupsCount} scheduled for today.`,
        calculatedMetric: `${overdueFollowupsCount + todayFollowupsCount} total pending follow-up action(s) requiring closure.`,
        suggestedAction: 'Clear overdue call tasks first in Cart Due Follow-ups to prevent further aging.',
        scopeSummary: `${dateRangeLabel} · ${filteredFollowups.length} follow-up(s)`,
        drilldownRecords: openRecords.slice(0, 25),
        targetTab: 'cart_followups',
        targetTabLabel: 'Open Follow-ups Queue',
      });
    }

    // 4. Advance Credit Insights
    const positiveCredits = advanceCredits.filter(a => a.available_credit > 0);
    if (positiveCredits.length > 0) {
      const totalAvail = positiveCredits.reduce((s, a) => s + a.available_credit, 0);
      const creditMap = new Map(positiveCredits.map(a => [a.client_id.trim().toUpperCase(), a]));
      const matchingOpenRecs = openRecords.filter(
        r => r.client_id.trim() && creditMap.has(r.client_id.trim().toUpperCase())
      );
      const offsettableSum = matchingOpenRecs.reduce((s, r) => s + r.remaining_amount, 0);

      items.push({
        id: 'advance-credit-allocation-opportunity',
        section: 'advance',
        title: matchingOpenRecs.length > 0
          ? 'Unallocated Advance Credits Matching Open Cart Dues'
          : 'Available Client Advance Credit Balances',
        severity: matchingOpenRecs.length > 0 ? 'positive' : 'info',
        actualData: `${positiveCredits.length} client account(s) hold ${formatCurrency(totalAvail)} in available advance credit; ${matchingOpenRecs.length} open Cart Due record(s) (${formatCurrency(offsettableSum)}) belong to these clients.`,
        calculatedMetric: matchingOpenRecs.length > 0
          ? `${formatCurrency(Math.min(totalAvail, offsettableSum))} immediately eligible for manual advance credit offset.`
          : '100% of current advance credit is held for future billing with no matching open dues in this filter.',
        suggestedAction: matchingOpenRecs.length > 0
          ? 'Review and manually allocate available advance credits onto matching open Cart Due records.'
          : 'Keep advance credits held safely until corresponding Cart Due invoices arrive.',
        scopeSummary: `${positiveCredits.length} advance account(s) checked against ${openRecords.length} open record(s)`,
        drilldownRecords: matchingOpenRecs,
        targetTab: 'cart_advance_credits',
        targetTabLabel: 'Open Advance Credits',
      });
    }

    // 5. Trend Insights
    if (monthlyTrends.length >= 2) {
      const latest = monthlyTrends[monthlyTrends.length - 1];
      const prev = monthlyTrends[monthlyTrends.length - 2];
      const diff = latest.amount - prev.amount;
      const pctChange = prev.amount > 0 ? Math.round((diff / prev.amount) * 100) : 0;
      const latestMonthRecs = filteredRecords.filter(r => (r.record_date || '').startsWith(latest.month));

      items.push({
        id: 'monthly-trend-comparison',
        section: 'trend',
        title: `Month-over-Month Cart Due Volume (${prev.month} vs ${latest.month})`,
        severity: diff > 0 ? 'warning' : 'positive',
        actualData: `${latest.month} recorded ${formatCurrency(latest.amount)} (${latest.count} records) vs ${prev.month} at ${formatCurrency(prev.amount)} (${prev.count} records).`,
        calculatedMetric: `${diff >= 0 ? '+' : ''}${formatCurrency(diff)} (${pctChange >= 0 ? '+' : ''}${pctChange}%) change in generated Cart Due amount.`,
        suggestedAction: diff > 0
          ? 'Inspect the latest month records and top contributing Providers to verify higher cart due volume.'
          : 'Maintain current collection cadence as newly added Cart Due volume decreased month-over-month.',
        scopeSummary: `${monthlyTrends.length} active month(s) in current filter`,
        drilldownRecords: latestMonthRecs,
        targetTab: 'cart_records',
        targetTabLabel: 'View Latest Month Records',
      });
    } else if (dailyTrends.length >= 1) {
      const peakDay = [...dailyTrends].sort((a, b) => b.amount - a.amount)[0];
      const peakDayRecs = filteredRecords.filter(r => r.record_date === peakDay.date);
      items.push({
        id: 'peak-day-trend',
        section: 'trend',
        title: `Peak Cart Due Date: ${formatDate(peakDay.date)}`,
        severity: 'info',
        actualData: `${peakDay.count} record(s) totaling ${formatCurrency(peakDay.amount)} logged on ${formatDate(peakDay.date)}.`,
        calculatedMetric: `${Math.round((peakDay.amount / Math.max(1, totalOrig)) * 100)}% of filtered original Cart Due volume occurred on a single day.`,
        suggestedAction: 'Audit records from the peak date and confirm follow-up assignments.',
        scopeSummary: `${dailyTrends.length} active date(s) evaluated`,
        drilldownRecords: peakDayRecs,
        targetTab: 'cart_records',
        targetTabLabel: 'Inspect Peak Date Records',
      });
    }

    // Provider benchmark highlight
    if (providerSummaries.length > 0) {
      const highestProv = providerSummaries[0];
      const provRecs = filteredRecords.filter(r => (r.provider_name || 'General Provider') === highestProv.provider_name);
      items.push({
        id: 'top-provider-exposure',
        section: 'outstanding',
        title: `Highest Provider Exposure: ${highestProv.provider_name}`,
        severity: 'info',
        actualData: `${formatCurrency(highestProv.total_outstanding)} remaining across ${highestProv.unique_clients} client(s) (${highestProv.total_records} records).`,
        calculatedMetric: `Recovery rate ${highestProv.collection_rate}%; average ${formatCurrency(highestProv.avg_outstanding_per_client)} outstanding per client.`,
        suggestedAction: 'Review pending follow-ups and cash collections under this Provider in Staff Performance.',
        scopeSummary: scopeText,
        drilldownRecords: provRecs,
        targetTab: 'cart_staff',
        targetTabLabel: 'Open Staff Performance',
      });
    }

    return items;
  }, [
    filteredRecords,
    filteredPayments,
    filteredFollowups,
    advanceCredits,
    clinicSummaries,
    providerSummaries,
    clientSummaries,
    dailyTrends,
    monthlyTrends,
    dateRangeLabel,
    totalCartOutstanding,
    totalUnclassifiedOutstanding,
    totalCollectionReceived,
    overdueFollowupsCount,
    todayFollowupsCount,
  ]);

  const sections: {
    key: InsightItem['section'];
    label: string;
    icon: React.ReactNode;
  }[] = [
    { key: 'outstanding', label: 'Outstanding Insights', icon: <AlertTriangle className="w-4 h-4 text-amber-500" /> },
    { key: 'collection', label: 'Collection Insights', icon: <TrendingUp className="w-4 h-4 text-emerald-500" /> },
    { key: 'followup', label: 'Follow-up Insights', icon: <PhoneCall className="w-4 h-4 text-blue-500" /> },
    { key: 'advance', label: 'Advance Credit Insights', icon: <Wallet className="w-4 h-4 text-purple-500" /> },
    { key: 'trend', label: 'Trend Insights', icon: <Calendar className="w-4 h-4 text-indigo-500" /> },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Lightbulb className="w-5 h-5 text-amber-500" />
            <span>Cart Due Smart Operational Insights</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Data-backed metrics calculated strictly from actual Cart Due records, cash collections, advance credits, and follow-up logs
          </p>
        </div>

        <div className="text-[11px] font-mono px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 self-start sm:self-auto">
          Scope: {dateRangeLabel} ({filteredRecords.length} records)
        </div>
      </div>

      {records.length === 0 || filteredRecords.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 text-xs space-y-2">
          <Lightbulb className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="font-semibold text-slate-700 dark:text-slate-300">
            {records.length === 0
              ? 'No Cart Due Records Imported Yet'
              : 'No Matching Records for Current Filters'}
          </div>
          <p className="max-w-md mx-auto">
            {records.length === 0
              ? 'Import your Cart Due Excel file or add Cart Due records to generate verifiable financial and operational insights.'
              : 'Adjust or reset the top filter bar to inspect Cart Due insights.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {sections.map(sec => {
            const secItems = insights.filter(i => i.section === sec.key);
            if (secItems.length === 0) return null;

            return (
              <div key={sec.key} className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2 px-1">
                  {sec.icon}
                  <span>{sec.label} ({secItems.length})</span>
                </h3>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {secItems.map(item => (
                    <div
                      key={item.id}
                      className={`p-4 rounded-xl bg-white dark:bg-slate-900 border shadow-xs flex flex-col justify-between space-y-3 ${
                        item.severity === 'warning'
                          ? 'border-amber-200 dark:border-amber-900/70'
                          : item.severity === 'positive'
                          ? 'border-emerald-200 dark:border-emerald-900/70'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                            {item.title}
                          </h4>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                              item.severity === 'warning'
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                : item.severity === 'positive'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            {item.severity === 'warning' ? 'Attention' : item.severity === 'positive' ? 'Healthy' : 'Metric'}
                          </span>
                        </div>

                        <div className="space-y-1.5 text-[11px] bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                          <div>
                            <span className="font-bold text-slate-700 dark:text-slate-200">Actual Financial Data: </span>
                            <span className="text-slate-600 dark:text-slate-300">{item.actualData}</span>
                          </div>
                          <div>
                            <span className="font-bold text-slate-700 dark:text-slate-200">Calculated Metric: </span>
                            <span className="font-mono text-slate-800 dark:text-slate-100">{item.calculatedMetric}</span>
                          </div>
                          <div>
                            <span className="font-bold text-slate-700 dark:text-slate-200">Suggested Action: </span>
                            <span className="text-slate-600 dark:text-slate-300">{item.suggestedAction}</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-slate-400">{item.scopeSummary}</span>
                        <div className="flex items-center gap-2">
                          {item.drilldownRecords.length > 0 && (
                            <button
                              onClick={() => setInspectInsight(item)}
                              className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Source Records ({item.drilldownRecords.length})</span>
                            </button>
                          )}
                          {onNavigateTab && (
                            <button
                              onClick={() => onNavigateTab(item.targetTab)}
                              className="px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 text-blue-700 dark:text-blue-300 font-semibold inline-flex items-center gap-1"
                            >
                              <span>{item.targetTabLabel}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Drill-down Source Records Modal */}
      {inspectInsight && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[85vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {inspectInsight.title}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {inspectInsight.scopeSummary} · Showing {inspectInsight.drilldownRecords.length} contributing record(s)
                </p>
              </div>
              <button
                onClick={() => setInspectInsight(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[11px]">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Client ID</th>
                    <th className="py-2 px-3">Client Name</th>
                    <th className="py-2 px-3">Provider</th>
                    <th className="py-2 px-3">Clinic</th>
                    <th className="py-2 px-3 text-right">Original</th>
                    <th className="py-2 px-3 text-right">Paid</th>
                    <th className="py-2 px-3 text-right">Remaining</th>
                    <th className="py-2 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {inspectInsight.drilldownRecords.map(r => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{formatDate(r.record_date)}</td>
                      <td className="py-2 px-3 font-mono">{r.client_id || 'Missing'}</td>
                      <td className="py-2 px-3 font-semibold">{r.client_name}</td>
                      <td className="py-2 px-3 text-slate-500">{r.provider_name}</td>
                      <td className="py-2 px-3 text-slate-500">{r.resolved_clinic_name || 'Unassigned Clinic'}</td>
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
    </div>
  );
};
