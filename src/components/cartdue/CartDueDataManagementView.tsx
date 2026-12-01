import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Trash2,
  ClipboardPaste,
  History,
  X,
} from 'lucide-react';
import { useCartDue } from '../../context/CartDueContext';
import {
  parseCartDueSpreadsheet,
  validateCartDueRows,
  downloadSampleCartDueTemplate,
  CartDueColumnMapping,
  ValidatedCartDueRow,
} from '../../services/cartDueImportService';
import { CartDueDuplicateResolution } from '../../types';
import { formatINR, formatDate, exportToCSV } from '../../utils/formatters';

export const CartDueDataManagementView: React.FC = () => {
  const {
    records,
    importBatches,
    importErrors,
    cartNgos,
    checkDuplicates,
    commitImport,
    deleteSelectedRecords,
    deleteImportBatch,
    deleteAllCartDueData,
  } = useCartDue();

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Import Wizard State
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<CartDueColumnMapping>({
    sr_no: '',
    client_name: '',
    provider_name: '',
    record_date: '',
    extension_amount: '',
    client_id: '',
  });
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  // Validation & Duplicate Resolution Modal State
  const [validatedRows, setValidatedRows] = useState<ValidatedCartDueRow[] | null>(null);
  const [duplicates, setDuplicates] = useState<CartDueDuplicateResolution[]>([]);
  const [uniqueToInsert, setUniqueToInsert] = useState<ValidatedCartDueRow['data'][]>([]);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);

  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Manage & Delete Records State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [preserveAudit, setPreserveAudit] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setFileName(file.name);
    setFileSize(file.size);

    const buffer = await file.arrayBuffer();
    const parsed = parseCartDueSpreadsheet(buffer);
    setHeaders(parsed.headers);
    setRawRows(parsed.rawRows);
    setMapping({
      sr_no: parsed.detectedMapping.sr_no || '',
      client_name: parsed.detectedMapping.client_name || '',
      provider_name: parsed.detectedMapping.provider_name || '',
      record_date: parsed.detectedMapping.record_date || '',
      extension_amount: parsed.detectedMapping.extension_amount || '',
      client_id: parsed.detectedMapping.client_id || '',
    });
    setValidatedRows(null);
  };

  const handleParsePaste = () => {
    if (!pasteText.trim()) return;
    setFeedback(null);
    setFileName(`Pasted_Cart_Due_${new Date().toISOString().slice(0, 10)}.tsv`);
    setFileSize(pasteText.length);
    const parsed = parseCartDueSpreadsheet(pasteText);
    setHeaders(parsed.headers);
    setRawRows(parsed.rawRows);
    setMapping({
      sr_no: parsed.detectedMapping.sr_no || '',
      client_name: parsed.detectedMapping.client_name || '',
      provider_name: parsed.detectedMapping.provider_name || '',
      record_date: parsed.detectedMapping.record_date || '',
      extension_amount: parsed.detectedMapping.extension_amount || '',
      client_id: parsed.detectedMapping.client_id || '',
    });
    setPasteOpen(false);
    setValidatedRows(null);
  };

  const handleRunValidation = () => {
    setFeedback(null);
    const results = validateCartDueRows(rawRows, mapping, cartNgos);
    setValidatedRows(results);

    const validData = results.filter(r => r.isValid).map(r => r.data);
    if (validData.length === 0) {
      setFeedback({
        type: 'error',
        message: 'No valid rows found. Check column mappings (Client id, Client, Extension).',
      });
      return;
    }

    const { duplicates: dupList, uniqueRecords } = checkDuplicates(validData);
    setUniqueToInsert(uniqueRecords);

    if (dupList.length > 0) {
      setDuplicates(dupList);
      setShowDuplicateModal(true);
    } else {
      executeCommit(uniqueRecords, [], results, 0);
    }
  };

  const executeCommit = async (
    toInsert: ValidatedCartDueRow['data'][],
    dups: CartDueDuplicateResolution[],
    allValidated: ValidatedCartDueRow[],
    skippedFromChoice: number
  ) => {
    setImporting(true);
    const toUpdate = dups
      .filter(d => d.action === 'update')
      .map(d => ({
        id: d.existing.id,
        data: {
          sr_no: d.incoming.sr_no,
          client_name: d.incoming.client_name,
          provider_name: d.incoming.provider_name,
          original_amount: d.incoming.original_amount,
        },
      }));

    const skippedCount = dups.filter(d => d.action === 'skip').length + skippedFromChoice;
    const invalidRows = allValidated
      .filter(r => !r.isValid)
      .map(r => ({
        rowIndex: r.rowIndex,
        clientId: r.data.client_id || undefined,
        rawRow: r.rawRow,
        error: r.errors.join('; '),
      }));

    const res = await commitImport(toInsert, toUpdate, invalidRows, {
      fileName: fileName || 'cart_due_import.xlsx',
      fileSize,
      totalRows: allValidated.length,
      skippedCount,
    });
    setImporting(false);
    setShowDuplicateModal(false);

    if (res.success) {
      setFeedback({
        type: 'success',
        message: `Imported ${toInsert.length} new Cart Due record(s), updated ${toUpdate.length}, skipped ${skippedCount}, validation errors logged: ${invalidRows.length}. Persisted to Supabase.`,
      });
      setRawRows([]);
      setValidatedRows(null);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Import commit failed.' });
    }
  };

  const handleToggleSelectAll = () => {
    if (selectedIds.size === records.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(records.map(r => r.id)));
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    setDeleting(true);
    const res = await deleteSelectedRecords(Array.from(selectedIds));
    setDeleting(false);
    if (res.success) {
      setSelectedIds(new Set());
      setFeedback({ type: 'success', message: `Deleted ${selectedIds.size} Cart Due record(s).` });
    } else {
      setFeedback({ type: 'error', message: res.error || 'Delete failed.' });
    }
  };

  const handleDeleteAll = async () => {
    if (deleteConfirmText.trim() !== 'DELETE CART DUE') return;
    setDeleting(true);
    const res = await deleteAllCartDueData(preserveAudit);
    setDeleting(false);
    setDeleteAllOpen(false);
    setDeleteConfirmText('');
    if (res.success) {
      setFeedback({
        type: 'success',
        message: 'Cleared Cart Due data cleanly. Regular Invoice Dues and My Tasks remain completely untouched.',
      });
    } else {
      setFeedback({ type: 'error', message: res.error || 'Delete all failed.' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cart Due Data Management &amp; Excel Importer
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload <span className="font-mono">cart due auto format.xlsx</span> · Maps{' '}
            <strong className="text-slate-700 dark:text-slate-200">Extension</strong> to Cart Outstanding Amount &amp;{' '}
            <strong className="text-slate-700 dark:text-slate-200">Client id</strong> as TEXT
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={downloadSampleCartDueTemplate}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Sample Format</span>
          </button>

          <button
            onClick={() =>
              exportToCSV(
                records.map(r => ({
                  'Sr.No': r.sr_no || '',
                  Client: r.client_name,
                  Provider: r.provider_name,
                  Date: r.record_date,
                  Extension: r.original_amount,
                  'Client id': r.client_id,
                  'Paid Amount': r.paid_amount,
                  'Remaining Due': r.remaining_amount,
                  Status: r.status,
                  Category: r.client_type,
                })),
                'cart_due_records_export'
              )
            }
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Upload Dropzone & Paste Card */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Import cart due auto format (.xlsx, .xls, .csv)
            </h2>
            <p className="text-xs text-slate-500">
              Expected columns: Sr.No, Client, Provider, Date, Extension (Due Amount), Client id
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPasteOpen(!pasteOpen)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste Tabular Data</span>
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Select Excel / CSV File</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>
        </div>

        {pasteOpen && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
            <textarea
              rows={4}
              value={pasteText}
              onChange={e => setPasteText(e.target.value)}
              placeholder="Paste rows copied directly from Excel (including header row: Sr.No, Client, Provider, Date, Extension, Client id)..."
              className="w-full p-2.5 text-xs font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPasteOpen(false)}
                className="px-3 py-1 text-xs text-slate-500"
              >
                Cancel
              </button>
              <button
                onClick={handleParsePaste}
                className="px-3 py-1 text-xs font-semibold text-white bg-indigo-600 rounded-lg"
              >
                Parse Pasted Rows
              </button>
            </div>
          </div>
        )}

        {/* Column Mapping & Validation Preview */}
        {rawRows.length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                File: <span className="font-mono">{fileName}</span> · {rawRows.length} rows detected
              </div>
              <button
                onClick={handleRunValidation}
                disabled={importing}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg"
              >
                {importing ? 'Importing to Supabase...' : 'Validate & Check Duplicates'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {(
                [
                  { key: 'sr_no', label: 'Sr.No' },
                  { key: 'client_name', label: 'Client *' },
                  { key: 'provider_name', label: 'Provider *' },
                  { key: 'record_date', label: 'Date *' },
                  { key: 'extension_amount', label: 'Extension (Due ₹) *' },
                  { key: 'client_id', label: 'Client id (TEXT) *' },
                ] as { key: keyof CartDueColumnMapping; label: string }[]
              ).map(field => (
                <div key={field.key}>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    {field.label}
                  </label>
                  <select
                    value={mapping[field.key]}
                    onChange={e =>
                      setMapping(prev => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="">-- Unmapped --</option>
                    {headers.map(h => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {validatedRows && validatedRows.some(r => !r.isValid) && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs">
                <div className="font-bold text-amber-800 dark:text-amber-300 mb-1">
                  Row Validation Notices ({validatedRows.filter(r => !r.isValid).length} invalid rows will be logged to cart_due_import_errors)
                </div>
                {validatedRows
                  .filter(r => !r.isValid)
                  .slice(0, 5)
                  .map(r => (
                    <div key={r.rowIndex} className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
                      Row {r.rowIndex}: {r.errors.join(', ')}
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Record Bulk Selection & Safe Deletion Controls */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
            <FileSpreadsheet className="w-4 h-4 text-indigo-500" />
            <span>Cart Due Records Management ({records.length})</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 && (
              <button
                onClick={handleDeleteSelected}
                disabled={deleting}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected ({selectedIds.size})</span>
              </button>
            )}

            <button
              onClick={() => setDeleteAllOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 hover:bg-red-100 rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete All Cart Due Data</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 px-3 w-8">
                  <input
                    type="checkbox"
                    checked={records.length > 0 && selectedIds.size === records.length}
                    onChange={handleToggleSelectAll}
                  />
                </th>
                <th className="py-2 px-3">Client ID</th>
                <th className="py-2 px-3">Client</th>
                <th className="py-2 px-3">Provider</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3 text-right">Extension</th>
                <th className="py-2 px-3 text-right">Remaining</th>
                <th className="py-2 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-400">
                    No Cart Due records stored.
                  </td>
                </tr>
              ) : (
                records.slice(0, 100).map(r => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(r.id)}
                        onChange={() => {
                          setSelectedIds(prev => {
                            const next = new Set(prev);
                            if (next.has(r.id)) next.delete(r.id);
                            else next.add(r.id);
                            return next;
                          });
                        }}
                      />
                    </td>
                    <td className="py-2 px-3 font-mono">{r.client_id}</td>
                    <td className="py-2 px-3 font-medium">{r.client_name}</td>
                    <td className="py-2 px-3">{r.provider_name}</td>
                    <td className="py-2 px-3 font-mono">{formatDate(r.record_date)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatINR(r.original_amount)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-red-600">
                      {formatINR(r.remaining_amount)}
                    </td>
                    <td className="py-2 px-3">{r.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Import History & Validation Error Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <History className="w-4 h-4 text-blue-500" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Cart Due Import Batches ({importBatches.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {importBatches.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No imports yet.</div>
            ) : (
              importBatches.map(b => (
                <div key={b.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {b.file_name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {formatDate(b.created_at)} · Imported: {b.imported_rows} · Updated:{' '}
                      {b.updated_rows} · Skipped: {b.skipped_rows}
                    </div>
                  </div>
                  <button
                    onClick={() => deleteImportBatch(b.id)}
                    title="Delete this import batch and its unallocated records"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Import Error Log ({importErrors.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {importErrors.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No import errors logged.</div>
            ) : (
              importErrors.slice(0, 30).map(err => (
                <div key={err.id} className="p-3 text-xs">
                  <div className="font-mono text-amber-600 dark:text-amber-400 font-semibold">
                    Row #{err.row_index} {err.client_id ? `· Client ID: ${err.client_id}` : ''}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    {err.error_message}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Duplicate Skip / Update Preview Modal */}
      {showDuplicateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Duplicate Cart Due Records Detected ({duplicates.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Matched by Client ID + Record Date + Provider · Choose Skip or Update per record
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    setDuplicates(prev => prev.map(d => ({ ...d, action: 'skip' })))
                  }
                  className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 rounded"
                >
                  Skip All
                </button>
                <button
                  onClick={() =>
                    setDuplicates(prev => prev.map(d => ({ ...d, action: 'update' })))
                  }
                  className="px-2.5 py-1 text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded"
                >
                  Update All
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 divide-y divide-slate-100 dark:divide-slate-800">
              {duplicates.map((dup, idx) => (
                <div key={idx} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {dup.incoming.client_name}{' '}
                      <span className="font-mono text-slate-500">(ID: {dup.incoming.client_id})</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {dup.incoming.record_date} · {dup.incoming.provider_name} · Existing Ext:{' '}
                      {formatINR(dup.existing.original_amount)} → New Ext:{' '}
                      <strong className="text-blue-600">{formatINR(dup.incoming.original_amount)}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        setDuplicates(prev =>
                          prev.map((item, i) => (i === idx ? { ...item, action: 'skip' } : item))
                        )
                      }
                      className={`px-3 py-1 rounded-md text-xs font-semibold border ${
                        dup.action === 'skip'
                          ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      Skip
                    </button>
                    <button
                      onClick={() =>
                        setDuplicates(prev =>
                          prev.map((item, i) => (i === idx ? { ...item, action: 'update' } : item))
                        )
                      }
                      className={`px-3 py-1 rounded-md text-xs font-semibold border ${
                        dup.action === 'update'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      Update
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500">
                Also inserting <strong>{uniqueToInsert.length}</strong> new unique records
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowDuplicateModal(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  onClick={() =>
                    validatedRows && executeCommit(uniqueToInsert, duplicates, validatedRows, 0)
                  }
                  disabled={importing}
                  className="px-4 py-2 font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg"
                >
                  {importing ? 'Importing...' : 'Confirm Import to Supabase'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Cart Due Confirmation Modal */}
      {deleteAllOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-red-200 dark:border-red-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-red-600 dark:text-red-400">
                Delete All Cart Due Data
              </h3>
              <button onClick={() => setDeleteAllOpen(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                This clears Cart Due records, follow-ups, and reminders in Supabase. Your Invoice Dues, NGO Master, and My Tasks remain completely untouched.
              </p>

              <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={preserveAudit}
                  onChange={e => setPreserveAudit(e.target.checked)}
                />
                <span>Preserve Cart Due payment &amp; import audit history</span>
              </label>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Type <strong className="font-mono text-red-600">DELETE CART DUE</strong> to confirm:
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={e => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE CART DUE"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  onClick={() => setDeleteAllOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteAll}
                  disabled={deleteConfirmText.trim() !== 'DELETE CART DUE' || deleting}
                  className="px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-lg"
                >
                  {deleting ? 'Clearing...' : 'Confirm Wipe Cart Due'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
