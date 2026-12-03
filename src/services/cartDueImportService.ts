import * as XLSX from 'xlsx';
import { CartDueRecord, CartDueDuplicateResolution, StagedImportAdvanceRow } from '../types';
import { isValidClientId, preserveTrimmedClientId } from './globalAdvanceEngine';

export const CART_DUE_TEMPLATE_COLUMNS = [
  'Date',
  'Clientid',
  'Client',
  'User',
  'Clinic Name',
  'Invoice Amount',
  'Advance Amount',
  'Advance Date',
  'Advance Reference',
  'Advance Notes',
] as const;

export interface CartDueParsedRow {
  raw: Record<string, unknown>;
  parsed?: Omit<CartDueRecord, 'id'>;
  stagedAdvance?: StagedImportAdvanceRow | null;
  isValid: boolean;
  errors: string[];
}

export interface CartDueImportParseResult {
  fileName: string;
  fileSize: number;
  totalRows: number;
  validRows: Omit<CartDueRecord, 'id'>[];
  stagedAdvances: StagedImportAdvanceRow[];
  invalidRows: { rowIndex: number; raw: Record<string, unknown>; error: string }[];
  detectedColumns: string[];
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Strictly parses and validates Excel/CSV dates into YYYY-MM-DD, returning null if missing or invalid.
 */
export function parseAndValidateExcelDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;

  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    if (value.getUTCHours() === 0 && value.getUTCMinutes() === 0 && value.getUTCSeconds() === 0) {
      return value.toISOString().split('T')[0];
    }
    return formatYmd(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0 || value > 2958465) return null;
    const date = new Date(Math.round((value - 25569) * 86400 * 1000));
    if (!isNaN(date.getTime())) {
      return date.toISOString().split('T')[0];
    }
    return null;
  }

  const str = String(value).trim();
  if (!str) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    return isValidCalendarDate(y, m, d) ? formatYmd(y, m, d) : null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10);
    let y = parseInt(dmyMatch[3], 10);
    if (dmyMatch[3].length === 2) y += 2000;
    return isValidCalendarDate(y, m, d) ? formatYmd(y, m, d) : null;
  }

  // Text month formats like "14 Oct 2026" or "Oct 14, 2026"
  if (/[a-zA-Z]{3}/.test(str) && /\d/.test(str)) {
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return formatYmd(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
    }
  }

  return null;
}

/**
 * Normalizes Excel dates that could be serial numbers or string dates (non-null wrapper)
 */
export function normalizeExcelDate(value: unknown): string {
  return parseAndValidateExcelDate(value) || new Date().toISOString().split('T')[0];
}

/**
 * Strictly parses numeric currency values, rejecting malformed non-numeric text.
 */
export function parseStrictCurrencyAmount(value: unknown): { valid: boolean; value: number } {
  if (value === null || value === undefined || value === '') {
    return { valid: true, value: 0 };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { valid: false, value: 0 };
    return { valid: true, value: Math.round(value * 100) / 100 };
  }
  const cleaned = String(value)
    .replace(/[₹$€£,\s]/g, '')
    .trim();
  if (!cleaned) return { valid: true, value: 0 };
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { valid: false, value: 0 };
  }
  const num = parseFloat(cleaned);
  if (!Number.isFinite(num)) return { valid: false, value: 0 };
  return { valid: true, value: Math.round(num * 100) / 100 };
}

/**
 * Parses numeric currency values cleanly
 */
export function parseCurrencyAmount(value: unknown): number {
  return parseStrictCurrencyAmount(value).value;
}

/**
 * Normalizes raw row data into CartDueRecord + optional StagedImportAdvanceRow.
 * Supports the exact 10-column Cart Due template:
 * Date | Clientid | Client | User | Clinic Name | Invoice Amount | Advance Amount | Advance Date | Advance Reference | Advance Notes
 */
export function normalizeCartDueRow(
  row: Record<string, unknown>,
  index: number,
  parseSessionNonce?: string
): { record?: Omit<CartDueRecord, 'id'>; stagedAdvance?: StagedImportAdvanceRow | null; error?: string } {
  const keys = Object.keys(row);

  const findKey = (candidates: string[]) => {
    for (const candidate of candidates) {
      const target = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
      const matched = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === target);
      if (matched) return matched;
    }
    return undefined;
  };

  const dateKey = findKey(['date', 'recorddate', 'record_date', 'invoicedate']);
  const clientIdKey = findKey(['clientid', 'client id', 'client_id', 'custid', 'id']);
  const clientKey = findKey(['client', 'clientname', 'client_name', 'patient', 'owner']);
  const userKey = findKey(['user', 'username', 'user_name', 'provider', 'providername', 'provider_name', 'doctor', 'vet', 'staff']);
  const clinicKey = findKey(['clinicname', 'clinic_name', 'clinic', 'branch', 'hospital', 'center', 'centre']);
  const amountKey = findKey(['invoiceamount', 'invoice_amount', 'extension', 'outstanding', 'dueamount', 'amount', 'cartdue', 'balance', 'ext']);

  // Legacy optional columns (only mapped if present in historical files)
  const srNoKey = findKey(['srno', 'sr.no', 'sr_no', 'sno', 's.no', 'serialno']);

  const advAmountKey = findKey(['advanceamount', 'advance', 'advamount', 'prepaidamount', 'advancereceived', 'advancecredit']);
  const advDateKey = findKey(['advancedate', 'advdate', 'advancereceiveddate']);
  const advRefKey = findKey(['advancereference', 'advanceref', 'advreference', 'advref', 'advancetxnid']);
  const advNotesKey = findKey(['advancenotes', 'advnotes', 'advancenote', 'advanceremarks']);

  const clientName = clientKey && row[clientKey] !== undefined ? String(row[clientKey]).trim() : '';
  if (!clientName) {
    return { error: `Row ${index + 1}: Missing Client Name` };
  }

  const rawDate = dateKey ? row[dateKey] : undefined;
  const parsedDate = parseAndValidateExcelDate(rawDate);
  if (!parsedDate) {
    return { error: `Row ${index + 1}: Invalid or missing Date (${rawDate ?? 'blank'}) for Client "${clientName}"` };
  }

  const clientId = clientIdKey && row[clientIdKey] !== undefined ? preserveTrimmedClientId(String(row[clientIdKey])) : '';
  const providerName = userKey && row[userKey] && String(row[userKey]).trim() ? String(row[userKey]).trim() : 'General User';
  const rawClinicName = clinicKey && row[clinicKey] !== undefined ? String(row[clinicKey]).trim() : '';
  if (!rawClinicName) {
    return { error: `Row ${index + 1}: Missing mandatory Clinic Name for Client "${clientName}"` };
  }
  const clinicName = rawClinicName;

  const rawInvoiceAmount = amountKey ? row[amountKey] : 0;
  const parsedInvoiceAmt = parseStrictCurrencyAmount(rawInvoiceAmount);
  if (!parsedInvoiceAmt.valid || parsedInvoiceAmt.value < 0) {
    return { error: `Row ${index + 1}: Invalid Invoice Amount (${rawInvoiceAmount}) for Client "${clientName}"` };
  }
  const outstandingAmount = parsedInvoiceAmt.value;

  const rawAdvAmount = advAmountKey ? row[advAmountKey] : 0;
  const parsedAdvAmt = parseStrictCurrencyAmount(rawAdvAmount);
  if (!parsedAdvAmt.valid || parsedAdvAmt.value < 0) {
    return { error: `Row ${index + 1}: Invalid Advance Amount (${rawAdvAmount}) for Client "${clientName}"` };
  }
  const advanceAmount = parsedAdvAmt.value;

  if (outstandingAmount <= 0 && advanceAmount <= 0) {
    return { error: `Row ${index + 1}: Both Invoice Amount and Advance Amount are 0 for Client "${clientName}"` };
  }

  if (advanceAmount > 0 && !isValidClientId(clientId)) {
    return {
      error: `Row ${index + 1}: Valid Clientid is mandatory when Advance Amount > 0 (got "${clientId || 'blank'}") for Client "${clientName}"`,
    };
  }

  const rawAdvDate = advDateKey ? row[advDateKey] : undefined;
  const hasAdvDate = rawAdvDate !== null && rawAdvDate !== undefined && String(rawAdvDate).trim() !== '';
  let advanceDate = parsedDate;
  if (hasAdvDate) {
    const validatedAdvDate = parseAndValidateExcelDate(rawAdvDate);
    if (!validatedAdvDate) {
      return { error: `Row ${index + 1}: Invalid Advance Date (${rawAdvDate}) for Client "${clientName}"` };
    }
    advanceDate = validatedAdvDate;
  }

  const advanceRef = advRefKey && row[advRefKey] ? String(row[advRefKey]).trim() : '';
  const advanceNotes = advNotesKey && row[advNotesKey] ? String(row[advNotesKey]).trim() : '';
  const srNo = srNoKey && row[srNoKey] !== undefined && String(row[srNoKey]).trim() !== ''
    ? String(row[srNoKey]).trim()
    : index + 1;

  const sessionToken = parseSessionNonce || crypto.randomUUID().slice(0, 8);
  const idemScope = advanceRef
    ? `REF:${advanceRef.toUpperCase()}`
    : `BATCH:${sessionToken}:ROW${index + 1}`;

  const stagedAdvance: StagedImportAdvanceRow | null =
    advanceAmount > 0
      ? {
          rowIndex: index + 1,
          clientId,
          clientName,
          advanceAmount,
          advanceDate,
          paymentMode: 'UPI',
          referenceNo: advanceRef,
          notes: advanceNotes || `Imported via Cart Due sheet (${providerName})`,
          sourceModule: 'CART_DUE',
          idempotencyKey: `imp:CART:${clientId}:${idemScope}:${advanceDate}:${advanceAmount.toFixed(2)}`,
        }
      : null;

  const record: Omit<CartDueRecord, 'id'> = {
    sr_no: srNo,
    client_id: clientId,
    client_name: clientName,
    provider_name: providerName,
    clinic_name: clinicName,
    record_date: parsedDate,
    original_amount: outstandingAmount,
    paid_amount: 0,
    remaining_amount: outstandingAmount,
    status: 'Unpaid',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  return { record, stagedAdvance };
}

/**
 * Parses an ArrayBuffer into structured Cart Due records and staged Global Client Advances.
 */
export function parseCartDueArrayBuffer(
  buffer: ArrayBuffer,
  fileName = 'upload.xlsx',
  fileSize = 0
): CartDueImportParseResult {
  const isCsv = fileName.toLowerCase().endsWith('.csv');
  const workbook = isCsv
    ? XLSX.read(buffer, { type: 'array', raw: true })
    : XLSX.read(buffer, { type: 'array', cellDates: true });

  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
  if (!isCsv) {
    const formattedRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '', raw: false });
    rawRows.forEach((row, idx) => {
      const fmtRow = formattedRows[idx];
      if (!fmtRow) return;
      for (const k of Object.keys(row)) {
        const cleanK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (
          ['clientid', 'client_id', 'custid', 'id', 'advancereference', 'advanceref', 'advreference', 'advref'].includes(
            cleanK
          )
        ) {
          if (typeof row[k] === 'number' && fmtRow[k] !== undefined && String(fmtRow[k]).trim() !== '') {
            row[k] = String(fmtRow[k]);
          }
        }
      }
    });
  }

  const headerRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: '' });
  const headerList = Array.isArray(headerRows[0])
    ? headerRows[0].map(h => String(h ?? '').trim()).filter(Boolean)
    : [];

  const validRows: Omit<CartDueRecord, 'id'>[] = [];
  const stagedAdvances: StagedImportAdvanceRow[] = [];
  const invalidRows: { rowIndex: number; raw: Record<string, unknown>; error: string }[] = [];

  const detectedColumns =
    headerList.length > 0 ? headerList : rawRows.length > 0 ? Object.keys(rawRows[0]) : [];

  if (detectedColumns.length > 0) {
    const cleanCols = new Set(detectedColumns.map(c => c.toLowerCase().replace(/[^a-z0-9]/g, '')));
    const hasDate = ['date', 'recorddate', 'record_date', 'invoicedate'].some(k => cleanCols.has(k.replace(/[^a-z0-9]/g, '')));
    const hasClient = ['client', 'clientname', 'client_name', 'patient', 'owner'].some(k => cleanCols.has(k.replace(/[^a-z0-9]/g, '')));
    const hasClinic = ['clinicname', 'clinic_name', 'clinic', 'branch', 'hospital', 'center', 'centre'].some(k => cleanCols.has(k.replace(/[^a-z0-9]/g, '')));
    const hasAmount = ['invoiceamount', 'invoice_amount', 'extension', 'outstanding', 'dueamount', 'amount', 'cartdue', 'balance', 'ext'].some(k => cleanCols.has(k.replace(/[^a-z0-9]/g, '')));

    if (!hasDate || !hasClient || !hasClinic || !hasAmount) {
      const missing: string[] = [];
      if (!hasDate) missing.push('Date');
      if (!hasClient) missing.push('Client');
      if (!hasClinic) missing.push('Clinic Name');
      if (!hasAmount) missing.push('Invoice Amount');
      invalidRows.push({
        rowIndex: 1,
        raw: Object.fromEntries(detectedColumns.map((col, i) => [`col_${i + 1}`, col])),
        error: `Missing required header column(s): ${missing.join(', ')}. Expected exact 10 columns: ${CART_DUE_TEMPLATE_COLUMNS.join(', ')}.`,
      });
      return {
        fileName,
        fileSize,
        totalRows: rawRows.length,
        validRows,
        stagedAdvances,
        invalidRows,
        detectedColumns,
      };
    }
  }

  const parseSessionNonce = crypto.randomUUID().slice(0, 8);
  rawRows.forEach((row, idx) => {
    const hasValues = Object.values(row).some(v => v !== null && v !== undefined && String(v).trim() !== '');
    if (!hasValues) return;

    const { record, stagedAdvance, error } = normalizeCartDueRow(row, idx, parseSessionNonce);
    if (record) {
      if (record.original_amount > 0 || !stagedAdvance) {
        validRows.push(record);
      }
      if (stagedAdvance) {
        stagedAdvances.push(stagedAdvance);
      }
    } else {
      invalidRows.push({
        rowIndex: idx + 2, // Excel 1-indexed with header
        raw: row,
        error: error || 'Row failed validation',
      });
    }
  });

  return {
    fileName,
    fileSize,
    totalRows: rawRows.length,
    validRows,
    stagedAdvances,
    invalidRows,
    detectedColumns,
  };
}

/**
 * Parses an uploaded File object into structured Cart Due records
 */
export async function parseCartDueFile(file: File): Promise<CartDueImportParseResult> {
  const buffer = await file.arrayBuffer();
  return parseCartDueArrayBuffer(buffer, file.name, file.size);
}

/**
 * Check for duplicate records within current database (Key: client_id + provider_name + record_date)
 */
export function checkCartDueDuplicates(
  newRecords: Omit<CartDueRecord, 'id'>[],
  existingRecords: CartDueRecord[]
): {
  duplicates: CartDueDuplicateResolution[];
  uniqueRecords: Omit<CartDueRecord, 'id'>[];
} {
  const buildDupKey = (clientId: string, clientName: string, providerName: string, recordDate: string) => {
    const idPart = clientId.trim().toUpperCase() || `NAME:${clientName.trim().toLowerCase()}`;
    return `${idPart}___${providerName.trim().toLowerCase()}___${recordDate}`;
  };

  const existingMap = new Map<string, CartDueRecord>();
  existingRecords.forEach(r => {
    existingMap.set(buildDupKey(r.client_id, r.client_name, r.provider_name, r.record_date), r);
  });

  const duplicates: CartDueDuplicateResolution[] = [];
  const uniqueRecords: Omit<CartDueRecord, 'id'>[] = [];

  newRecords.forEach(rec => {
    const key = buildDupKey(rec.client_id, rec.client_name, rec.provider_name, rec.record_date);
    const existing = existingMap.get(key);
    if (existing) {
      duplicates.push({
        record: rec,
        existingId: existing.id,
        currentRemaining: existing.remaining_amount,
        newAmount: rec.original_amount,
        action: 'skip',
      });
    } else {
      uniqueRecords.push(rec);
    }
  });

  return { duplicates, uniqueRecords };
}

/**
 * Builds the Cart Due Excel workbook with ONLY the exact 10 columns in exact order:
 * Date | Clientid | Client | User | Clinic Name | Invoice Amount | Advance Amount | Advance Date | Advance Reference | Advance Notes
 */
export function buildCartDueTemplateWorkbook(): XLSX.WorkBook {
  const sampleData: Record<(typeof CART_DUE_TEMPLATE_COLUMNS)[number], string | number>[] = [
    {
      Date: '2026-10-14',
      Clientid: '001082',
      Client: 'Aarav Mehta (Pet: Leo)',
      User: 'Dr. Rohan Sharma',
      'Clinic Name': 'MaxPetZ South Delhi',
      'Invoice Amount': 18500,
      'Advance Amount': 0,
      'Advance Date': '',
      'Advance Reference': '',
      'Advance Notes': '',
    },
    {
      Date: '2026-10-18',
      Clientid: '001095',
      Client: 'Sunita Krishnan (Pet: Bella)',
      User: 'Dr. Vikram Singh',
      'Clinic Name': 'MaxPetZ Gurugram',
      'Invoice Amount': 34200,
      'Advance Amount': 5000,
      'Advance Date': '2026-10-18',
      'Advance Reference': 'UTR-109501',
      'Advance Notes': 'Optional advance payment example',
    },
    {
      Date: '2026-10-22',
      Clientid: '001103',
      Client: 'Kunal Singhal (Pet: Rocky)',
      User: 'Dr. Ananya Roy',
      'Clinic Name': 'MaxPetZ Noida',
      'Invoice Amount': 9400,
      'Advance Amount': 0,
      'Advance Date': '',
      'Advance Reference': '',
      'Advance Notes': '',
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData, {
    header: [...CART_DUE_TEMPLATE_COLUMNS],
  });

  // Explicitly mark Clientid column (column B, colIdx=1) as TEXT ('s' / '@') to preserve leading zeros
  for (let rowIdx = 0; rowIdx <= sampleData.length; rowIdx++) {
    const cellRef = XLSX.utils.encode_cell({ r: rowIdx, c: 1 });
    const cell = worksheet[cellRef];
    if (cell) {
      cell.t = 's';
      cell.z = '@';
      cell.v = String(cell.v ?? '');
    }
  }

  worksheet['!cols'] = [
    { wch: 13 }, // Date
    { wch: 14 }, // Clientid
    { wch: 28 }, // Client
    { wch: 20 }, // User
    { wch: 22 }, // Clinic Name
    { wch: 16 }, // Invoice Amount
    { wch: 16 }, // Advance Amount
    { wch: 14 }, // Advance Date
    { wch: 20 }, // Advance Reference
    { wch: 30 }, // Advance Notes
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Cart Due Template');
  return workbook;
}

/**
 * Generates and triggers download of the exact 10-column Cart Due Excel template
 */
export function downloadCartDueAutoFormatTemplate(): void {
  const workbook = buildCartDueTemplateWorkbook();
  XLSX.writeFile(workbook, 'cart_due_auto_format.xlsx');
}

/**
 * Exports current Cart Due records to Excel
 */
export function exportCartDueRecordsToExcel(records: CartDueRecord[], fileName = 'MaxPetZ_Cart_Due_Report.xlsx'): void {
  const exportData = records.map((r, idx) => ({
    'Sr.No': r.sr_no ?? idx + 1,
    'Client id': r.client_id,
    'Client': r.client_name,
    'Category': r.client_type || 'NORMAL',
    'NGO Name': r.ngo_name || '',
    'Provider': r.provider_name,
    'Clinic Name': r.resolved_clinic_name || r.clinic_name || 'Unassigned Clinic',
    'Date': r.record_date,
    'Original Cart Due (Extension)': r.original_amount,
    'Paid Amount': r.paid_amount,
    'Remaining Due': r.remaining_amount,
    'Status': r.status,
  }));

  const worksheet = XLSX.utils.json_to_sheet(exportData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Cart Due Report');
  XLSX.writeFile(workbook, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}
