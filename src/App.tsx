import React, { useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DuesProvider, useDues } from './context/DuesContext';
import { TaskProvider, useTasks } from './context/TaskContext';
import { Header } from './components/layout/Header';
import { CartDueProvider, useCartDue } from './context/CartDueContext';
import { GlobalAdvanceProvider } from './context/GlobalAdvanceContext';
import { Sidebar, DuesTab, CartDueTab, TaskTab } from './components/layout/Sidebar';
import { LoginPage } from './components/auth/LoginPage';
import { ExecutiveKpis } from './components/dues/ExecutiveKpis';
import { GlobalFilterBar } from './components/dues/GlobalFilterBar';
import { ClinicAnalyticsView } from './components/dues/ClinicAnalyticsView';
import { StaffPerformanceView } from './components/dues/StaffPerformanceView';
import { InvoiceManagementTable } from './components/dues/InvoiceManagementTable';
import { SmartInsights } from './components/dues/SmartInsights';
import { NgoManagementView } from './components/ngo/NgoManagementView';
import { NgoDuesView } from './components/dues/NgoDuesView';
import { NonNgoDuesView } from './components/dues/NonNgoDuesView';
import { ClientManagementView } from './components/dues/ClientManagementView';
import { DataManagementView } from './components/import/DataManagementView';
import { DatabaseMigrationView } from './components/database/DatabaseMigrationView';
import { TaskDashboardView } from './components/tasks/TaskDashboardView';
import { CartDueOverview } from './components/cartDue/CartDueOverview';
import { CartDueClinicAnalyticsView } from './components/cartDue/CartDueClinicAnalyticsView';
import { CartDueStaffPerformanceView } from './components/cartDue/CartDueStaffPerformanceView';
import { CartDueClientsView } from './components/cartDue/CartDueClientsView';
import { CartDueRecordsView } from './components/cartDue/CartDueRecordsView';
import { CartDueSmartInsightsView } from './components/cartDue/CartDueSmartInsightsView';
import { CartDueNgoManagementView } from './components/cartDue/CartDueNgoManagementView';
import { CartDueFollowupsView } from './components/cartDue/CartDueFollowupsView';
import { CartDueCollectionsView } from './components/cartDue/CartDueCollectionsView';
import { CartDueDataManagementView } from './components/cartDue/CartDueDataManagementView';
import { CartDueFilterBar } from './components/cartDue/CartDueFilterBar';
import { GlobalAdvanceProvider } from './context/GlobalAdvanceContext';
import { GlobalAdvanceManagementView } from './components/shared/GlobalAdvanceManagementView';
import { X, AlertTriangle, RefreshCw, Database } from 'lucide-react';

const MainPortal: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const {
    invoices,
    filteredInvoices,
    filters,
    setFilters,
    resetFilters,
    totalOutstanding,
    ngoOutstanding,
    nonNgoOutstanding,
    unclassifiedOutstanding,
    totalInvoiceAmount,
    outstandingInvoiceCount,
    totalClinicsCount,
    totalStaffCount,
    avgOutstanding,
    highestOutstandingClinic,
    highestOutstandingStaff,
    clinicSummaries,
    staffSummaries,
    availableClinics,
    availableStaff,
    availableStatuses,
    availableInvoiceTypes,
    availablePaymentModes,
  } = useDues();

  const {
    filteredRecords: filteredCartRecords,
    filters: cartFilters,
    setFilters: setCartFilters,
    resetFilters: resetCartFilters,
    availableProviders: cartAvailableProviders,
    syncError: cartSyncError,
    isAuthenticatedSession: isAuthenticatedCartSession,
    refreshData: refreshCartData,
  } = useCartDue();

  const { overdueTasksCount } = useTasks();

  const [activeDashboard, setActiveDashboard] = useState<'dues' | 'cart_due' | 'tasks'>('dues');
  const [activeDuesTab, setActiveDuesTab] = useState<DuesTab>('overview');
  const [activeCartDueTab, setActiveCartDueTab] = useState<CartDueTab>('cart_overview');
  const [activeTaskTab, setActiveTaskTab] = useState<TaskTab>('all_tasks');
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Authentication check
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white text-xs">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <span className="font-mono text-slate-400">Loading MaxPetZ Management Portal...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const showGlobalFilter = 
    activeDuesTab !== 'import' && 
    activeDuesTab !== 'database' && 
    activeDuesTab !== 'ngo_mgmt' &&
    activeDuesTab !== 'global_advances';

  const showCartDueFilter =
    activeCartDueTab !== 'cart_ngo_mgmt' &&
    activeCartDueTab !== 'cart_import' &&
    activeCartDueTab !== 'cart_import_history' &&
    activeCartDueTab !== 'cart_data';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Sticky Top Header */}
      <Header
        activeDashboard={activeDashboard}
        setActiveDashboard={setActiveDashboard}
        onOpenImport={() => {
          if (activeDashboard === 'dues') {
            setActiveDuesTab('import');
          } else if (activeDashboard === 'cart_due') {
            setActiveCartDueTab('cart_import');
          } else {
            setImportModalOpen(true);
          }
        }}
      />

      <div className="flex-1 flex overflow-hidden">
        {/* Navigation Sidebar */}
        <Sidebar
          activeDashboard={activeDashboard}
          activeDuesTab={activeDuesTab}
          setActiveDuesTab={setActiveDuesTab}
          activeCartDueTab={activeCartDueTab}
          setActiveCartDueTab={setActiveCartDueTab}
          activeTaskTab={activeTaskTab}
          setActiveTaskTab={setActiveTaskTab}
          overdueCount={overdueTasksCount}
        />

        {/* Main Content Viewport */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          {activeDashboard === 'dues' ? (
            <div className="max-w-7xl mx-auto space-y-6">
              {/* Display GlobalFilterBar when appropriate */}
              {showGlobalFilter && (
                <GlobalFilterBar
                  filters={filters}
                  setFilters={setFilters}
                  resetFilters={resetFilters}
                  availableClinics={availableClinics}
                  availableStaff={availableStaff}
                  availableStatuses={availableStatuses}
                  availableInvoiceTypes={availableInvoiceTypes}
                  availablePaymentModes={availablePaymentModes}
                  resultCount={filteredInvoices.length}
                />
              )}

              {/* Dues Tab: Overview */}
              {activeDuesTab === 'overview' && (
                <div className="space-y-6">
                  {/* Executive 8 KPI Cards + 3-Way Outstanding Breakdown */}
                  <ExecutiveKpis
                    totalOutstanding={totalOutstanding}
                    ngoOutstanding={ngoOutstanding}
                    nonNgoOutstanding={nonNgoOutstanding}
                    unclassifiedOutstanding={unclassifiedOutstanding}
                    totalInvoiceAmount={totalInvoiceAmount}
                    outstandingInvoiceCount={outstandingInvoiceCount}
                    totalClinicsCount={totalClinicsCount}
                    totalStaffCount={totalStaffCount}
                    avgOutstanding={avgOutstanding}
                    highestOutstandingClinic={highestOutstandingClinic}
                    highestOutstandingStaff={highestOutstandingStaff}
                  />

                  {/* Smart Insights Strip */}
                  <SmartInsights
                    invoices={filteredInvoices}
                    totalOutstanding={totalOutstanding}
                  />

                  {/* Primary Invoices Table */}
                  <InvoiceManagementTable invoices={filteredInvoices} />
                </div>
              )}

              {/* Dues Tab: Dues Dashboard (Full Ledger + Analytics) */}
              {activeDuesTab === 'dues_dashboard' && (
                <div className="space-y-6">
                  <ExecutiveKpis
                    totalOutstanding={totalOutstanding}
                    ngoOutstanding={ngoOutstanding}
                    nonNgoOutstanding={nonNgoOutstanding}
                    unclassifiedOutstanding={unclassifiedOutstanding}
                    totalInvoiceAmount={totalInvoiceAmount}
                    outstandingInvoiceCount={outstandingInvoiceCount}
                    totalClinicsCount={totalClinicsCount}
                    totalStaffCount={totalStaffCount}
                    avgOutstanding={avgOutstanding}
                    highestOutstandingClinic={highestOutstandingClinic}
                    highestOutstandingStaff={highestOutstandingStaff}
                  />
                  <InvoiceManagementTable invoices={filteredInvoices} />
                </div>
              )}

              {/* Dues Tab: NGO Master Management */}
              {activeDuesTab === 'ngo_mgmt' && (
                <NgoManagementView />
              )}

              {/* Dues Tab: Dedicated NGO Dues View */}
              {activeDuesTab === 'ngo_dues' && (
                <NgoDuesView />
              )}

              {/* Dues Tab: Dedicated Non-NGO Retail Dues View */}
              {activeDuesTab === 'non_ngo_dues' && (
                <NonNgoDuesView />
              )}

              {/* Dues Tab: Clinic Analytics */}
              {activeDuesTab === 'clinics' && (
                <ClinicAnalyticsView
                  clinics={clinicSummaries}
                  allInvoices={filteredInvoices}
                />
              )}

              {/* Dues Tab: Staff Performance */}
              {activeDuesTab === 'staff' && (
                <StaffPerformanceView
                  staffMembers={staffSummaries}
                  allInvoices={filteredInvoices}
                />
              )}

              {/* Dues Tab: Client Management Directory */}
              {activeDuesTab === 'clients' && (
                <ClientManagementView />
              )}

              {/* Dues Tab: Global Client Advances & Cross-Module Allocation */}
              {activeDuesTab === 'global_advances' && (
                <GlobalAdvanceManagementView />
              )}

              {/* Dues Tab: Invoices Management */}
              {activeDuesTab === 'invoices' && (
                <InvoiceManagementTable invoices={filteredInvoices} />
              )}

              {/* Dues Tab: Smart Insights */}
              {activeDuesTab === 'insights' && (
                <SmartInsights
                  invoices={filteredInvoices}
                  totalOutstanding={totalOutstanding}
                />
              )}

              {/* Dues Tab: Import & Data Management */}
              {activeDuesTab === 'import' && <DataManagementView />}

              {/* Dues Tab: Supabase & SQL Assistant */}
              {activeDuesTab === 'database' && <DatabaseMigrationView />}
            </div>
          ) : activeDashboard === 'cart_due' ? (
            /* Cart Due Dashboard (100% Isolated 3rd Main Dashboard) */
            <div className="max-w-7xl mx-auto space-y-6">
              {(!isAuthenticatedCartSession || cartSyncError) && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        {!isAuthenticatedCartSession
                          ? 'Demo Mode Active — Supabase Auth Required for Persistent Storage'
                          : 'Supabase Cart Due Sync Notice'}
                      </div>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                        {cartSyncError ||
                          'Sign out of Demo mode and sign in with your Supabase portal account to load and save Cart Due data.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => refreshCartData()}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 font-semibold flex items-center gap-1.5 hover:bg-amber-100/70"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Sync</span>
                    </button>
                    <button
                      onClick={() => {
                        setActiveDashboard('dues');
                        setActiveDuesTab('database');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1.5"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>Settings &amp; SQL</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Cart Due Filter Bar */}
              {showCartDueFilter && (
                <CartDueFilterBar
                  filters={cartFilters}
                  setFilters={setCartFilters}
                  resetFilters={resetCartFilters}
                  availableProviders={cartAvailableProviders}
                  resultCount={filteredCartRecords.length}
                />
              )}

              {/* Cart Due Tab: Overview */}
              {activeCartDueTab === 'cart_overview' && (
                <CartDueOverview
                  onNavigateToDataManagement={() => setActiveCartDueTab('cart_import')}
                  onNavigateToFollowups={() => setActiveCartDueTab('cart_followups')}
                />
              )}

              {/* Cart Due Tab: Clinic Analytics */}
              {activeCartDueTab === 'cart_clinics' && (
                <CartDueClinicAnalyticsView />
              )}

              {/* Cart Due Tab: Staff Performance */}
              {activeCartDueTab === 'cart_staff' && (
                <CartDueStaffPerformanceView />
              )}

              {/* Cart Due Tab: Client Management */}
              {activeCartDueTab === 'cart_clients' && (
                <CartDueClientsView />
              )}

              {/* Cart Due Tab: Cart Due Records (Paginated Ledger) */}
              {activeCartDueTab === 'cart_records' && (
                <CartDueRecordsView />
              )}

              {/* Cart Due Tab: Smart Insights */}
              {activeCartDueTab === 'cart_insights' && (
                <CartDueSmartInsightsView onNavigateTab={setActiveCartDueTab} />
              )}

              {/* Cart Due Tab: Dedicated NGO Management */}
              {activeCartDueTab === 'cart_ngo_mgmt' && (
                <CartDueNgoManagementView />
              )}

              {/* Cart Due Tab: Follow-up CRM */}
              {activeCartDueTab === 'cart_followups' && (
                <CartDueFollowupsView />
              )}

              {/* Cart Due Tab: Collections */}
              {activeCartDueTab === 'cart_collections' && (
                <CartDueCollectionsView focusSection="collections" />
              )}

              {/* Cart Due Tab: Advance Credits */}
              {activeCartDueTab === 'cart_advance_credits' && (
                <CartDueCollectionsView focusSection="advances" />
              )}

              {/* Cart Due Tab: Data Import */}
              {activeCartDueTab === 'cart_import' && (
                <CartDueDataManagementView focusSection="import" />
              )}

              {/* Cart Due Tab: Import History */}
              {activeCartDueTab === 'cart_import_history' && (
                <CartDueDataManagementView focusSection="history" />
              )}

              {/* Cart Due Tab: Data Management */}
              {activeCartDueTab === 'cart_data' && (
                <CartDueDataManagementView focusSection="manage" />
              )}
            </div>
          ) : (
            /* My Tasks Dashboard */
            <div className="max-w-5xl mx-auto">
              <TaskDashboardView currentTab={activeTaskTab} />
            </div>
          )}
        </main>
      </div>

      {/* Floating Import Modal (Accessible anytime from My Tasks) */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-y-auto p-6 relative">
            <button
              onClick={() => setImportModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
            <DataManagementView />
          </div>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <DuesProvider>
          <CartDueProvider>
            <GlobalAdvanceProvider>
              <TaskProvider>
                <MainPortal />
              </TaskProvider>
            </GlobalAdvanceProvider>
          </CartDueProvider>
        </DuesProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

