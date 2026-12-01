import React, { useState, useMemo } from 'react';
import {
  PhoneCall,
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Receipt,
  CreditCard,
  Plus,
  Upload,
  Search,
  Filter,
  User,
  Building2,
  MessageSquare,
  ChevronRight,
  Download,
  Phone,
  FileSpreadsheet,
} from 'lucide-react';
import { useFollowUp } from '../../context/FollowUpContext';
import { useDues } from '../../context/DuesContext';
import { AddFollowUpModal } from './AddFollowUpModal';
import { RecordPaymentModal } from './RecordPaymentModal';
import { ClientFollowUpDetailModal } from './ClientFollowUpDetailModal';
import { CartDueImportModal } from './CartDueImportModal';
import { ClientCategory, PatientStatus, FollowUpPriority } from '../../types';

export const CallDueDashboardView: React.FC = () => {
  const {
    followups,
    totalFollowUpClients,
    todayFollowUpsCount,
    upcomingFollowUpsCount,
    overdueFollowUpsCount,
    completedFollowUpsCount,
    totalOutstandingUnderFollowUp,
    totalCollectionReceived,
    updatePatientStatus,
  } = useFollowUp();

  const { availableClinics } = useDues();

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [detailModalFollowUpId, setDetailModalFollowUpId] = useState<string | null>(null);

  // Selected client for payment modal
  const [preselectedClientId, setPreselectedClientId] = useState<string | undefined>();
  const [preselectedInvoiceNo, setPreselectedInvoiceNo] = useState<string | undefined>();

  // Tabs
  const [activeTab, setActiveTab] = useState<
    'all' | 'today' | 'upcoming' | 'overdue' | 'completed' | 'payments'
  >('all');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [clinicFilter, setClinicFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ClientCategory>('all');
  const [patientStatusFilter, setPatientStatusFilter] = useState<'all' | PatientStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | FollowUpPriority>('all');

  const todayStr = new Date().toISOString().split('T')[0];

  // Filtered follow-ups
  const filteredList = useMemo(() => {
    return followups.filter(fu => {
      // Tab filter
      if (activeTab === 'today') {
        if (fu.followup_date !== todayStr || fu.status === 'completed') return false;
      } else if (activeTab === 'upcoming') {
        if (fu.followup_date <= todayStr || fu.status === 'completed') return false;
      } else if (activeTab === 'overdue') {
        if (fu.followup_date >= todayStr || fu.status === 'completed' || fu.status === 'cancelled') return false;
      } else if (activeTab === 'completed') {
        if (fu.status !== 'completed') return false;
      } else if (activeTab === 'payments') {
        if (fu.status !== 'completed' && fu.status !== 'payment_promised') return false;
      }

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          fu.client_name.toLowerCase().includes(q) ||
          fu.client_id.toLowerCase().includes(q) ||
          (fu.clinic_name && fu.clinic_name.toLowerCase().includes(q)) ||
          (fu.provider_name && fu.provider_name.toLowerCase().includes(q)) ||
          (fu.mobile && fu.mobile.includes(q)) ||
          (fu.related_invoice_no && fu.related_invoice_no.toLowerCase().includes(q));
        if (!matches) return false;
      }

      // Clinic
      if (clinicFilter !== 'all' && fu.clinic_name !== clinicFilter) {
        return false;
      }

      // Category
      if (categoryFilter !== 'all' && fu.client_category !== categoryFilter) {
        return false;
      }

      // Patient status
      if (patientStatusFilter !== 'all' && fu.patient_status !== patientStatusFilter) {
        return false;
      }

      // Priority
      if (priorityFilter !== 'all' && fu.priority !== priorityFilter) {
        return false;
      }

      return true;
    });
  }, [
    followups,
    activeTab,
    searchQuery,
    clinicFilter,
    categoryFilter,
    patientStatusFilter,
    priorityFilter,
    todayStr,
  ]);

  const handleOpenPayment = (clientId: string, invoiceNo?: string) => {
    setPreselectedClientId(clientId);
    setPreselectedInvoiceNo(invoiceNo);
    setPaymentModalOpen(true);
  };

  const handleExportCSV = () => {
    const headers = [
      'Client ID',
      'Client Name',
      'Category',
      'Patient Status',
      'Clinic',
      'Provider',
      'Outstanding Balance',
      'Follow-up Date',
      'Time',
      'Priority',
      'Reason',
      'Status',
      'Mobile',
      'Extension',
    ];

    const rows = filteredList.map(f => [
      `"${f.client_id}"`,
      `"${f.client_name.replace(/"/g, '""')}"`,
      f.client_category,
      f.patient_status,
      `"${f.clinic_name.replace(/"/g, '""')}"`,
      `"${(f.provider_name || '').replace(/"/g, '""')}"`,
      f.outstanding_amount,
      f.followup_date,
      f.followup_time || '',
      f.priority,
      `"${f.reason}"`,
      f.status,
      `"${f.mobile || ''}"`,
      `"${f.extension || ''}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `MaxPetZ_CallDue_Export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Module Title Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <PhoneCall className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Call Due & Client Follow-Up Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time client payment recovery, call schedules, dual classification & payment receipts
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setImportModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 shadow-2xs transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
            <span>Import Cart Due</span>
          </button>

          <button
            onClick={() => {
              setPreselectedClientId(undefined);
              setPreselectedInvoiceNo(undefined);
              setPaymentModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 text-white shadow-2xs transition-colors"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>+ Record Payment</span>
          </button>

          <button
            onClick={() => {
              setPreselectedClientId(undefined);
              setAddModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 text-white shadow-2xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Add Follow-Up</span>
          </button>
        </div>
      </div>

      {/* 7 KPI Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        {/* Card 1: Total Follow-up Clients */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-semibold">Total Clients</span>
            <User className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100">
            {totalFollowUpClients}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Active accounts</div>
        </div>

        {/* Card 2: Today's Follow-ups */}
        <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 shadow-2xs">
          <div className="flex items-center justify-between text-blue-600 dark:text-blue-400 mb-1">
            <span className="text-[11px] font-semibold">Today's Due</span>
            <Calendar className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl font-bold font-mono text-blue-700 dark:text-blue-300">
            {todayFollowUpsCount}
          </div>
          <div className="text-[10px] text-blue-500 dark:text-blue-400 mt-0.5">Calls scheduled today</div>
        </div>

        {/* Card 3: Upcoming Follow-ups */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-semibold">Upcoming</span>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-xl font-bold font-mono text-slate-800 dark:text-slate-200">
            {upcomingFollowUpsCount}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Future dates</div>
        </div>

        {/* Card 4: Overdue Follow-ups */}
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 shadow-2xs">
          <div className="flex items-center justify-between text-red-600 dark:text-red-400 mb-1">
            <span className="text-[11px] font-semibold">Overdue Calls</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-xl font-bold font-mono text-red-700 dark:text-red-300">
            {overdueFollowUpsCount}
          </div>
          <div className="text-[10px] text-red-500 dark:text-red-400 mt-0.5">Needs urgent contact</div>
        </div>

        {/* Card 5: Follow-ups Completed */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-semibold">Completed</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
            {completedFollowUpsCount}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Resolved follow-ups</div>
        </div>

        {/* Card 6: Total Outstanding Under Follow-up */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-semibold">Dues In Follow-up</span>
            <Receipt className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 truncate">
            ₹{totalOutstandingUnderFollowUp.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Active call balance</div>
        </div>

        {/* Card 7: Total Collection Received */}
        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-1">
            <span className="text-[11px] font-semibold">Total Recovered</span>
            <CreditCard className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-base font-bold font-mono text-emerald-700 dark:text-emerald-300 truncate">
            ₹{totalCollectionReceived.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">Collected payments</div>
        </div>
      </div>

      {/* 6 Tabs Navigation Strip */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 overflow-x-auto pb-0.5">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveTab('all')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'all'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/30'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            All Follow-ups ({followups.length})
          </button>

          <button
            onClick={() => setActiveTab('today')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'today'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/30'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <span>Today's Follow-ups</span>
            {todayFollowUpsCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 font-mono">
                {todayFollowUpsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('upcoming')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'upcoming'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/30'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Upcoming ({upcomingFollowUpsCount})
          </button>

          <button
            onClick={() => setActiveTab('overdue')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'overdue'
                ? 'border-red-600 text-red-600 dark:border-red-400 dark:text-red-400 bg-red-50/50 dark:bg-red-950/30'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-red-600'
            }`}
          >
            <span>Overdue Follow-ups</span>
            {overdueFollowUpsCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300 font-mono">
                {overdueFollowUpsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('completed')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'completed'
                ? 'border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Completed ({completedFollowUpsCount})
          </button>

          <button
            onClick={() => setActiveTab('payments')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'payments'
                ? 'border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Payment Promised / Received
          </button>
        </div>

        <button
          onClick={handleExportCSV}
          title="Export current view to CSV"
          className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 py-1.5 px-2 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search client, ID, mobile, clinic..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* Clinic Filter */}
        <div>
          <select
            value={clinicFilter}
            onChange={e => setClinicFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Clinics</option>
            {availableClinics.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* Client Category Filter */}
        <div>
          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value as 'all' | ClientCategory)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Categories (NGO & Normal)</option>
            <option value="NGO">NGO Division Only</option>
            <option value="NON_NGO">Normal Retail Clients</option>
          </select>
        </div>

        {/* Patient Status Filter */}
        <div>
          <select
            value={patientStatusFilter}
            onChange={e => setPatientStatusFilter(e.target.value as 'all' | PatientStatus)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Patient Statuses</option>
            <option value="Admitted">Admitted (In-Patient)</option>
            <option value="Not Admitted">Not Admitted</option>
          </select>
        </div>

        {/* Priority Filter */}
        <div>
          <select
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value as 'all' | FollowUpPriority)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Priorities</option>
            <option value="Urgent">Urgent Priority</option>
            <option value="High">High Priority</option>
            <option value="Medium">Medium Priority</option>
            <option value="Low">Low Priority</option>
          </select>
        </div>
      </div>

      {/* Main Follow-ups Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
        {filteredList.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <PhoneCall className="w-6 h-6" />
            </div>
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No follow-ups match your current filters
            </div>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Schedule your first client call or import cart due excel format to get started.
            </p>
            <button
              onClick={() => {
                setPreselectedClientId(undefined);
                setAddModalOpen(true);
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add First Follow-Up</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Client & ID</th>
                  <th className="py-3 px-3">Classification</th>
                  <th className="py-3 px-3">Clinic & Doctor</th>
                  <th className="py-3 px-3 text-right">Outstanding</th>
                  <th className="py-3 px-3">Schedule</th>
                  <th className="py-3 px-3">Priority / Reason</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredList.map(item => {
                  const isOverdue =
                    item.followup_date < todayStr &&
                    item.status !== 'completed' &&
                    item.status !== 'cancelled';
                  const isToday = item.followup_date === todayStr && item.status !== 'completed';

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Client */}
                      <td className="py-3 px-4">
                        <button
                          onClick={() => setDetailModalFollowUpId(item.id)}
                          className="text-left group"
                        >
                          <div className="font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center gap-1.5">
                            <span>{item.client_name}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center gap-2">
                            <span>ID: {item.client_id}</span>
                            {item.mobile && (
                              <span className="text-slate-500 flex items-center gap-1">
                                <Phone className="w-2.5 h-2.5" />
                                {item.mobile}
                              </span>
                            )}
                            {item.extension && (
                              <span className="text-slate-400">Ext: {item.extension}</span>
                            )}
                          </div>
                        </button>
                      </td>

                      {/* Dual Classification: Category & Patient Admission */}
                      <td className="py-3 px-3">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                              item.client_category === 'NGO'
                                ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                                : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            {item.client_category === 'NGO' ? 'NGO Division' : 'Normal Client'}
                          </span>

                          <button
                            onClick={() =>
                              updatePatientStatus(
                                item.client_id,
                                item.patient_status === 'Admitted' ? 'Not Admitted' : 'Admitted'
                              )
                            }
                            title="Click to toggle patient admission status"
                            className={`text-[10px] px-2 py-0.5 rounded font-medium transition-colors flex items-center gap-1 ${
                              item.patient_status === 'Admitted'
                                ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
                            <span>{item.patient_status}</span>
                          </button>
                        </div>
                      </td>

                      {/* Clinic & Provider */}
                      <td className="py-3 px-3">
                        <div className="text-slate-800 dark:text-slate-200 font-medium">
                          {item.clinic_name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {item.provider_name || 'Staff Assigned'}
                        </div>
                      </td>

                      {/* Outstanding Balance */}
                      <td className="py-3 px-3 text-right">
                        <div className="font-bold font-mono text-sm text-slate-900 dark:text-slate-100">
                          ₹{item.outstanding_amount.toLocaleString('en-IN')}
                        </div>
                        {item.related_invoice_no && (
                          <div className="text-[10px] font-mono text-slate-400">
                            Inv #{item.related_invoice_no}
                          </div>
                        )}
                      </td>

                      {/* Schedule */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1 font-mono text-xs text-slate-800 dark:text-slate-200">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{item.followup_date}</span>
                        </div>
                        <div className="text-[10px] mt-0.5">
                          {isOverdue && (
                            <span className="px-1.5 py-0.2 rounded bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 font-semibold font-mono">
                              OVERDUE
                            </span>
                          )}
                          {isToday && (
                            <span className="px-1.5 py-0.2 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-semibold font-mono">
                              TODAY {item.followup_time || ''}
                            </span>
                          )}
                          {!isOverdue && !isToday && (
                            <span className="text-slate-400 font-mono">{item.followup_time || '10:00'}</span>
                          )}
                        </div>
                      </td>

                      {/* Priority / Reason */}
                      <td className="py-3 px-3">
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded font-semibold ${
                            item.priority === 'Urgent'
                              ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                              : item.priority === 'High'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {item.priority}
                        </span>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate max-w-[140px]">
                          {item.reason}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-semibold capitalize ${
                            item.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : item.status === 'payment_promised'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                              : item.status === 'connected'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {item.status.replace('_', ' ')}
                        </span>
                      </td>

                      {/* Quick Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Collect payment button */}
                          <button
                            onClick={() => handleOpenPayment(item.client_id, item.related_invoice_no || undefined)}
                            title="Record Payment"
                            className="px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded border border-emerald-200 dark:border-emerald-800 transition-colors flex items-center gap-1"
                          >
                            <CreditCard className="w-3 h-3" />
                            <span>Pay</span>
                          </button>

                          {/* Detail & Notes Drawer */}
                          <button
                            onClick={() => setDetailModalFollowUpId(item.id)}
                            title="View Communication & Invoices"
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      {addModalOpen && (
        <AddFollowUpModal
          isOpen={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          preselectedClientId={preselectedClientId}
        />
      )}

      {paymentModalOpen && (
        <RecordPaymentModal
          isOpen={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          preselectedClientId={preselectedClientId}
          preselectedInvoiceNo={preselectedInvoiceNo}
        />
      )}

      {detailModalFollowUpId && (
        <ClientFollowUpDetailModal
          followupId={detailModalFollowUpId}
          isOpen={!!detailModalFollowUpId}
          onClose={() => setDetailModalFollowUpId(null)}
          onOpenRecordPayment={handleOpenPayment}
        />
      )}

      {importModalOpen && (
        <CartDueImportModal
          isOpen={importModalOpen}
          onClose={() => setImportModalOpen(false)}
        />
      )}
    </div>
  );
};
