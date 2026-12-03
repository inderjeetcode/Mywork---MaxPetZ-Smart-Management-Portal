import React, { useState, useEffect } from 'react';
import { 
  Database, 
  Copy, 
  Check, 
  Download, 
  AlertCircle, 
  RefreshCw, 
  ExternalLink,
  Layers,
  Key,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Play
} from 'lucide-react';
import {
  SUPABASE_MIGRATION_SQL,
  CART_DUE_SQL_MIGRATION,
  GLOBAL_ADVANCE_SQL_MIGRATION,
} from '../../lib/sqlMigration';
import {
  runComprehensiveConnectionTest,
  verifyCartDuePersistence,
  DetailedConnectionTest,
  CartDuePersistenceVerification,
  CART_DUE_TABLES,
  GLOBAL_ADVANCE_TABLES,
  cleanSupabaseUrl,
} from '../../lib/supabase';

export const DatabaseMigrationView: React.FC = () => {
  const [copied, setCopied] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<DetailedConnectionTest | null>(null);
  const [sqlViewMode, setSqlViewMode] = useState<'global_advance' | 'cart_due' | 'full'>('global_advance');
  const [verifyingPersistence, setVerifyingPersistence] = useState(false);
  const [verificationResult, setVerificationResult] = useState<CartDuePersistenceVerification | null>(null);

  const activeSql =
    sqlViewMode === 'global_advance'
      ? GLOBAL_ADVANCE_SQL_MIGRATION
      : sqlViewMode === 'cart_due'
      ? CART_DUE_SQL_MIGRATION
      : SUPABASE_MIGRATION_SQL;

  const runDiagnostics = async () => {
    setTesting(true);
    const res = await runComprehensiveConnectionTest();
    setTestResult(res);
    setTesting(false);
  };

  const handleVerifyPersistence = async () => {
    setVerifyingPersistence(true);
    const res = await verifyCartDuePersistence();
    setVerificationResult(res);
    setVerifyingPersistence(false);
    await runDiagnostics();
  };

  useEffect(() => {
    runDiagnostics();
  }, []);

  const handleCopySQL = () => {
    navigator.clipboard.writeText(activeSql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleDownloadSQL = () => {
    const blob = new Blob([activeSql], { type: 'text/plain;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download =
      sqlViewMode === 'global_advance'
        ? 'maxpetz_global_client_advance_migration.sql'
        : sqlViewMode === 'cart_due'
        ? 'maxpetz_cart_due_supabase_migration.sql'
        : 'maxpetz_supabase_migration.sql';
    link.click();
  };

  return (
    <div className="space-y-5">
      {/* Supabase Connection Header */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold ${
              testResult?.databaseConnected && testResult?.cartDueConnected
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400' 
                : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
            }`}>
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                <span>Supabase PostgreSQL Integration & Diagnostics</span>
                <span className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                  testResult?.databaseConnected && testResult?.cartDueConnected
                    ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                }`}>
                  {testResult?.databaseConnected && testResult?.cartDueConnected ? 'All 11 Cart Due Tables Connected' : 'Schema Pending'}
                </span>
                {testResult?.cartDueConnected && (
                  <span className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                    testResult.cartDueRpcReady
                      ? 'bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                      : 'bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                  }`}>
                    {testResult.cartDueRpcReady ? 'Cart RPCs Active' : 'Cart RPC Upgrade Pending'}
                  </span>
                )}
                {testResult && (
                  <span className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                    testResult.globalAdvanceConnected && testResult.globalAdvanceRpcReady
                      ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                  }`}>
                    {testResult.globalAdvanceConnected && testResult.globalAdvanceRpcReady
                      ? 'Global Advance Ledger Active'
                      : testResult.globalAdvanceConnected
                      ? 'Global Advance SQL Upgrade Needed'
                      : 'Global Advance SQL Pending'}
                  </span>
                )}
              </h2>
              <div className="text-xs text-slate-500 font-mono mt-0.5">
                {cleanSupabaseUrl}
                {testResult?.authUserEmail && (
                  <span className="ml-2 text-emerald-600 dark:text-emerald-400">
                    · Authenticated: {testResult.authUserEmail}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleVerifyPersistence}
              disabled={verifyingPersistence}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors disabled:opacity-50"
            >
              <Play className={`w-3.5 h-3.5 ${verifyingPersistence ? 'animate-pulse' : ''}`} />
              <span>{verifyingPersistence ? 'Testing Write/Read/Delete...' : 'Verify Cart Due Persistence'}</span>
            </button>

            <button
              onClick={runDiagnostics}
              disabled={testing}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
              <span>Re-test Auth & Tables</span>
            </button>
          </div>
        </div>

        {/* Auth / RPC Notices */}
        {testResult && !testResult.authSessionActive && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Demo Session Active (Read/Write Blocked by RLS):</strong>{' '}
              You are currently not signed in with a real Supabase Auth account. Row Level Security requires an authenticated Supabase session to read or persist Cart Due data across devices.
            </div>
          </div>
        )}

        {testResult && testResult.cartDueConnected && !testResult.cartDueRpcReady && (
          <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-800 dark:text-indigo-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Cart Due Schema &amp; Financial RPC Upgrade Required:</strong>{' '}
              All 11 Cart Due tables exist, but{' '}
              {!testResult.cartDueClinicColumnReady ? (
                <>
                  the <span className="font-mono">cart_due_records.clinic_name</span> column and/or latest transactional RPCs have not been applied yet.
                </>
              ) : (
                <>
                  the latest transactional RPCs (<span className="font-mono">cart_due_record_payment</span>, <span className="font-mono">cart_due_add_advance_credit</span>, <span className="font-mono">cart_due_allocate_advance_credit</span>) and <span className="font-mono">idempotency_key</span> columns have not been applied yet.
                </>
              )}{' '}
              Copy and run the <strong>Cart Due Migration SQL</strong> below in Supabase SQL Editor.
            </div>
          </div>
        )}

        {testResult && testResult.globalAdvanceConnected && !testResult.globalAdvanceRpcReady && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Global Advance SQL Upgrade Required:</strong>{' '}
              {testResult.globalAdvanceSqlError ||
                'Your Supabase project does not yet have the updated CTE UNION ORDER BY fix for global_preview_client_advance / _internal_allocate_client_advance and the global_reprocess_unallocated_advances RPC.'}{' '}
              Select <strong>Global Advance SQL (3 Tables + RPCs)</strong> below, click <strong>Copy Migration SQL</strong>, and execute it in your Supabase SQL Editor.
            </div>
          </div>
        )}

        {/* Live End-to-End Persistence Verification Report */}
        {verificationResult && (
          <div className={`p-3.5 rounded-lg border text-xs space-y-2 ${
            verificationResult.success
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
          }`}>
            <div className="font-bold flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                {verificationResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600" />
                )}
                <span>
                  Cart Due Persistence Verification {verificationResult.success ? 'PASSED' : 'FAILED'}
                </span>
              </span>
              <span className="text-[10px] font-mono text-slate-500">
                {new Date(verificationResult.checkedAt).toLocaleTimeString()}
              </span>
            </div>
            <div className="space-y-1">
              {verificationResult.steps.map((s, idx) => (
                <div key={idx} className="flex items-start gap-2 text-[11px]">
                  <span className={`font-mono font-bold shrink-0 ${
                    s.status === 'PASS' ? 'text-emerald-600' : 'text-rose-600'
                  }`}>
                    [{s.status}]
                  </span>
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{s.step}:</span>{' '}
                    <span className="text-slate-600 dark:text-slate-300">{s.detail}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Technical Error Notice if tables not found */}
        {testResult && (!testResult.databaseConnected || !testResult.cartDueConnected) && testResult.readError && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Technical Diagnostics Notice:</strong> {testResult.readError}
              <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                The connection URL and Publishable Key are valid and sanitized. Execute the migration script below in your Supabase SQL editor to create the PostgreSQL tables and RLS policies.
              </div>
            </div>
          </div>
        )}

        {/* Live Diagnostics Card: Core Tables + 10 Cart Due Tables */}
        {testResult && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-3">
            <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Core Invoice Dues & Task Tables:</span>
              <span className="text-[11px] font-mono text-slate-400">
                Tested at: {new Date(testResult.checkedAt).toLocaleTimeString()}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2 font-mono text-[11px]">
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-400 text-[10px]">SUPABASE AUTH</div>
                <div className={`font-bold ${testResult.authSessionActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}>
                  {testResult.authSessionActive ? 'PASS (Signed In)' : 'NO SESSION'}
                </div>
              </div>

              {(['invoices', 'ngo_master', 'tasks', 'import_batches', 'profiles', 'task_history'] as const).map(tbl => (
                <div key={tbl} className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-400 text-[10px] truncate">{tbl}</div>
                  <div className={`font-bold ${testResult.tablesFound[tbl] ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {testResult.tablesFound[tbl] ? 'PASS (Exists)' : 'NEEDS SQL'}
                  </div>
                </div>
              ))}
            </div>

            <div className="font-semibold text-slate-700 dark:text-slate-300 pt-1">
              Isolated Cart Due Tables (11 Tables + Transactional RPCs):
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 font-mono text-[11px]">
              {CART_DUE_TABLES.map(tbl => (
                <div key={tbl} className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-400 text-[10px] truncate" title={tbl}>{tbl}</div>
                  <div className={`font-bold ${testResult.cartDueTablesFound[tbl] ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {testResult.cartDueTablesFound[tbl] ? 'PASS (Exists)' : 'NEEDS SQL'}
                  </div>
                </div>
              ))}
            </div>

            <div className="font-semibold text-slate-700 dark:text-slate-300 pt-1">
              Central Global Client Advance Ledger (3 Shared Tables + Atomic Cross-Module RPCs):
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
              {GLOBAL_ADVANCE_TABLES.map(tbl => (
                <div key={tbl} className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-400 text-[10px] truncate" title={tbl}>{tbl}</div>
                  <div className={`font-bold ${testResult.globalAdvanceTablesFound[tbl] ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {testResult.globalAdvanceTablesFound[tbl] ? 'PASS (Exists)' : 'NEEDS SQL'}
                  </div>
                </div>
              ))}
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-400 text-[10px] truncate">global_preview / allocate RPCs</div>
                <div className={`font-bold ${testResult.globalAdvanceRpcReady ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {testResult.globalAdvanceRpcReady ? 'PASS (Ready)' : 'NEEDS SQL'}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Migration Instructions */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-500" />
              <span>PostgreSQL Database Migration Script</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {sqlViewMode === 'global_advance'
                ? 'Central Global Client Advance Ledger SQL (3 tables, ambiguity/duplicate checks, atomic cross-module allocation RPCs, and legacy reconciliation).'
                : sqlViewMode === 'cart_due'
                ? 'Standalone Cart Due migration covering 11 isolated tables (incl. Verified Clinic Mapping), financial constraints, RLS, and atomic RPCs.'
                : 'Complete 27-table portal schema covering Invoice Dues, NGO Master, My Tasks, Cart Due, and Global Client Advances.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setSqlViewMode('global_advance')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  sqlViewMode === 'global_advance'
                    ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Global Advance SQL (3 Tables + RPCs)
              </button>
              <button
                type="button"
                onClick={() => setSqlViewMode('cart_due')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  sqlViewMode === 'cart_due'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Cart Due SQL (11 Tables)
              </button>
              <button
                type="button"
                onClick={() => setSqlViewMode('full')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  sqlViewMode === 'full'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Full Portal SQL (27 Tables)
              </button>
            </div>

            <button
              onClick={handleCopySQL}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied SQL!' : 'Copy Migration SQL'}</span>
            </button>

            <button
              onClick={handleDownloadSQL}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Download .sql File</span>
            </button>
          </div>
        </div>

        {/* Step by step manual setup instructions */}
        <div className="p-4 rounded-lg bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 space-y-2">
          <div className="font-bold flex items-center gap-1.5">
            <Key className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>How to execute this migration in your Supabase Project:</span>
          </div>
          <ol className="list-decimal list-inside space-y-1 text-[11px] pl-1">
            <li>Open your Supabase Project Dashboard at <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="underline font-semibold text-blue-700 dark:text-blue-400 inline-flex items-center gap-0.5">supabase.com <ExternalLink className="w-2.5 h-2.5" /></a>.</li>
            <li>In the left sidebar, click on <strong>SQL Editor</strong>.</li>
            <li>Click <strong>New query</strong>.</li>
            <li>Click the blue <strong>&quot;Copy Migration SQL&quot;</strong> button above, and paste it into the editor.</li>
            <li>Click <strong>Run (Ctrl + Enter)</strong>.</li>
            <li>Sign in with a real Supabase account and click <strong>&quot;Verify Cart Due Persistence&quot;</strong> above to run a live insert/read/delete check.</li>
          </ol>
        </div>

        {/* SQL Code Preview Block */}
        <div>
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
            SQL Code Preview (Safe & Repeatable):
          </div>
          <pre className="p-4 rounded-xl bg-slate-950 text-slate-200 font-mono text-[11px] leading-relaxed max-h-96 overflow-y-auto border border-slate-800">
            {activeSql}
          </pre>
        </div>
      </div>
    </div>
  );
};
