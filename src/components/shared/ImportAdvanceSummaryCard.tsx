import React from 'react';
import { AlertTriangle, CheckCircle, RefreshCw, X } from 'lucide-react';
import { StagedImportAdvanceRow } from '../../types';
import { formatCurrency } from '../../utils/formatters';

export interface FailedAdvanceRetryItem {
  row: StagedImportAdvanceRow;
  batchId?: string;
  error: string;
}

export interface ImportAdvanceSummaryMetrics {
  fileName: string;
  recordsImported: number;
  advanceCreatedCount: number;
  advanceFailedCount: number;
  totalAdvanceReceived: number;
  totalAdvanceAllocated: number;
  invoiceDuesDeducted: number;
  cartDueDeducted: number;
  availableAdvanceCredit: number;
  duplicateAdvancesSkipped: number;
  failedAllocationsCount: number;
  reviewRequiredCount: number;
}

interface ImportAdvanceSummaryCardProps {
  summary: ImportAdvanceSummaryMetrics | null;
  failedRows: FailedAdvanceRetryItem[];
  retrying: boolean;
  onRetryFailed: () => void;
  onDismiss: () => void;
}

export const ImportAdvanceSummaryCard: React.FC<ImportAdvanceSummaryCardProps> = ({
  summary,
  failedRows,
  retrying,
  onRetryFailed,
  onDismiss,
}) => {
  if (!summary && failedRows.length === 0) return null;

  const hasFailures = failedRows.length > 0 || (summary?.advanceFailedCount || 0) > 0;
  const hasReview = (summary?.reviewRequiredCount || 0) > 0;

  return (
    <div
      className={`p-4 rounded-xl border text-xs space-y-3 ${
        hasFailures
          ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
          : hasReview
          ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
          : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          {hasFailures || hasReview ? (
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${hasFailures ? 'text-rose-600' : 'text-amber-600'}`}
            />
          ) : (
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="font-bold text-slate-900 dark:text-slate-100">
              {hasFailures
                ? `Import Completed with ${failedRows.length || summary?.advanceFailedCount} Failed Advance Row(s)`
                : hasReview
                ? `Import Saved (${summary?.reviewRequiredCount} Advance Row(s) Flagged for Manual Review)`
                : `Import & Global Advance Summary${summary?.fileName ? `: ${summary.fileName}` : ''}`}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              {hasFailures
                ? 'Due records were saved safely. Run any pending Global Advance SQL update in Settings & SQL if needed, then click Retry Failed Advances below without re-importing records.'
                : 'All imported records and eligible Global Client Advances have been processed cleanly across Invoice Dues and Cart Due.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {failedRows.length > 0 && (
            <button
              type="button"
              disabled={retrying}
              onClick={onRetryFailed}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
              <span>{retrying ? 'Retrying Advances...' : `Retry Failed Advances (${failedRows.length})`}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            title="Dismiss summary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Records Imported</div>
            <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">{summary.recordsImported}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Advances Created</div>
            <div className="font-mono font-bold text-emerald-600 mt-0.5">{summary.advanceCreatedCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Advances Failed</div>
            <div className={`font-mono font-bold mt-0.5 ${summary.advanceFailedCount > 0 ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
              {summary.advanceFailedCount}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Advance Received</div>
            <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCurrency(summary.totalAdvanceReceived)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Total Allocated</div>
            <div className="font-mono font-bold text-emerald-600 mt-0.5">
              {formatCurrency(summary.totalAdvanceAllocated)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Invoice Dues Deducted</div>
            <div className="font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5">
              {formatCurrency(summary.invoiceDuesDeducted)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Cart Due Deducted</div>
            <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
              {formatCurrency(summary.cartDueDeducted)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Available Credit</div>
            <div className="font-mono font-bold text-amber-600 mt-0.5">
              {formatCurrency(summary.availableAdvanceCredit)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Duplicates Skipped</div>
            <div className="font-mono font-bold text-slate-600 dark:text-slate-300 mt-0.5">
              {summary.duplicateAdvancesSkipped}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Failed Allocations</div>
            <div className={`font-mono font-bold mt-0.5 ${summary.failedAllocationsCount > 0 ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
              {summary.failedAllocationsCount}
            </div>
          </div>
        </div>
      )}

      {failedRows.length > 0 && (
        <div className="rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/70 overflow-hidden">
          <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/70 font-bold text-[11px] text-rose-800 dark:text-rose-300">
            Pending Failed Advance Rows ({failedRows.length}) — Ready for Safe Retry
          </div>
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
            {failedRows.map((item, idx) => (
              <div key={`${item.row.idempotencyKey}-${idx}`} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    Row {item.row.rowIndex} · Client {item.row.clientId || 'MISSING'}
                  </span>{' '}
                  <span className="text-slate-600 dark:text-slate-400">({item.row.clientName})</span> ·{' '}
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {formatCurrency(item.row.advanceAmount)}
                  </span>
                </div>
                <div className="text-rose-600 dark:text-rose-400 font-mono text-[10px]">{item.error}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
