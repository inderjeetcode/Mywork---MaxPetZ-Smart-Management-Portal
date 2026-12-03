import React, { useState, useRef } from 'react';
import { 
  FileSpreadsheet, 
  Upload, 
  Download, 
  Trash2, 
  AlertTriangle, 
  CheckCircle, 
  Clock, 
  Info, 
  FileText,
  RefreshCw,
  X
} from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import { useGlobalAdvance } from '../../context/GlobalAdvanceContext';
import { 
  parseCartDueFile, 
  checkCartDueDuplicates, 
  downloadCartDueAutoFormatTemplate,
  exportCartDueRecordsToExcel,
  CartDueImportParseResult 
} from '../../services/cartDueImportService';
import { CartDueDuplicateResolution, CartDueRecord } from '../../types';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  ImportAdvanceSummaryCard,
  ImportAdvanceSummaryMetrics,
  FailedAdvanceRetryItem,
} from '../shared/ImportAdvanceSummaryCard';
import { round2 } from '../../services/globalAdvanceEngine';

const CART_ADV_RETRY_STORAGE_KEY = 'maxpetz_cart_failed_advance_retries_v1';

interface CartDueDataManagementViewProps {
  focusSection?: 'all' | 'import' | 'history' | 'manage';
}

export const CartDueDataManagementView: React.FC<CartDueDataManagementViewProps> = ({
  focusSection = 'all',
}) => {
  const {
    records,
    importBatches,
    importErrors,
    clinicColumnReady,
    commitImport,
    recordImportErrors,
    deleteBatch,
    deleteSelectedRecords,
    deleteAllCartDueData,
  } = useCartDue();
  const { previewAdvance, receiveAndAllocateAdvance, syncAllModules } = useGlobalAdvance();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [parsing, setParsing] = useState(false);
  const [parseResult, setParseResult] = useState<CartDueImportParseResult | null>(null);
  const [duplicateCheckResult, setDuplicateCheckResult] = useState<{
    duplicates: CartDueDuplicateResolution[];
    uniqueRecords: Omit<CartDueRecord, 'id'>[];
  } | null>(null);

  const [importing, setImporting] = useState(false);
  const [retryingAdvances, setRetryingAdvances] = useState(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [importErrorMsg, setImportErrorMsg] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<ImportAdvanceSummaryMetrics | null>(null);
  const [failedAdvanceRows, setFailedAdvanceRows] = useState<FailedAdvanceRetryItem[]>(() => {
    try {
      const saved = sessionStorage.getItem(CART_ADV_RETRY_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as FailedAdvanceRetryItem[]) : [];
    } catch {
      return [];
    }
  });

  // Selection for deletion
  const [selectedRecordIds, setSelectedRecordIds] = useState<string[]>([]);
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);
  const [confirmBatchDeleteId, setConfirmBatchDeleteId] = useState<string | null>(null);

  const saveRetryQueue = (rows: FailedAdvanceRetryItem[]) => {
    setFailedAdvanceRows(rows);
    try {
      if (rows.length > 0) {
        sessionStorage.setItem(CART_ADV_RETRY_STORAGE_KEY, JSON.stringify(rows));
      } else {
        sessionStorage.removeItem(CART_ADV_RETRY_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota issues
    }
  };

  const showImport = focusSection === 'all' || focusSection === 'import';
  const showHistory = focusSection === 'all' || focusSection === 'history';
  const showManage = focusSection === 'all' || focusSection === 'manage';

  // File Upload Handler
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsing(true);
    setImportSuccessMsg(null);
    setImportErrorMsg(null);

    try {
      const parsed = await parseCartDueFile(file);
      setParseResult(parsed);

      // Check duplicates against current records
      const dupCheck = checkCartDueDuplicates(parsed.validRows, records);
      setDuplicateCheckResult(dupCheck);
    } catch (err: unknown) {
      setImportErrorMsg(err instanceof Error ? err.message : 'Failed to parse file.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Commit Import
  const handleCommitImport = async () => {
    if (!parseResult || !duplicateCheckResult) return;

    setImporting(true);
    setImportErrorMsg(null);

    try {
      const recordsToInsert = duplicateCheckResult.uniqueRecords;
      const recordsToUpdate: { id: string; data: Partial<CartDueRecord> }[] = [];

      // Process duplicates according to resolution action while preserving prior payments/allocations
      duplicateCheckResult.duplicates.forEach(d => {
        if (d.action === 'update') {
          const existingRec = records.find(r => r.id === d.existingId);
          const alreadyPaid = existingRec ? Number(existingRec.paid_amount) || 0 : 0;
          const nextRemaining = Math.round(Math.max(0, d.newAmount - alreadyPaid) * 100) / 100;
          const nextStatus =
            nextRemaining === 0 ? 'Paid' : alreadyPaid > 0 ? 'Partial' : 'Unpaid';
          recordsToUpdate.push({
            id: d.existingId,
            data: {
              clinic_name: d.record.clinic_name,
              original_amount: d.newAmount,
              remaining_amount: nextRemaining,
              status: nextStatus,
              updated_at: new Date().toISOString(),
            },
          });
        }
      });

      const res = await commitImport(recordsToInsert, recordsToUpdate, {
        fileName: parseResult.fileName,
        fileSize: parseResult.fileSize,
        totalRows: parseResult.totalRows,
        skippedCount: duplicateCheckResult.duplicates.filter(d => d.action === 'skip').length,
        invalidRows: parseResult.invalidRows,
      });

      if (!res.success) {
        setImportErrorMsg(res.error || 'Failed to complete import.');
        setImporting(false);
        return;
      }

      const recordsImportedCount = recordsToInsert.length + recordsToUpdate.length;
      const summary: ImportAdvanceSummaryMetrics = {
        fileName: parseResult.fileName,
        recordsImported: recordsImportedCount,
        advanceCreatedCount: 0,
        advanceFailedCount: 0,
        totalAdvanceReceived: 0,
        totalAdvanceAllocated: 0,
        invoiceDuesDeducted: 0,
        cartDueDeducted: 0,
        availableAdvanceCredit: 0,
        duplicateAdvancesSkipped: 0,
        failedAllocationsCount: 0,
        reviewRequiredCount: 0,
      };
      const newFailedRows: FailedAdvanceRetryItem[] = [];

      if (parseResult.stagedAdvances && parseResult.stagedAdvances.length > 0) {
        for (const adv of parseResult.stagedAdvances) {
          const advRes = await receiveAndAllocateAdvance({
            clientId: adv.clientId,
            clientName: adv.clientName,
            amount: adv.advanceAmount,
            advanceDate: adv.advanceDate,
            paymentMode: adv.paymentMode,
            referenceNo: adv.referenceNo || null,
            notes: adv.notes || null,
            sourceModule: 'CART_DUE',
            sourceBatchId: res.batchId || null,
            idempotencyKey: adv.idempotencyKey,
            autoAllocate: true,
            deferSync: true,
          });

          if (advRes.duplicate) {
            summary.duplicateAdvancesSkipped += 1;
          } else if (advRes.success) {
            summary.advanceCreatedCount += 1;
            summary.totalAdvanceReceived = round2(summary.totalAdvanceReceived + adv.advanceAmount);
            if (advRes.reviewRequired) {
              summary.reviewRequiredCount += 1;
              summary.availableAdvanceCredit = round2(
                summary.availableAdvanceCredit + (advRes.availableAmount ?? adv.advanceAmount)
              );
            } else {
              const invAlloc = advRes.invoiceAllocated || 0;
              const cartAlloc = advRes.cartAllocated || 0;
              const totAlloc = advRes.allocatedTotal ?? round2(invAlloc + cartAlloc);
              summary.invoiceDuesDeducted = round2(summary.invoiceDuesDeducted + invAlloc);
              summary.cartDueDeducted = round2(summary.cartDueDeducted + cartAlloc);
              summary.totalAdvanceAllocated = round2(summary.totalAdvanceAllocated + totAlloc);
              summary.availableAdvanceCredit = round2(
                summary.availableAdvanceCredit + (advRes.availableAmount ?? Math.max(0, adv.advanceAmount - totAlloc))
              );
            }
          } else {
            summary.advanceFailedCount += 1;
            summary.failedAllocationsCount += 1;
            newFailedRows.push({
              row: adv,
              batchId: res.batchId,
              error: advRes.error || 'Advance allocation failed',
            });
          }
        }

        await syncAllModules();

        if (newFailedRows.length > 0 && res.batchId) {
          await recordImportErrors(
            res.batchId,
            newFailedRows.map(f => ({
              rowIndex: f.row.rowIndex,
              clientId: f.row.clientId,
              clientName: f.row.clientName,
              raw: {
                Clientid: f.row.clientId,
                Client: f.row.clientName,
                AdvanceAmount: f.row.advanceAmount,
                AdvanceDate: f.row.advanceDate,
                AdvanceReference: f.row.referenceNo,
              },
              error: `Global Advance Error: ${f.error}`,
            }))
          );
        }
      }

      setImportSummary(summary);
      saveRetryQueue(newFailedRows);

      if (newFailedRows.length > 0) {
        setImportErrorMsg(
          `Cart Due rows saved (${recordsToInsert.length} inserted, ${recordsToUpdate.length} updated), but ${newFailedRows.length} Global Advance row(s) failed to allocate/save: ${newFailedRows[0].error}`
        );
        setParseResult(null);
        setDuplicateCheckResult(null);
        setImporting(false);
        return;
      }

      setImportSuccessMsg(
        `Successfully imported ${recordsToInsert.length} new Cart Due records and updated ${recordsToUpdate.length} records.`
      );
      setParseResult(null);
      setDuplicateCheckResult(null);
    } catch (err: unknown) {
      setImportErrorMsg(err instanceof Error ? err.message : 'Import failed unexpectedly');
    } finally {
      setImporting(false);
    }
  };

  const handleRetryFailedAdvances = async () => {
    if (failedAdvanceRows.length === 0) return;
    setRetryingAdvances(true);
    setImportErrorMsg(null);
    setImportSuccessMsg(null);

    const remainingFailed: FailedAdvanceRetryItem[] = [];
    const nextSummary: ImportAdvanceSummaryMetrics = importSummary
      ? { ...importSummary }
      : {
          fileName: 'Retry Pending Advances',
          recordsImported: 0,
          advanceCreatedCount: 0,
          advanceFailedCount: 0,
          totalAdvanceReceived: 0,
          totalAdvanceAllocated: 0,
          invoiceDuesDeducted: 0,
          cartDueDeducted: 0,
          availableAdvanceCredit: 0,
          duplicateAdvancesSkipped: 0,
          failedAllocationsCount: 0,
          reviewRequiredCount: 0,
        };

    nextSummary.advanceFailedCount = 0;
    nextSummary.failedAllocationsCount = 0;

    for (const item of failedAdvanceRows) {
      const adv = item.row;
      const advRes = await receiveAndAllocateAdvance({
        clientId: adv.clientId,
        clientName: adv.clientName,
        amount: adv.advanceAmount,
        advanceDate: adv.advanceDate,
        paymentMode: adv.paymentMode,
        referenceNo: adv.referenceNo || null,
        notes: adv.notes || null,
        sourceModule: 'CART_DUE',
        sourceBatchId: item.batchId || null,
        idempotencyKey: adv.idempotencyKey,
        autoAllocate: true,
        deferSync: true,
      });

      if (advRes.duplicate) {
        nextSummary.duplicateAdvancesSkipped += 1;
      } else if (advRes.success) {
        nextSummary.advanceCreatedCount += 1;
        nextSummary.totalAdvanceReceived = round2(nextSummary.totalAdvanceReceived + adv.advanceAmount);
        if (advRes.reviewRequired) {
          nextSummary.reviewRequiredCount += 1;
          nextSummary.availableAdvanceCredit = round2(
            nextSummary.availableAdvanceCredit + (advRes.availableAmount ?? adv.advanceAmount)
          );
        } else {
          const invAlloc = advRes.invoiceAllocated || 0;
          const cartAlloc = advRes.cartAllocated || 0;
          const totAlloc = advRes.allocatedTotal ?? round2(invAlloc + cartAlloc);
          nextSummary.invoiceDuesDeducted = round2(nextSummary.invoiceDuesDeducted + invAlloc);
          nextSummary.cartDueDeducted = round2(nextSummary.cartDueDeducted + cartAlloc);
          nextSummary.totalAdvanceAllocated = round2(nextSummary.totalAdvanceAllocated + totAlloc);
          nextSummary.availableAdvanceCredit = round2(
            nextSummary.availableAdvanceCredit + (advRes.availableAmount ?? Math.max(0, adv.advanceAmount - totAlloc))
          );
        }
      } else {
        nextSummary.advanceFailedCount += 1;
        nextSummary.failedAllocationsCount += 1;
        remainingFailed.push({
          ...item,
          error: advRes.error || 'Advance allocation failed',
        });
      }
    }

    await syncAllModules();
    setImportSummary(nextSummary);
    saveRetryQueue(remainingFailed);
    setRetryingAdvances(false);

    if (remainingFailed.length > 0) {
      setImportErrorMsg(`${remainingFailed.length} advance row(s) still failed: ${remainingFailed[0].error}`);
    } else {
      setImportSuccessMsg('All previously failed Global Advance rows were saved and allocated cleanly.');
    }
  };

  // Toggle Duplicate Action
  const toggleDuplicateAction = (index: number) => {
    if (!duplicateCheckResult) return;
    const nextDups = [...duplicateCheckResult.duplicates];
    nextDups[index].action = nextDups[index].action === 'skip' ? 'update' : 'skip';
    setDuplicateCheckResult({
      ...duplicateCheckResult,
      duplicates: nextDups,
    });
  };

  // Toggle select record
  const toggleSelectRecord = (id: string) => {
    setSelectedRecordIds(prev =>
      prev.includes(id) ? prev.filter(rId => rId !== id) : [...prev, id]
    );
  };

  const selectAllRecords = () => {
    if (selectedRecordIds.length === records.length) {
      setSelectedRecordIds([]);
    } else {
      setSelectedRecordIds(records.map(r => r.id));
    }
  };

  const headingTitle =
    focusSection === 'import'
      ? 'Cart Due Data Import (Excel / CSV)'
      : focusSection === 'history'
      ? 'Cart Due Import History & Error Audit'
      : focusSection === 'manage'
      ? 'Cart Due Data Management & Cleanup'
      : 'Cart Due Data & Import Management';

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>{headingTitle}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Import 10-column <strong className="font-mono">cart_due_auto_format.xlsx</strong> files, audit import batches, and manage Cart Due ledger records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={downloadCartDueAutoFormatTemplate}
            className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Format Template</span>
          </button>
          {records.length > 0 && (
            <button
              onClick={() => exportCartDueRecordsToExcel(records)}
              className="px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Cart Due Excel</span>
            </button>
          )}
        </div>
      </div>

      {!clinicColumnReady && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-bold">Supabase Schema Upgrade Required for Clinic Name: </span>
            The <span className="font-mono">cart_due_records.clinic_name</span> column is not installed in Supabase yet. Run the updated Cart Due SQL Migration under{' '}
            <strong>Dues Dashboard &rarr; Settings &amp; SQL</strong> before committing imports so every record saves its Clinic Name.
          </div>
        </div>
      )}

      {/* Notifications & 10-Metric Import Summary */}
      {(importSummary || failedAdvanceRows.length > 0) && (
        <ImportAdvanceSummaryCard
          summary={importSummary}
          failedRows={failedAdvanceRows}
          retrying={retryingAdvances}
          onRetryFailed={handleRetryFailedAdvances}
          onDismiss={() => {
            setImportSummary(null);
            saveRetryQueue([]);
          }}
        />
      )}

      {importSuccessMsg && !importSummary && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
          <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{importSuccessMsg}</div>
        </div>
      )}

      {importErrorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{importErrorMsg}</div>
        </div>
      )}

      {/* Drag & Drop Import Upload Area */}
      {showImport && (
        <div className="p-6 sm:p-8 bg-white dark:bg-slate-900 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-800 text-center space-y-3">
        <input
          type="file"
          ref={fileInputRef}
          accept=".xlsx,.xls,.csv"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
          <Upload className="w-6 h-6" />
        </div>

        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Upload cart due auto format.xlsx or CSV
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl mx-auto mt-1">
            Exact 10 columns: <strong className="font-mono">Date</strong>, <strong className="font-mono">Clientid</strong> (TEXT), <strong className="font-mono">Client</strong>, <strong className="font-mono">User</strong>, <strong className="font-mono">Clinic Name</strong> (Required), <strong className="font-mono">Invoice Amount</strong>, plus optional <strong className="font-mono">Advance Amount</strong>, <strong className="font-mono">Advance Date</strong>, <strong className="font-mono">Advance Reference</strong>, <strong className="font-mono">Advance Notes</strong>
          </p>
        </div>

        <div className="flex justify-center pt-1">
          <button
            type="button"
            disabled={parsing}
            onClick={() => fileInputRef.current?.click()}
            className="px-5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-xs flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            {parsing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{parsing ? 'Parsing Excel File...' : 'Select File to Upload'}</span>
          </button>
        </div>
        </div>
      )}

      {/* Import Preview & Validation Drawer / Table */}
      {showImport && parseResult && duplicateCheckResult && (
        <div className="p-5 bg-white dark:bg-slate-900 rounded-xl border border-blue-200 dark:border-blue-900 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>File Validation & Import Preview: {parseResult.fileName}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Found {parseResult.validRows.length} valid rows · {duplicateCheckResult.duplicates.length} duplicate matches · {parseResult.invalidRows.length} rejected rows
              </p>
            </div>
            <button
              onClick={() => {
                setParseResult(null);
                setDuplicateCheckResult(null);
              }}
              className="p-1 rounded text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Validation Warnings */}
          {duplicateCheckResult.duplicates.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 space-y-2">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Duplicate Cart Records Detected ({duplicateCheckResult.duplicates.length})</span>
              </div>
              <p className="text-[11px]">
                Matching Client ID + Provider + Date were already imported. Choose whether to <strong>Skip</strong> or <strong>Update</strong> the existing balance:
              </p>
              <div className="max-h-40 overflow-y-auto divide-y divide-amber-200/50 dark:divide-amber-800/50">
                {duplicateCheckResult.duplicates.map((dup, idx) => (
                  <div key={idx} className="py-1.5 flex items-center justify-between">
                    <div>
                      <span className="font-semibold">{dup.record.client_name}</span> ({dup.record.client_id || 'Missing ID'}) · {dup.record.provider_name} · <span className="text-sky-700 dark:text-sky-300 font-medium">{dup.record.clinic_name}</span>
                      <span className="text-[10px] block text-slate-500">
                        Current: {formatCurrency(dup.currentRemaining)} → New: {formatCurrency(dup.newAmount)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleDuplicateAction(idx)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition-colors ${
                        dup.action === 'update'
                          ? 'bg-blue-600 text-white'
                          : 'bg-amber-200 dark:bg-amber-800 text-amber-900 dark:text-amber-100'
                      }`}
                    >
                      {dup.action === 'update' ? 'Will Update' : 'Will Skip'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Parsed Cart Due Rows Preview */}
          {parseResult.validRows.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Parsed Cart Due Rows Preview ({Math.min(10, parseResult.validRows.length)} of {parseResult.validRows.length})
                </span>
                <span className="text-[11px] text-slate-500">
                  Clientid preserved as TEXT · User mapped cleanly
                </span>
              </div>
              <div className="overflow-x-auto max-h-48">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-white dark:bg-slate-900 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-1.5 px-2.5">Date</th>
                      <th className="py-1.5 px-2.5">Clientid</th>
                      <th className="py-1.5 px-2.5">Client</th>
                      <th className="py-1.5 px-2.5">User</th>
                      <th className="py-1.5 px-2.5">Clinic Name</th>
                      <th className="py-1.5 px-2.5 text-right">Invoice Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {parseResult.validRows.slice(0, 10).map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 px-2.5 font-mono text-slate-500">{formatDate(row.record_date)}</td>
                        <td className="py-1.5 px-2.5 font-mono font-bold text-slate-800 dark:text-slate-200">
                          {row.client_id || <span className="text-slate-400 italic">Missing</span>}
                        </td>
                        <td className="py-1.5 px-2.5 font-medium">{row.client_name}</td>
                        <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-400">{row.provider_name}</td>
                        <td className="py-1.5 px-2.5 font-medium text-sky-700 dark:text-sky-300">{row.clinic_name}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold">
                          {formatCurrency(row.original_amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Combined Global Advance Import Preview */}
          {parseResult.stagedAdvances && parseResult.stagedAdvances.length > 0 && (() => {
            const extraCartRecords: CartDueRecord[] = duplicateCheckResult.uniqueRecords.map((r, i) => ({
              ...r,
              id: `staged-cart-${i}`,
            }));
            return (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-emerald-200 dark:border-emerald-900 flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    Global Client Advance Import Preview ({parseResult.stagedAdvances.length} Row{parseResult.stagedAdvances.length === 1 ? '' : 's'})
                  </span>
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Checked against combined Invoice Dues + Cart Due oldest-first
                  </span>
                </div>
                <div className="overflow-x-auto max-h-52">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-white/70 dark:bg-slate-900/60 text-slate-500 font-semibold border-b border-emerald-200 dark:border-emerald-900">
                      <tr>
                        <th className="py-1.5 px-2.5">Client ID</th>
                        <th className="py-1.5 px-2.5">Client Name</th>
                        <th className="py-1.5 px-2.5 text-right">Inv. Due</th>
                        <th className="py-1.5 px-2.5 text-right">Cart Due</th>
                        <th className="py-1.5 px-2.5 text-right">Advance</th>
                        <th className="py-1.5 px-2.5 text-right">Prop. Inv</th>
                        <th className="py-1.5 px-2.5 text-right">Prop. Cart</th>
                        <th className="py-1.5 px-2.5 text-right">Excess Credit</th>
                        <th className="py-1.5 px-2.5">Check</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-100 dark:divide-emerald-900/40 bg-white dark:bg-slate-900">
                      {parseResult.stagedAdvances.map(adv => {
                        const prev = previewAdvance({
                          clientId: adv.clientId,
                          clientName: adv.clientName,
                          advanceAmount: adv.advanceAmount,
                          advanceDate: adv.advanceDate,
                          referenceNo: adv.referenceNo,
                          idempotencyKey: adv.idempotencyKey,
                          extraCartRecords,
                        });
                        return (
                          <tr key={`${adv.rowIndex}-${adv.idempotencyKey}`}>
                            <td className="py-1.5 px-2.5 font-mono font-bold">{adv.clientId || 'MISSING'}</td>
                            <td className="py-1.5 px-2.5">{adv.clientName}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{formatCurrency(prev.invoiceOutstanding)}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{formatCurrency(prev.cartDueOutstanding)}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-emerald-600">{formatCurrency(adv.advanceAmount)}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{formatCurrency(prev.proposedInvoiceAllocation)}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{formatCurrency(prev.proposedCartDueAllocation)}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-amber-600">{formatCurrency(prev.excessAvailableAdvanceCredit)}</td>
                            <td className="py-1.5 px-2.5 font-semibold">
                              {prev.duplicateDetected ? (
                                <span className="text-rose-600">DUPLICATE</span>
                              ) : prev.reviewRequired ? (
                                <span className="text-amber-600">NEEDS REVIEW</span>
                              ) : (
                                <span className="text-emerald-600">CLEAR</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {parseResult.invalidRows.length > 0 && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Rejected Validation Rows ({parseResult.invalidRows.length})</span>
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1 text-[11px]">
                {parseResult.invalidRows.map((inv, idx) => (
                  <div key={idx}>
                    Row {inv.rowIndex}: {inv.error}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Commit Button */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              onClick={() => {
                setParseResult(null);
                setDuplicateCheckResult(null);
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-400"
            >
              Cancel
            </button>
            <button
              onClick={handleCommitImport}
              disabled={importing || (parseResult.validRows.length === 0 && parseResult.stagedAdvances.length === 0)}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              <span>
                {importing
                  ? 'Importing Records...'
                  : `Commit Import (${parseResult.validRows.length} Due Rows${
                      parseResult.stagedAdvances.length > 0 ? ` + ${parseResult.stagedAdvances.length} Advances` : ''
                    })`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Import Batches History */}
      {showHistory && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Cart Due Import Batches Audit History
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Logged upload events with isolated batch deletion capability
            </p>
          </div>
        </div>

        {importBatches.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs italic">
            No Cart Due import batches logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">File Name</th>
                  <th className="py-2.5 px-3 text-right">Total Rows</th>
                  <th className="py-2.5 px-3 text-right">Imported</th>
                  <th className="py-2.5 px-3 text-right">Skipped</th>
                  <th className="py-2.5 px-3 text-right">Outstanding Volume</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {importBatches.map(b => (
                  <tr key={b.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono text-slate-500 text-[11px]">
                      {formatDate(b.created_at)}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                      {b.file_name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-400">
                      {b.total_rows}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      {b.imported_rows}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-400">
                      {b.skipped_rows}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-blue-600 dark:text-blue-400">
                      {formatCurrency(b.total_outstanding_imported)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        onClick={() => setConfirmBatchDeleteId(b.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 transition-colors"
                        title="Delete this import batch"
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
      )}

      {/* Persisted Import Errors Audit */}
      {showHistory && importErrors.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-900/70 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-amber-100 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20">
            <h3 className="text-sm font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              <span>Rejected Import Rows Log ({importErrors.length})</span>
            </h3>
            <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80">
              Validation errors captured from Excel uploads and stored in Supabase
            </p>
          </div>
          <div className="max-h-60 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="py-2 px-3">Row #</th>
                  <th className="py-2 px-3">Client ID</th>
                  <th className="py-2 px-3">Client Name</th>
                  <th className="py-2 px-3">Error Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {importErrors.slice(0, 50).map(err => (
                  <tr key={err.id}>
                    <td className="py-2 px-3 font-mono text-slate-500">{err.row_index}</td>
                    <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                      {err.client_id || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-800 dark:text-slate-200">
                      {err.client_name || '—'}
                    </td>
                    <td className="py-2 px-3 text-rose-600 dark:text-rose-400">{err.error_message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manage & Bulk Delete Imported Cart Due Records */}
      {showManage && records.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Manage Cart Due Records ({records.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Select specific Cart Due rows to remove from the Supabase ledger
              </p>
            </div>
            {selectedRecordIds.length > 0 && (
              <button
                onClick={async () => {
                  setImportErrorMsg(null);
                  const res = await deleteSelectedRecords(selectedRecordIds);
                  if (!res.success) {
                    setImportErrorMsg(res.error || 'Failed to delete selected records.');
                  } else {
                    setImportSuccessMsg(`Deleted ${selectedRecordIds.length} Cart Due record(s).`);
                    setSelectedRecordIds([]);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected ({selectedRecordIds.length})</span>
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 z-10">
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                  <th className="py-2 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={selectedRecordIds.length === records.length && records.length > 0}
                      onChange={selectAllRecords}
                      className="rounded border-slate-300 dark:border-slate-700"
                    />
                  </th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Client ID</th>
                  <th className="py-2 px-3">Client</th>
                  <th className="py-2 px-3">Provider</th>
                  <th className="py-2 px-3">Clinic Name</th>
                  <th className="py-2 px-3 text-right">Remaining</th>
                  <th className="py-2 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.slice(0, 100).map(r => (
                  <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={selectedRecordIds.includes(r.id)}
                        onChange={() => toggleSelectRecord(r.id)}
                        className="rounded border-slate-300 dark:border-slate-700"
                      />
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-500 text-[11px]">
                      {formatDate(r.record_date)}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                      {r.client_id || <span className="text-slate-400 italic">Missing</span>}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">
                      {r.client_name}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{r.provider_name}</td>
                    <td className="py-2 px-3 text-sky-700 dark:text-sky-300 font-medium">
                      {r.resolved_clinic_name || r.clinic_name || 'Unassigned Clinic'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-blue-600 dark:text-blue-400">
                      {formatCurrency(r.remaining_amount)}
                    </td>
                    <td className="py-2 px-3 text-center">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Danger Zone: Isolated Cart Due Wipe */}
      {showManage && (
        <div className="p-5 rounded-xl border border-rose-200 dark:border-rose-950 bg-rose-50/30 dark:bg-rose-950/10 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-600" />
            <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400">
              Quarantined Cart Due Data Deletion
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            This operation will clear <strong>ONLY</strong> Cart Due records, payment logs, advance credits, and follow-up history.
            It will <strong>NEVER</strong> affect regular invoices, NGO Master, staff records, or My Tasks.
          </p>
          <button
            onClick={() => setConfirmDeleteAllOpen(true)}
            className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete All Cart Due Data...</span>
          </button>
        </div>
      )}

      {/* Confirmation Modal: Delete Batch */}
      {confirmBatchDeleteId && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Confirm Delete Import Batch</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Are you sure you want to delete this import batch? All Cart Due records originating from this batch will be removed.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmBatchDeleteId(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-400"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  setImportErrorMsg(null);
                  const res = await deleteBatch(confirmBatchDeleteId);
                  setConfirmBatchDeleteId(null);
                  if (!res.success) {
                    setImportErrorMsg(res.error || 'Failed to delete import batch.');
                  }
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                Delete Batch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Delete All Cart Due Data */}
      {confirmDeleteAllOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-rose-300 dark:border-rose-900 shadow-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600" />
              <span>Clear Entire Cart Due Ledger?</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              This action permanently clears all Cart Due records, payment history, advance credit balances, and follow-up entries.
              Regular hospital invoices, NGO Master, and My Tasks will remain completely untouched.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmDeleteAllOpen(false)}
                className="px-4 py-2 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-400"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  setImportErrorMsg(null);
                  const res = await deleteAllCartDueData();
                  setConfirmDeleteAllOpen(false);
                  if (!res.success) {
                    setImportErrorMsg(res.error || 'Failed to clear Cart Due data.');
                  }
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                Confirm Delete All Cart Due Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
