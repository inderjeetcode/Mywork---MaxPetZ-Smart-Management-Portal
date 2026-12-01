import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ArrowRight,
  ShieldCheck,
  Building2,
  User,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useFollowUp } from '../../context/FollowUpContext';
import { useDues } from '../../context/DuesContext';
import { CartDueImportRow, ClientCategory } from '../../types';

interface CartDueImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CartDueImportModal: React.FC<CartDueImportModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { importCartDueRows, followups } = useFollowUp();
  const { invoices, ngos } = useDues();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [parsedRows, setParsedRows] = useState<CartDueImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [duplicateAction, setDuplicateAction] = useState<'skip' | 'update'>('update');
  const [isProcessing, setIsProcessing] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    imported: number;
    updated: number;
    skipped: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  if (!isOpen) return null;

  // Build active NGO map
  const activeNgoMap = new Map<string, boolean>();
  ngos.forEach(n => {
    if (n.status === 'ACTIVE' && n.client_id) {
      activeNgoMap.set(n.client_id.trim().toUpperCase(), true);
    }
  });

  // Build invoice client map for auto-matching
  const invoiceClientMap = new Map<
    string,
    { outstanding: number; clinic: string; count: number }
  >();
  invoices.forEach(inv => {
    if (inv.client_id) {
      const key = inv.client_id.trim().toUpperCase();
      const curr = invoiceClientMap.get(key) || { outstanding: 0, clinic: inv.clinic_name, count: 0 };
      curr.outstanding += Number(inv.balance) || 0;
      curr.count += 1;
      if (inv.clinic_name) curr.clinic = inv.clinic_name;
      invoiceClientMap.set(key, curr);
    }
  });

  // Existing follow-up client IDs
  const existingFollowUpIds = new Set<string>(
    followups.map(f => f.client_id.trim().toUpperCase())
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setFileSize(file.size);
    setErrorMessage('');
    setImportSummary(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, {
        type: 'array',
        cellDates: true,
        raw: false, // Ensures numbers like 00123 are read as text strings
      });

      const firstSheet = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheet];
      const json: Record<string, any>[] = XLSX.utils.sheet_to_json(worksheet, {
        raw: false,
        defval: '',
      });

      if (json.length === 0) {
        setErrorMessage('File is empty or contains no readable rows.');
        return;
      }

      // Map rows with fuzzy header match
      const mapped: CartDueImportRow[] = json.map(row => {
        // Find key variations
        const getVal = (possibleHeaders: string[]) => {
          for (const key of Object.keys(row)) {
            const clean = key.toLowerCase().replace(/[^a-z0-9]/g, '');
            for (const target of possibleHeaders) {
              if (clean.includes(target.toLowerCase().replace(/[^a-z0-9]/g, ''))) {
                return String(row[key]).trim();
              }
            }
          }
          return '';
        };

        const rawClientId = getVal(['client id', 'clientid', 'id']);
        const clientName = getVal(['client', 'client name', 'patient']) || 'Unknown Client';
        const providerName = getVal(['provider', 'staff', 'doctor', 'user']) || 'General Staff';
        const dateVal = getVal(['date', 'followup date', 'due date']) || new Date().toISOString().split('T')[0];
        const extension = getVal(['extension', 'ext', 'branch']) || '';
        const srNo = getVal(['sr no', 'srno', 'sno', 'no']);

        const normId = rawClientId.toUpperCase();
        const clientMatch = invoiceClientMap.get(normId);
        const isNgo = activeNgoMap.has(normId);

        return {
          sr_no: srNo,
          client_name: clientName,
          provider_name: providerName,
          source_date: dateVal,
          extension: extension || undefined,
          client_id: rawClientId,
          is_existing_client: !!clientMatch,
          matched_invoices_count: clientMatch?.count || 0,
          matched_outstanding: clientMatch?.outstanding || 0,
          matched_clinic: clientMatch?.clinic || 'MaxPetZ Main Hospital',
          client_category: isNgo ? 'NGO' : 'NON_NGO',
        };
      });

      setParsedRows(mapped);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Error reading spreadsheet.');
    }
  };

  const handleRunImport = async () => {
    if (parsedRows.length === 0) return;

    setIsProcessing(true);
    setErrorMessage('');

    try {
      const res = await importCartDueRows(parsedRows, duplicateAction);
      setImportSummary(res);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to import records.');
    } finally {
      setIsProcessing(false);
    }
  };

  const duplicateCount = parsedRows.filter(r =>
    existingFollowUpIds.has(r.client_id.trim().toUpperCase())
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Import Cart Due Auto Format
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Bulk import from cart due auto format.xlsx (Sr.No, Client, Provider, Date, Extension, Client id)
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMessage && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Import Complete Success Screen */}
          {importSummary ? (
            <div className="p-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Cart Due Import Completed!
              </h3>
              <div className="grid grid-cols-3 gap-3 max-w-md mx-auto pt-2">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-base font-bold text-emerald-600 font-mono">
                    {importSummary.imported}
                  </div>
                  <div className="text-[11px] text-slate-500">New Follow-ups</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-base font-bold text-blue-600 font-mono">
                    {importSummary.updated}
                  </div>
                  <div className="text-[11px] text-slate-500">Updated Records</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-base font-bold text-slate-600 font-mono">
                    {importSummary.skipped}
                  </div>
                  <div className="text-[11px] text-slate-500">Skipped Records</div>
                </div>
              </div>
              <div className="pt-4">
                <button
                  onClick={onClose}
                  className="px-6 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs"
                >
                  Go to Call Due Dashboard
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* File Upload Zone */}
              {parsedRows.length === 0 ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 rounded-2xl p-8 text-center cursor-pointer bg-slate-50/50 dark:bg-slate-800/30 transition-all group"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-3 group-hover:scale-110 transition-transform">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Click or drag & drop <span className="font-mono text-blue-600">cart due auto format.xlsx</span>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Supports .xlsx, .xls and .csv files. Client id is stored as text preserving leading zeros.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* File Metadata Info */}
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900">
                    <div className="flex items-center gap-3">
                      <FileSpreadsheet className="w-6 h-6 text-blue-600 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{fileName}</div>
                        <div className="text-[11px] text-slate-500">
                          {parsedRows.length} rows parsed · {(fileSize / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setParsedRows([])}
                      className="text-xs text-blue-600 hover:underline"
                    >
                      Change file
                    </button>
                  </div>

                  {/* Duplicate Handling Prompt (User Clarification Fulfillment) */}
                  <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Duplicate Resolution Policy ({duplicateCount} existing follow-up clients detected)</span>
                    </div>
                    <p className="text-[11px] text-amber-800 dark:text-amber-300">
                      How would you like to handle repeated or existing follow-up records found in this file?
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer">
                        <input
                          type="radio"
                          name="duplicateAction"
                          value="update"
                          checked={duplicateAction === 'update'}
                          onChange={() => setDuplicateAction('update')}
                          className="mt-0.5 text-blue-600"
                        />
                        <div>
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Update Existing Follow-ups (Recommended)
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Refresh provider, extension & date without erasing communication notes.
                          </div>
                        </div>
                      </label>

                      <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer">
                        <input
                          type="radio"
                          name="duplicateAction"
                          value="skip"
                          checked={duplicateAction === 'skip'}
                          onChange={() => setDuplicateAction('skip')}
                          className="mt-0.5 text-blue-600"
                        />
                        <div>
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Skip Duplicates
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Keep existing follow-ups unchanged and only import new clients.
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Preview Table */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                      <span>Preview Parsed Records (First 5 of {parsedRows.length})</span>
                      <span className="text-[11px] text-slate-400">Normalized Client ID with leading zeroes</span>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                          <tr>
                            <th className="py-2 px-3">Client ID</th>
                            <th className="py-2 px-3">Client Name</th>
                            <th className="py-2 px-3">Category</th>
                            <th className="py-2 px-3">Provider</th>
                            <th className="py-2 px-3">Extension</th>
                            <th className="py-2 px-3">Existing Match</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {parsedRows.slice(0, 5).map((row, idx) => (
                            <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="py-1.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {row.client_id || '—'}
                              </td>
                              <td className="py-1.5 px-3 font-medium text-slate-800 dark:text-slate-200">
                                {row.client_name}
                              </td>
                              <td className="py-1.5 px-3">
                                <span
                                  className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                                    row.client_category === 'NGO'
                                      ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                                      : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                                  }`}
                                >
                                  {row.client_category}
                                </span>
                              </td>
                              <td className="py-1.5 px-3 text-slate-600 dark:text-slate-400">
                                {row.provider_name}
                              </td>
                              <td className="py-1.5 px-3 font-mono text-slate-500">
                                {row.extension || '—'}
                              </td>
                              <td className="py-1.5 px-3">
                                {row.is_existing_client ? (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-medium">
                                    Matched ({row.matched_invoices_count} inv)
                                  </span>
                                ) : (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                    New Client
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!importSummary && parsedRows.length > 0 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <div className="text-xs text-slate-500">
              Total {parsedRows.length} records ready to import
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isProcessing}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRunImport}
                disabled={isProcessing}
                className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs flex items-center gap-2"
              >
                {isProcessing ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Processing Import...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm & Import Records</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
