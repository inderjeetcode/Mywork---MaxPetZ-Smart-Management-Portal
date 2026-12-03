import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  Invoice,
  CartDueRecord,
  ClientAdvanceTransaction,
} from '../src/types';
import {
  computeGlobalAdvancePreview,
  buildGlobalAdvanceClientSummaries,
  simulateAtomicReceiveAndAllocate,
  simulateAllocateExistingAdvance,
  detectDuplicateAdvanceTransaction,
  getOrderedEligibleCandidates,
  SimulatedLedgerState,
} from '../src/services/globalAdvanceEngine';
import { GLOBAL_ADVANCE_SQL_MIGRATION } from '../src/lib/sqlMigration';
import {
  parseSpreadsheetData,
  validateImportRows,
  ColumnMapping,
} from '../src/services/importService';
import {
  normalizeCartDueRow,
  CART_DUE_TEMPLATE_COLUMNS,
  buildCartDueTemplateWorkbook,
  parseCartDueArrayBuffer,
} from '../src/services/cartDueImportService';

function makeInvoice(overrides: Partial<Invoice> & { id: string; date: string; balance: number }): Invoice {
  const amount = overrides.amount ?? overrides.balance;
  return {
    id: overrides.id,
    date: overrides.date,
    invoice_no: overrides.invoice_no ?? `INV-${overrides.id}`,
    client_id: overrides.client_id !== undefined ? overrides.client_id : '001082',
    client_name: overrides.client_name ?? 'Aarav Mehta',
    client_type: overrides.client_type ?? 'NON_NGO',
    ngo_name: overrides.ngo_name ?? null,
    invoice_type: overrides.invoice_type ?? 'Standard',
    amount,
    balance: overrides.balance,
    return_amount: overrides.return_amount ?? 0,
    sold_amount: overrides.sold_amount ?? amount,
    status: overrides.status ?? (overrides.balance > 0 ? 'Unpaid' : 'Paid'),
    mode_of_payment: overrides.mode_of_payment ?? 'Pending',
    user_name: overrides.user_name ?? 'Dr. Priya',
    clinic_name: overrides.clinic_name ?? 'South Delhi Clinic',
  };
}

function makeCartRecord(
  overrides: Partial<CartDueRecord> & { id: string; record_date: string; remaining_amount: number }
): CartDueRecord {
  const original = overrides.original_amount ?? overrides.remaining_amount;
  const paid = overrides.paid_amount ?? Math.max(0, original - overrides.remaining_amount);
  return {
    id: overrides.id,
    sr_no: overrides.sr_no ?? 1,
    client_id: overrides.client_id !== undefined ? overrides.client_id : '001082',
    client_name: overrides.client_name ?? 'Aarav Mehta',
    client_type: overrides.client_type ?? 'NORMAL',
    ngo_name: overrides.ngo_name ?? null,
    provider_name: overrides.provider_name ?? 'Dr. Rohan Sharma',
    clinic_name: overrides.clinic_name ?? 'South Delhi Clinic',
    record_date: overrides.record_date,
    original_amount: original,
    paid_amount: paid,
    remaining_amount: overrides.remaining_amount,
    status: overrides.status ?? (overrides.remaining_amount > 0 ? 'Unpaid' : 'Paid'),
  };
}

function makeEmptyState(invoices: Invoice[] = [], cartRecords: CartDueRecord[] = []): SimulatedLedgerState {
  return {
    invoices,
    cartRecords,
    transactions: [],
    allocations: [],
    auditLogs: [],
    clientLocks: new Set<string>(),
  };
}

// Scenario 1 & 2: Exact user example — Invoice ₹8,000 (older) + Cart ₹7,000 + Advance ₹10,000
test('Scenario 1 & 2: Combined Invoice (₹8,000) + Cart Due (₹7,000) with ₹10,000 Advance', () => {
  const state = makeEmptyState(
    [makeInvoice({ id: 'inv-1', date: '2026-10-01', balance: 8000, client_id: '001082' })],
    [makeCartRecord({ id: 'cart-1', record_date: '2026-10-05', remaining_amount: 7000, client_id: '001082' })]
  );

  const preview = computeGlobalAdvancePreview({
    clientId: '001082',
    clientName: 'Aarav Mehta',
    advanceAmount: 10000,
    invoices: state.invoices,
    cartRecords: state.cartRecords,
  });

  assert.equal(preview.invoiceOutstanding, 8000);
  assert.equal(preview.cartDueOutstanding, 7000);
  assert.equal(preview.combinedOutstanding, 15000);
  assert.equal(preview.proposedInvoiceAllocation, 8000);
  assert.equal(preview.proposedCartDueAllocation, 2000);
  assert.equal(preview.remainingInvoiceOutstanding, 0);
  assert.equal(preview.remainingCartDueOutstanding, 5000);
  assert.equal(preview.excessAvailableAdvanceCredit, 0);

  const res = simulateAtomicReceiveAndAllocate(state, {
    clientId: '001082',
    clientName: 'Aarav Mehta',
    amount: 10000,
    advanceDate: '2026-10-10',
    referenceNo: 'UPI-10000',
  });

  assert.equal(res.success, true);
  assert.equal(state.invoices[0].balance, 0);
  assert.equal(state.invoices[0].status, 'Paid');
  assert.equal(state.cartRecords[0].remaining_amount, 5000);
  assert.equal(state.cartRecords[0].paid_amount, 2000);
  assert.equal(state.cartRecords[0].status, 'Partial');
  assert.equal(res.transaction?.allocated_amount, 10000);
  assert.equal(res.transaction?.available_amount, 0);

  const summaries = buildGlobalAdvanceClientSummaries(state);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].totalAdvanceReceived, 10000);
  assert.equal(summaries[0].allocatedToInvoices, 8000);
  assert.equal(summaries[0].allocatedToCartDue, 2000);
  assert.equal(summaries[0].combinedOutstanding, 5000);
});

// Scenario 3: Excess held as Available Advance Credit & allocated to subsequent due without double-counting
test('Scenario 3: Excess advance held in pool and later allocated to subsequent new due', () => {
  const state = makeEmptyState(
    [makeInvoice({ id: 'inv-1', date: '2026-10-01', balance: 3000, client_id: '002200', client_name: 'Sneha Nair' })],
    [makeCartRecord({ id: 'cart-1', record_date: '2026-10-02', remaining_amount: 2000, client_id: '002200', client_name: 'Sneha Nair' })]
  );

  const firstRes = simulateAtomicReceiveAndAllocate(state, {
    clientId: '002200',
    clientName: 'Sneha Nair',
    amount: 8000,
    advanceDate: '2026-10-03',
    referenceNo: 'NEFT-8000',
  });

  assert.equal(firstRes.success, true);
  assert.equal(state.invoices[0].balance, 0);
  assert.equal(state.cartRecords[0].remaining_amount, 0);
  assert.equal(firstRes.transaction?.available_amount, 3000);

  // Add a newly created Cart Due record later for ₹4,500
  state.cartRecords.push(
    makeCartRecord({ id: 'cart-2', record_date: '2026-10-12', remaining_amount: 4500, client_id: '002200', client_name: 'Sneha Nair' })
  );

  const allocRes = simulateAllocateExistingAdvance(state, {
    transactionId: firstRes.transaction!.id,
  });

  assert.equal(allocRes.success, true);
  assert.equal(state.cartRecords[1].remaining_amount, 1500);
  assert.equal(firstRes.transaction?.available_amount, 0);
  assert.equal(firstRes.transaction?.allocated_amount, 8000);

  // Total advance received must remain ₹8,000 (never double counted)
  const summaries = buildGlobalAdvanceClientSummaries(state);
  assert.equal(summaries[0].totalAdvanceReceived, 8000);
  assert.equal(summaries[0].allocatedToInvoices, 3000);
  assert.equal(summaries[0].allocatedToCartDue, 5000);
  assert.equal(summaries[0].availableAdvanceCredit, 0);
});

// Scenario 4 & 5: Single-module only clients
test('Scenario 4 & 5: Clients with ONLY Invoice Dues or ONLY Cart Due allocate cleanly', () => {
  const state = makeEmptyState(
    [makeInvoice({ id: 'inv-only', date: '2026-10-01', balance: 4200, client_id: 'CL-INV', client_name: 'Inv Client' })],
    [makeCartRecord({ id: 'cart-only', record_date: '2026-10-01', remaining_amount: 3100, client_id: 'CL-CART', client_name: 'Cart Client' })]
  );

  const invRes = simulateAtomicReceiveAndAllocate(state, {
    clientId: 'CL-INV',
    clientName: 'Inv Client',
    amount: 4200,
    advanceDate: '2026-10-05',
  });
  assert.equal(invRes.success, true);
  assert.equal(invRes.allocations.every(a => a.target_module === 'INVOICE_DUES'), true);
  assert.equal(state.invoices[0].balance, 0);

  const cartRes = simulateAtomicReceiveAndAllocate(state, {
    clientId: 'CL-CART',
    clientName: 'Cart Client',
    amount: 2000,
    advanceDate: '2026-10-05',
  });
  assert.equal(cartRes.success, true);
  assert.equal(cartRes.allocations.every(a => a.target_module === 'CART_DUE'), true);
  assert.equal(state.cartRecords[0].remaining_amount, 1100);
});

// Scenario 6: Interleaved oldest-first ordering across both modules with ID tie-breaker
test('Scenario 6: Strict oldest-first allocation (record_date ASC, id ASC) interleaved across both modules', () => {
  const state = makeEmptyState(
    [
      makeInvoice({ id: 'a-inv-early', date: '2026-10-01', balance: 2000, client_id: '0099' }),
      makeInvoice({ id: 'b-inv-same', date: '2026-10-05', balance: 2000, client_id: '0099' }),
      makeInvoice({ id: 'inv-late', date: '2026-10-15', balance: 5000, client_id: '0099' }),
    ],
    [
      makeCartRecord({ id: 'a-cart-same', record_date: '2026-10-05', remaining_amount: 2500, client_id: '0099' }),
      makeCartRecord({ id: 'cart-mid', record_date: '2026-10-03', remaining_amount: 1500, client_id: '0099' }),
    ]
  );

  // Order should be:
  // 1. 2026-10-01: a-inv-early (2000)
  // 2. 2026-10-03: cart-mid (1500)
  // 3. 2026-10-05: a-cart-same (2500) [id 'a-cart-same' < 'b-inv-same']
  // 4. 2026-10-05: b-inv-same (2000) -> only 1000 left from ₹7,000 advance!
  const res = simulateAtomicReceiveAndAllocate(state, {
    clientId: '0099',
    clientName: 'Aarav Mehta',
    amount: 7000,
    advanceDate: '2026-10-20',
  });

  assert.equal(res.success, true);
  assert.deepEqual(
    res.allocations.map(a => ({ id: a.target_record_id, amt: a.allocated_amount })),
    [
      { id: 'a-inv-early', amt: 2000 },
      { id: 'cart-mid', amt: 1500 },
      { id: 'a-cart-same', amt: 2500 },
      { id: 'b-inv-same', amt: 1000 },
    ]
  );
  assert.equal(state.invoices[1].balance, 1000);
  assert.equal(state.invoices[2].balance, 5000);
});

// Scenario 7: Leading zeros preserved; whitespace trimmed; never matched by name alone
test('Scenario 7: Leading-zero Client ID isolation ("001082" != "1082") & pet-tag owner compatibility', () => {
  const state = makeEmptyState(
    [
      makeInvoice({ id: 'inv-lz', date: '2026-10-01', balance: 5000, client_id: '001082', client_name: 'Aarav Mehta (Pet: Leo)' }),
      makeInvoice({ id: 'inv-no-lz', date: '2026-10-01', balance: 9000, client_id: '1082', client_name: 'Aarav Mehta' }),
    ],
    [
      makeCartRecord({ id: 'cart-lz', record_date: '2026-10-02', remaining_amount: 3000, client_id: ' 001082 ', client_name: 'Aarav Mehta (Pet: Max)' }),
    ]
  );

  const preview = computeGlobalAdvancePreview({
    clientId: '  001082 ',
    clientName: 'Aarav Mehta',
    advanceAmount: 6000,
    invoices: state.invoices,
    cartRecords: state.cartRecords,
  });

  assert.equal(preview.reviewRequired, false);
  assert.equal(preview.invoiceOutstanding, 5000); // Must NOT include inv-no-lz ("1082")!
  assert.equal(preview.cartDueOutstanding, 3000);
  assert.equal(preview.proposedInvoiceAllocation, 5000);
  assert.equal(preview.proposedCartDueAllocation, 1000);
});

// Scenario 8: Missing / invalid Client ID -> Needs Review, zero allocation
test('Scenario 8: Missing or invalid Client ID is flagged NEEDS_REVIEW and never auto-allocated', () => {
  for (const invalidId of ['', '   ', 'N/A', '0', '-', 'UNKNOWN']) {
    const state = makeEmptyState(
      [makeInvoice({ id: 'inv-1', date: '2026-10-01', balance: 5000, client_id: '001082', client_name: 'Aarav Mehta' })],
      []
    );

    const res = simulateAtomicReceiveAndAllocate(state, {
      clientId: invalidId,
      clientName: 'Aarav Mehta',
      amount: 5000,
    });

    assert.equal(res.success, true);
    assert.equal(res.reviewRequired, true);
    assert.equal(res.reviewReason, 'MISSING_OR_INVALID_CLIENT_ID');
    assert.equal(res.allocations.length, 0);
    assert.equal(state.invoices[0].balance, 5000);
    assert.equal(res.transaction?.review_status, 'NEEDS_REVIEW');
  }
});

// Scenario 9: Ambiguous Client ID across modules -> Needs Review, zero allocation
test('Scenario 9: Ambiguous Client ID belonging to two distinct client names is flagged AMBIGUOUS_CLIENT_ID', () => {
  const state = makeEmptyState(
    [makeInvoice({ id: 'inv-1', date: '2026-10-01', balance: 4000, client_id: 'CL-555', client_name: 'Aarav Mehta' })],
    [makeCartRecord({ id: 'cart-1', record_date: '2026-10-02', remaining_amount: 3000, client_id: 'CL-555', client_name: 'Vikram Rao' })]
  );

  const preview = computeGlobalAdvancePreview({
    clientId: 'CL-555',
    clientName: 'Aarav Mehta',
    advanceAmount: 5000,
    invoices: state.invoices,
    cartRecords: state.cartRecords,
  });

  assert.equal(preview.reviewRequired, true);
  assert.equal(preview.reviewReason, 'AMBIGUOUS_CLIENT_ID');
  assert.deepEqual(preview.conflictingNames, ['Aarav Mehta', 'Vikram Rao']);
  assert.equal(preview.totalProposedAllocation, 0);

  const res = simulateAtomicReceiveAndAllocate(state, {
    clientId: 'CL-555',
    clientName: 'Aarav Mehta',
    amount: 5000,
  });
  assert.equal(res.reviewRequired, true);
  assert.equal(res.allocations.length, 0);
  assert.equal(state.invoices[0].balance, 4000);
  assert.equal(state.cartRecords[0].remaining_amount, 3000);
});

// Scenario 10: Atomic rollback on failure & concurrent client lock protection
test('Scenario 10: Atomic rollback restores exact balances and concurrent lock rejects simultaneous mutation', () => {
  const state = makeEmptyState(
    [makeInvoice({ id: 'inv-1', date: '2026-10-01', balance: 6000, client_id: '0044' })],
    [makeCartRecord({ id: 'cart-1', record_date: '2026-10-02', remaining_amount: 4000, client_id: '0044' })]
  );

  // Trigger simulated DB error mid-allocation
  const failed = simulateAtomicReceiveAndAllocate(state, {
    clientId: '0044',
    clientName: 'Aarav Mehta',
    amount: 7500,
    failMidAllocation: true,
  });

  assert.equal(failed.success, false);
  assert.equal(state.invoices[0].balance, 6000);
  assert.equal(state.cartRecords[0].remaining_amount, 4000);
  assert.equal(state.transactions.length, 0);
  assert.equal(state.allocations.length, 0);

  // Simulate active advisory lock for client 0044
  state.clientLocks.add('0044');
  const locked = simulateAtomicReceiveAndAllocate(state, {
    clientId: '0044',
    clientName: 'Aarav Mehta',
    amount: 2000,
  });
  assert.equal(locked.success, false);
  assert.match(locked.error || '', /Concurrent transaction/);
  state.clientLocks.delete('0044');

  // Verify mid-allocation rollback also protects simulateAllocateExistingAdvance
  const funded = simulateAtomicReceiveAndAllocate(state, {
    clientId: '0044',
    clientName: 'Aarav Mehta',
    amount: 12000,
  });
  assert.equal(funded.success, true);
  assert.equal(funded.transaction?.available_amount, 2000);

  state.cartRecords.push(
    makeCartRecord({ id: 'cart-new', record_date: '2026-10-20', remaining_amount: 2000, client_id: '0044' })
  );
  const rolledBackAlloc = simulateAllocateExistingAdvance(state, {
    transactionId: funded.transaction!.id,
    failMidAllocation: true,
  });
  assert.equal(rolledBackAlloc.success, false);
  assert.equal(state.cartRecords[1].remaining_amount, 2000);
  assert.equal(state.transactions[0].available_amount, 2000);
});

// Scenario 11: Repeat Excel import / duplicate reference blocking vs legitimate distinct same-amount advances
test('Scenario 11: Blocks repeat idempotency/reference without false-blocking distinct advances of same amount', () => {
  const existingTx: ClientAdvanceTransaction = {
    id: 'tx-1',
    client_id: '0077',
    client_name: 'Kiran Rao',
    amount_received: 5000,
    allocated_amount: 5000,
    available_amount: 0,
    advance_date: '2026-10-15',
    payment_mode: 'UPI',
    reference_no: 'UTR-9988',
    source_module: 'INVOICE_DUES',
    idempotency_key: 'imp:INV:INV-101:0077:UTR-9988:2026-10-15:5000.00',
    review_status: 'CLEAR',
    created_at: '2026-10-15T10:00:00Z',
    updated_at: '2026-10-15T10:00:00Z',
  };

  // Same reference/date/amount -> blocked
  const dupRef = detectDuplicateAdvanceTransaction({
    clientId: '0077',
    amount: 5000,
    advanceDate: '2026-10-15',
    referenceNo: 'utr-9988',
    existingTransactions: [existingTx],
  });
  assert.equal(dupRef.duplicate, true);

  // Same idempotency key -> blocked
  const dupIdem = detectDuplicateAdvanceTransaction({
    clientId: '0077',
    amount: 5000,
    advanceDate: '2026-10-15',
    idempotencyKey: 'imp:INV:INV-101:0077:UTR-9988:2026-10-15:5000.00',
    existingTransactions: [existingTx],
  });
  assert.equal(dupIdem.duplicate, true);

  // Same client, same amount ₹5,000, same day, DIFFERENT reference -> ALLOWED!
  const distinctRef = detectDuplicateAdvanceTransaction({
    clientId: '0077',
    amount: 5000,
    advanceDate: '2026-10-15',
    referenceNo: 'UTR-9999',
    existingTransactions: [existingTx],
  });
  assert.equal(distinctRef.duplicate, false);

  // Same client, same amount ₹5,000, same day, NO reference (cash) -> ALLOWED!
  const distinctCash = detectDuplicateAdvanceTransaction({
    clientId: '0077',
    amount: 5000,
    advanceDate: '2026-10-15',
    referenceNo: '',
    existingTransactions: [existingTx],
  });
  assert.equal(distinctCash.duplicate, false);
});

// Scenario 12: Real Excel (.xlsx) parsing on both Invoice Dues and Cart Due (with & without optional advance columns)
test('Scenario 12: Invoice Dues & Cart Due Excel parsing supports 4 optional advance columns and omits when absent', () => {
  // A) Invoice Dues workbook with optional advance columns + leading zeros
  const invRows = [
    {
      Date: '2026-10-10',
      'Inv No': 'INV-9001',
      'Client ID': '001082',
      'Client Name': 'Friendicoes SECA',
      User: 'Dr. Priya',
      'Invoice Amount': 8000,
      'Balance (As of now)': 8000,
      'Mode Of Payment': 'UPI',
      Clinic: 'South Delhi',
      'Advance Amount': 10000,
      'Advance Date': '2026-10-11',
      'Advance Reference': 'UTR-7711',
      'Advance Notes': 'Combined advance deposit',
    },
    {
      Date: '2026-10-12',
      'Inv No': 'INV-9002',
      'Client ID': '001083',
      'Client Name': 'Meera Krishnan',
      User: 'Dr. Priya',
      'Invoice Amount': 3500,
      'Balance (As of now)': 3500,
      'Mode Of Payment': 'Cash',
      Clinic: 'Gurugram',
      'Advance Amount': '',
      'Advance Date': '',
      'Advance Reference': '',
      'Advance Notes': '',
    },
  ];
  const wbInv = XLSX.utils.book_new();
  const wsInv = XLSX.utils.json_to_sheet(invRows);
  XLSX.utils.book_append_sheet(wbInv, wsInv, 'Invoices');
  const invBuffer = XLSX.write(wbInv, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsedInv = parseSpreadsheetData(invBuffer);
  assert.equal(parsedInv.detectedMapping.advance_amount, 'Advance Amount');
  assert.equal(parsedInv.detectedMapping.advance_date, 'Advance Date');
  assert.equal(parsedInv.detectedMapping.advance_reference, 'Advance Reference');
  assert.equal(parsedInv.detectedMapping.advance_notes, 'Advance Notes');

  const mapping: ColumnMapping = {
    date: parsedInv.detectedMapping.date || 'Date',
    invoice_no: parsedInv.detectedMapping.invoice_no || 'Inv No',
    client_id: parsedInv.detectedMapping.client_id || 'Client ID',
    client_name: parsedInv.detectedMapping.client_name || 'Client Name',
    user_name: parsedInv.detectedMapping.user_name || 'User',
    invoice_type: parsedInv.detectedMapping.invoice_type || '',
    amount: parsedInv.detectedMapping.amount || 'Invoice Amount',
    balance: parsedInv.detectedMapping.balance || 'Balance (As of now)',
    return_amount: parsedInv.detectedMapping.return_amount || '',
    sold_amount: parsedInv.detectedMapping.sold_amount || '',
    mode_of_payment: parsedInv.detectedMapping.mode_of_payment || 'Mode Of Payment',
    clinic_name: parsedInv.detectedMapping.clinic_name || 'Clinic',
    inv_year: '',
    inv_month: '',
    email: '',
    mobile: '',
    home: '',
    status: '',
    advance_amount: parsedInv.detectedMapping.advance_amount || '',
    advance_date: parsedInv.detectedMapping.advance_date || '',
    advance_reference: parsedInv.detectedMapping.advance_reference || '',
    advance_notes: parsedInv.detectedMapping.advance_notes || '',
  };

  const validated = validateImportRows(parsedInv.rawRows, mapping, [], 'batch-1');
  assert.equal(validated.length, 2);
  assert.equal(validated[0].isValid, true);
  assert.equal(validated[0].data.client_id, '001082');
  assert.equal(validated[0].stagedAdvance?.advanceAmount, 10000);
  assert.equal(validated[0].stagedAdvance?.advanceDate, '2026-10-11');
  assert.equal(validated[0].stagedAdvance?.referenceNo, 'UTR-7711');
  assert.equal(validated[1].stagedAdvance, null);

  // B) Cart Due row with advance-only deposit (Invoice Amount 0, Advance Amount 4500, Clinic Name present)
  const cartAdvOnly = normalizeCartDueRow(
    {
      'Sr.No': 5,
      Client: 'Aarav Mehta',
      Provider: 'Dr. Rohan Sharma',
      'Clinic Name': 'MaxPetZ South Delhi',
      Date: '2026-10-14',
      'Invoice Amount': 0,
      'Client id': '001082',
      'Advance Amount': 4500,
      'Advance Date': '2026-10-15',
      'Advance Reference': 'CART-ADV-5',
      'Advance Notes': 'Prepaid surgery deposit',
    },
    0
  );
  assert.equal(cartAdvOnly.error, undefined);
  assert.equal(cartAdvOnly.record?.client_id, '001082');
  assert.equal(cartAdvOnly.record?.clinic_name, 'MaxPetZ South Delhi');
  assert.equal(cartAdvOnly.record?.original_amount, 0);
  assert.equal(cartAdvOnly.stagedAdvance?.advanceAmount, 4500);
  assert.equal(cartAdvOnly.stagedAdvance?.referenceNo, 'CART-ADV-5');

  // C) Cart Due row without any optional advance columns (10-column / clinic backward compatibility)
  const cartLegacy = normalizeCartDueRow(
    {
      'Sr.No': 6,
      Client: 'Devika Singh',
      Provider: 'Dr. Nair',
      'Clinic Name': 'MaxPetZ Gurugram',
      Date: '2026-10-16',
      Extension: 6200,
      'Client id': '009911',
    },
    1
  );
  assert.equal(cartLegacy.error, undefined);
  assert.equal(cartLegacy.record?.original_amount, 6200);
  assert.equal(cartLegacy.record?.clinic_name, 'MaxPetZ Gurugram');
  assert.equal(cartLegacy.stagedAdvance, null);
});

// Scenario 13: Cart Due Excel Template has ONLY the exact 10 columns in exact order & TEXT Clientid
test('Scenario 13: Cart Due Excel template contains ONLY the exact 10 columns in specified order with TEXT Clientid', () => {
  const wb = buildCartDueTemplateWorkbook();
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const readBackWb = XLSX.read(buffer, { type: 'array' });
  const ws = readBackWb.Sheets[readBackWb.SheetNames[0]];
  const rowsAoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });

  assert.equal(rowsAoa.length > 1, true);
  assert.deepEqual(rowsAoa[0], [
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
  ]);
  assert.equal((rowsAoa[0] as unknown[]).length, 10);
  assert.deepEqual([...CART_DUE_TEMPLATE_COLUMNS], rowsAoa[0]);

  // Verify leading zeros & TEXT cell format on Clientid (Column B, index 1)
  const firstClientIdCell = ws[XLSX.utils.encode_cell({ r: 1, c: 1 })];
  assert.equal(firstClientIdCell.t, 's');
  assert.equal(firstClientIdCell.v, '001082');

  // Ensure legacy renamed headers are strictly absent
  const headerSet = new Set(rowsAoa[0] as string[]);
  for (const excluded of ['Sr.No', 'Provider', 'Extension']) {
    assert.equal(headerSet.has(excluded), false);
  }

  // Round-trip verify: importing the generated template directly succeeds cleanly
  const roundTrip = parseCartDueArrayBuffer(buffer, 'cart_due_auto_format.xlsx', buffer.byteLength);
  assert.deepEqual(roundTrip.detectedColumns, [...CART_DUE_TEMPLATE_COLUMNS]);
  assert.equal(roundTrip.invalidRows.length, 0);
  assert.equal(roundTrip.validRows.length, 3);
  assert.equal(roundTrip.stagedAdvances.length, 1);
  assert.equal(roundTrip.validRows[0].client_id, '001082');
  assert.equal(roundTrip.validRows[0].clinic_name, 'MaxPetZ South Delhi');
});

// Scenario 14: End-to-end 10-column .xlsx Cart Due import parsing, validation, and cross-module Global Advance allocation
test('Scenario 14: Importing a 10-column Cart Due .xlsx file parses all fields, validates bad dates/amounts/clinic, and allocates advance globally', () => {
  const rows = [
    {
      Date: '2026-10-14',
      Clientid: '001082',
      Client: 'Aarav Mehta',
      User: 'Dr. Rohan Sharma',
      'Clinic Name': 'MaxPetZ South Delhi',
      'Invoice Amount': 7000,
      'Advance Amount': 10000,
      'Advance Date': '2026-10-15',
      'Advance Reference': 'CART-10COL-100',
      'Advance Notes': 'Combined advance from Cart sheet',
    },
    {
      Date: '2026-10-16',
      Clientid: '001095',
      Client: 'Sunita Krishnan',
      User: 'Dr. Vikram Singh',
      'Clinic Name': 'MaxPetZ Gurugram',
      'Invoice Amount': 12500,
      'Advance Amount': '',
      'Advance Date': '',
      'Advance Reference': '',
      'Advance Notes': '',
    },
    {
      Date: 'not-a-valid-date',
      Clientid: '001100',
      Client: 'Bad Date Client',
      User: 'Dr. Ananya Roy',
      'Clinic Name': 'MaxPetZ Noida',
      'Invoice Amount': 5000,
      'Advance Amount': 0,
      'Advance Date': '',
      'Advance Reference': '',
      'Advance Notes': '',
    },
    {
      Date: '2026-10-18',
      Clientid: '001101',
      Client: 'Bad Amount Client',
      User: 'Dr. Ananya Roy',
      'Clinic Name': 'MaxPetZ Noida',
      'Invoice Amount': 'ABC',
      'Advance Amount': 0,
      'Advance Date': '',
      'Advance Reference': '',
      'Advance Notes': '',
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows, { header: [...CART_DUE_TEMPLATE_COLUMNS] });
  XLSX.utils.book_append_sheet(wb, ws, 'Cart Due Template');
  const xlsxBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsed = parseCartDueArrayBuffer(xlsxBuffer, 'cart_due_auto_format.xlsx', xlsxBuffer.byteLength);
  assert.deepEqual(parsed.detectedColumns, [...CART_DUE_TEMPLATE_COLUMNS]);
  assert.equal(parsed.validRows.length, 2);
  assert.equal(parsed.invalidRows.length, 2);
  assert.equal(parsed.stagedAdvances.length, 1);

  // Verify exact field mapping for valid 10-column rows
  assert.equal(parsed.validRows[0].client_id, '001082');
  assert.equal(parsed.validRows[0].client_name, 'Aarav Mehta');
  assert.equal(parsed.validRows[0].provider_name, 'Dr. Rohan Sharma');
  assert.equal(parsed.validRows[0].clinic_name, 'MaxPetZ South Delhi');
  assert.equal(parsed.validRows[0].record_date, '2026-10-14');
  assert.equal(parsed.validRows[0].original_amount, 7000);
  assert.equal(parsed.validRows[1].original_amount, 12500);

  // Verify invalid Date and invalid Invoice Amount rejected cleanly
  assert.match(parsed.invalidRows[0].error, /Invalid or missing Date/);
  assert.match(parsed.invalidRows[1].error, /Invalid Invoice Amount/);

  // Feed imported Cart Due record + existing Invoice Due into Global Advance Engine
  const existingInvoice = makeInvoice({
    id: 'inv-old-001082',
    date: '2026-10-01',
    balance: 8000,
    client_id: '001082',
    client_name: 'Aarav Mehta',
  });
  const importedCartRecord: CartDueRecord = {
    ...parsed.validRows[0],
    id: 'cart-new-001082',
  };
  const state = makeEmptyState([existingInvoice], [importedCartRecord]);
  const staged = parsed.stagedAdvances[0];

  const preview = computeGlobalAdvancePreview({
    clientId: staged.clientId,
    clientName: staged.clientName,
    advanceAmount: staged.advanceAmount,
    advanceDate: staged.advanceDate,
    referenceNo: staged.referenceNo,
    idempotencyKey: staged.idempotencyKey,
    invoices: state.invoices,
    cartRecords: state.cartRecords,
    existingTransactions: state.transactions,
  });

  assert.equal(preview.combinedOutstanding, 15000);
  assert.equal(preview.proposedInvoiceAllocation, 8000);
  assert.equal(preview.proposedCartDueAllocation, 2000);
  assert.equal(preview.remainingCartDueOutstanding, 5000);

  const allocRes = simulateAtomicReceiveAndAllocate(state, {
    clientId: staged.clientId,
    clientName: staged.clientName,
    amount: staged.advanceAmount,
    advanceDate: staged.advanceDate,
    paymentMode: staged.paymentMode,
    referenceNo: staged.referenceNo,
    notes: staged.notes,
    sourceModule: 'CART_DUE',
    idempotencyKey: staged.idempotencyKey,
    autoAllocate: true,
  });
  assert.equal(allocRes.success, true);
  assert.equal(state.invoices[0].balance, 0);
  assert.equal(state.cartRecords[0].remaining_amount, 5000);

  // Re-importing same advance must be blocked cleanly (never allocated twice)
  const dupRes = simulateAtomicReceiveAndAllocate(state, {
    clientId: staged.clientId,
    clientName: staged.clientName,
    amount: staged.advanceAmount,
    advanceDate: staged.advanceDate,
    paymentMode: staged.paymentMode,
    referenceNo: staged.referenceNo,
    notes: staged.notes,
    sourceModule: 'CART_DUE',
    idempotencyKey: staged.idempotencyKey,
    autoAllocate: true,
  });
  assert.equal(dupRes.duplicate, true);
  assert.equal(state.cartRecords[0].remaining_amount, 5000);
});

// Scenario 15: CSV 10-column import preserves Clientid leading zeros & rejects invalid sheet headers
test('Scenario 15: CSV 10-column Cart Due upload preserves leading zeros on Clientid and validates required headers', () => {
  const csv = [
    'Date,Clientid,Client,User,Clinic Name,Invoice Amount,Advance Amount,Advance Date,Advance Reference,Advance Notes',
    '2026-10-14,001082,Aarav Mehta,Dr. Rohan Sharma,MaxPetZ South Delhi,7000,2500,2026-10-14,CSV-UTR-1,CSV deposit',
    '2026-10-15,000045,Meera Krishnan,Dr. Priya Nair,MaxPetZ Gurugram,4000,,,,,',
  ].join('\n');
  const csvBuf = new TextEncoder().encode(csv).buffer;

  const parsedCsv = parseCartDueArrayBuffer(csvBuf, 'cart_due_upload.csv', csvBuf.byteLength);
  assert.deepEqual(parsedCsv.detectedColumns, [...CART_DUE_TEMPLATE_COLUMNS]);
  assert.equal(parsedCsv.invalidRows.length, 0);
  assert.equal(parsedCsv.validRows.length, 2);
  assert.equal(parsedCsv.validRows[0].client_id, '001082');
  assert.equal(parsedCsv.validRows[1].client_id, '000045');
  assert.equal(parsedCsv.stagedAdvances.length, 1);
  assert.equal(parsedCsv.stagedAdvances[0].clientId, '001082');
  assert.equal(parsedCsv.stagedAdvances[0].advanceAmount, 2500);

  // Sheet with missing required columns fails cleanly at header validation
  const badCsv = 'WrongColA,WrongColB\nval1,val2\n';
  const badBuf = new TextEncoder().encode(badCsv).buffer;
  const parsedBad = parseCartDueArrayBuffer(badBuf, 'bad.csv', badBuf.byteLength);
  assert.equal(parsedBad.validRows.length, 0);
  assert.equal(parsedBad.invalidRows.length, 1);
  assert.match(parsedBad.invalidRows[0].error, /Missing required header column/);
});

// Scenario 16: Deterministic tie-breaker aligns strictly with SQL ORDER BY record_date ASC, target_module ASC, record_id ASC
test('Scenario 16: Candidate sorting matches PostgreSQL CTE tie-breaker (record_date ASC, target_module ASC, record_id ASC)', () => {
  const ordered = getOrderedEligibleCandidates({
    clientId: '1018',
    invoices: [
      makeInvoice({ id: 'a-inv-same-date', date: '2026-10-10', balance: 3000, client_id: '1018' }),
    ],
    cartRecords: [
      makeCartRecord({ id: 'z-cart-same-date', record_date: '2026-10-10', remaining_amount: 2000, client_id: '1018' }),
    ],
  });

  // Even though 'a-inv-same-date' < 'z-cart-same-date', 'CART_DUE' < 'INVOICE_DUES' matches target_module ASC
  assert.equal(ordered.length, 2);
  assert.equal(ordered[0].module, 'CART_DUE');
  assert.equal(ordered[0].id, 'z-cart-same-date');
  assert.equal(ordered[1].module, 'INVOICE_DUES');
  assert.equal(ordered[1].id, 'a-inv-same-date');
});

// Scenario 17: Rows with Advance Amount > 0 and missing/invalid Clientid are rejected cleanly at validation
test('Scenario 17: Cart Due & Invoice Dues imports reject missing/invalid Clientid when Advance Amount > 0', () => {
  const badCartCsv = [
    'Date,Clientid,Client,User,Clinic Name,Invoice Amount,Advance Amount,Advance Date,Advance Reference,Advance Notes',
    '2026-10-14,,Missing ID Client,Dr. Rohan,MaxPetZ South Delhi,1000,500,2026-10-14,,No ID test',
    '2026-10-14,N/A,Invalid Token Client,Dr. Rohan,MaxPetZ South Delhi,0,500,2026-10-14,,Invalid token test',
  ].join('\n');
  const parsedCart = parseCartDueArrayBuffer(
    new TextEncoder().encode(badCartCsv).buffer,
    'missing_id.csv',
    badCartCsv.length
  );
  assert.equal(parsedCart.validRows.length, 0);
  assert.equal(parsedCart.stagedAdvances.length, 0);
  assert.equal(parsedCart.invalidRows.length, 2);
  assert.match(parsedCart.invalidRows[0].error, /Valid Clientid is mandatory/);
  assert.match(parsedCart.invalidRows[1].error, /Valid Clientid is mandatory/);

  const invMapping: ColumnMapping = {
    date: 'Date',
    invoice_no: 'InvNo',
    client_id: 'Clientid',
    client_name: 'Client',
    user_name: 'User',
    invoice_type: '',
    amount: 'Invoice Amount',
    balance: 'Balance',
    return_amount: '',
    sold_amount: '',
    mode_of_payment: '',
    clinic_name: 'Clinic',
    inv_year: '',
    inv_month: '',
    email: '',
    mobile: '',
    home: '',
    status: '',
    advance_amount: 'Advance Amount',
    advance_date: 'Advance Date',
    advance_reference: 'Advance Reference',
    advance_notes: '',
  };
  const invValidated = validateImportRows(
    [
      {
        Date: '2026-10-14',
        InvNo: 'INV-501',
        Clientid: '',
        Client: 'Missing ID Client',
        User: 'Dr. Priya',
        Clinic: 'South Delhi',
        'Invoice Amount': 2000,
        Balance: 2000,
        'Advance Amount': 1000,
        'Advance Date': '2026-10-14',
        'Advance Reference': '',
      },
    ],
    invMapping,
    [],
    'batch-bad-id'
  );
  assert.equal(invValidated[0].isValid, false);
  assert.equal(invValidated[0].stagedAdvance, null);
  assert.match(invValidated[0].errors.join(' '), /Valid Client ID is mandatory/);
});

// Scenario 18: Cross-upload unreferenced cash advances do not collide on idempotency key
test('Scenario 18: Distinct unreferenced cash advance uploads generate unique batch-scoped idempotency keys', () => {
  const csv = [
    'Date,Clientid,Client,User,Clinic Name,Invoice Amount,Advance Amount,Advance Date,Advance Reference,Advance Notes',
    '2026-10-14,1018,Client 1018,Dr. Rohan,MaxPetZ South Delhi,1000,500,2026-10-14,,Cash advance',
  ].join('\n');
  const buf = new TextEncoder().encode(csv).buffer;
  const upload1 = parseCartDueArrayBuffer(buf, 'upload1.csv', buf.byteLength);
  const upload2 = parseCartDueArrayBuffer(buf, 'upload2.csv', buf.byteLength);

  assert.equal(upload1.stagedAdvances.length, 1);
  assert.equal(upload2.stagedAdvances.length, 1);
  assert.notEqual(upload1.stagedAdvances[0].idempotencyKey, upload2.stagedAdvances[0].idempotencyKey);
});

// Scenario 19: PostgreSQL SQL migration wraps combined UNION ALL queries in CTE with outer ORDER BY & includes recovery RPC
test('Scenario 19: Global Advance SQL uses valid CTE outer ORDER BY for UNION ALL queries and includes recovery RPC', () => {
  // Must NEVER have direct UNION ALL ... ORDER BY record_date ASC, id::text ASC
  assert.equal(/ORDER BY\s+record_date\s+ASC,\s*id::text\s+ASC/i.test(GLOBAL_ADVANCE_SQL_MIGRATION), false);

  // Must wrap combined_due in CTE and order by aliased output columns
  const cteMatches = GLOBAL_ADVANCE_SQL_MIGRATION.match(/WITH combined_due AS \(/g) || [];
  assert.equal(cteMatches.length, 2);

  const outerOrderMatches =
    GLOBAL_ADVANCE_SQL_MIGRATION.match(
      /SELECT \*\s+FROM combined_due\s+ORDER BY\s+record_date ASC,\s+target_module ASC,\s+record_id ASC/g
    ) || [];
  assert.equal(outerOrderMatches.length, 2);

  assert.match(GLOBAL_ADVANCE_SQL_MIGRATION, /CREATE OR REPLACE FUNCTION public\.global_reprocess_unallocated_advances\(\)/);
});

