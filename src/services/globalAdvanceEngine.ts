import {
  Invoice,
  CartDueRecord,
  ClientAdvanceTransaction,
  ClientAdvanceAllocation,
  ClientAdvanceAuditLog,
  GlobalAdvanceAllocationPreview,
  GlobalAdvanceCandidateRecord,
  GlobalAdvanceClientSummary,
  GlobalAdvanceProposedLine,
  GlobalAdvanceSourceModule,
} from '../types';

export const round2 = (value: number): number => Math.round((Number(value) || 0) * 100) / 100;

const INVALID_CLIENT_ID_TOKENS = new Set([
  '',
  'N/A',
  'NA',
  'NONE',
  'NULL',
  '-',
  '--',
  '0',
  'UNKNOWN',
  'UNASSIGNED',
]);

/**
 * Preserves leading zeros while normalizing outer whitespace and collapsing repeated internal spaces.
 */
export function preserveTrimmedClientId(clientId: string | null | undefined): string {
  return String(clientId ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Canonical lookup key preserving leading zeros (e.g. "001082" -> "001082", "cl-001 " -> "CL-001").
 */
export function normalizeClientIdKey(clientId: string | null | undefined): string {
  return preserveTrimmedClientId(clientId).toUpperCase();
}

export function isValidClientId(clientId: string | null | undefined): boolean {
  const norm = normalizeClientIdKey(clientId);
  return norm.length > 0 && !INVALID_CLIENT_ID_TOKENS.has(norm);
}

/**
 * Normalizes client name for ambiguity comparison while allowing shared hospital pet/rescue tags like
 * "Aarav Mehta (Pet: Leo)" vs "Aarav Mehta (Pet: Max)" under the same Client ID.
 */
export function normalizeOwnerBaseName(name: string | null | undefined): string {
  const stripped = String(name ?? '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!stripped || stripped === 'unknown client' || stripped === 'unknown') return '';
  return stripped;
}

export function detectClientIdIssue(params: {
  clientId: string | null | undefined;
  incomingClientName?: string | null;
  invoices: Invoice[];
  cartRecords: CartDueRecord[];
}): {
  reviewRequired: boolean;
  reviewReason: 'MISSING_OR_INVALID_CLIENT_ID' | 'AMBIGUOUS_CLIENT_ID' | null;
  conflictingNames: string[];
  resolvedClientName: string;
} {
  const cleanId = preserveTrimmedClientId(params.clientId);
  if (!isValidClientId(cleanId)) {
    return {
      reviewRequired: true,
      reviewReason: 'MISSING_OR_INVALID_CLIENT_ID',
      conflictingNames: [],
      resolvedClientName: (params.incomingClientName || '').trim() || 'Unknown Client',
    };
  }

  const normKey = normalizeClientIdKey(cleanId);
  const baseToDisplay = new Map<string, string>();
  const rawNames: string[] = [];

  const collect = (rawName: string | null | undefined) => {
    const trimmed = (rawName || '').trim();
    if (!trimmed) return;
    const base = normalizeOwnerBaseName(trimmed);
    if (!base) return;
    if (!baseToDisplay.has(base)) {
      baseToDisplay.set(base, trimmed);
    }
    rawNames.push(trimmed);
  };

  params.invoices.forEach(inv => {
    if (normalizeClientIdKey(inv.client_id) === normKey) {
      collect(inv.client_name);
    }
  });

  params.cartRecords.forEach(rec => {
    if (normalizeClientIdKey(rec.client_id) === normKey) {
      collect(rec.client_name);
    }
  });

  if (params.incomingClientName) {
    collect(params.incomingClientName);
  }

  const uniqueBases = Array.from(baseToDisplay.keys());
  const conflictingNames = Array.from(baseToDisplay.values());

  if (uniqueBases.length > 1) {
    return {
      reviewRequired: true,
      reviewReason: 'AMBIGUOUS_CLIENT_ID',
      conflictingNames,
      resolvedClientName: (params.incomingClientName || '').trim() || conflictingNames[0] || 'Ambiguous Client',
    };
  }

  return {
    reviewRequired: false,
    reviewReason: null,
    conflictingNames: [],
    resolvedClientName:
      (params.incomingClientName || '').trim() || conflictingNames[0] || rawNames[0] || 'Client ' + cleanId,
  };
}

/**
 * Computes duplicate transaction fingerprint ONLY when an explicit reference_no is present
 * (or for import deduplication when reference_no is provided).
 */
export function buildAdvanceReferenceFingerprint(params: {
  clientId: string;
  referenceNo?: string | null;
  advanceDate: string;
  amount: number;
}): string | null {
  const ref = String(params.referenceNo ?? '').trim().toUpperCase();
  if (!ref) return null;
  const normId = normalizeClientIdKey(params.clientId) || 'NO_ID';
  const datePart = String(params.advanceDate || '').slice(0, 10);
  const amtPart = round2(params.amount).toFixed(2);
  return `${normId}|REF:${ref}|${datePart}|${amtPart}`;
}

export function detectDuplicateAdvanceTransaction(params: {
  clientId: string;
  amount: number;
  advanceDate: string;
  referenceNo?: string | null;
  idempotencyKey?: string | null;
  existingTransactions: ClientAdvanceTransaction[];
}): { duplicate: boolean; reason: string | null; existing?: ClientAdvanceTransaction } {
  const idem = (params.idempotencyKey || '').trim();
  if (idem) {
    const byIdem = params.existingTransactions.find(t => (t.idempotency_key || '').trim() === idem);
    if (byIdem) {
      return {
        duplicate: true,
        reason: `Duplicate idempotency key (${idem}) already processed.`,
        existing: byIdem,
      };
    }
  }

  const fp = buildAdvanceReferenceFingerprint({
    clientId: params.clientId,
    referenceNo: params.referenceNo,
    advanceDate: params.advanceDate,
    amount: params.amount,
  });

  if (fp) {
    const byFp = params.existingTransactions.find(t => {
      if (t.dedupe_fingerprint && t.dedupe_fingerprint === fp) return true;
      const existingFp = buildAdvanceReferenceFingerprint({
        clientId: t.client_id,
        referenceNo: t.reference_no,
        advanceDate: t.advance_date,
        amount: t.amount_received,
      });
      return existingFp === fp;
    });

    if (byFp) {
      return {
        duplicate: true,
        reason: `Duplicate advance reference "${params.referenceNo?.trim()}" for Client ${preserveTrimmedClientId(params.clientId)} on ${params.advanceDate} (₹${round2(params.amount).toFixed(2)}).`,
        existing: byFp,
      };
    }
  }

  return { duplicate: false, reason: null };
}

/**
 * Fetches all eligible open records across BOTH Invoice Dues and Cart Due sorted strictly by:
 * 1. Record / Invoice date ASC (oldest first)
 * 2. Stable Record ID ASC (tie-breaker)
 */
export function getOrderedEligibleCandidates(params: {
  clientId: string;
  invoices: Invoice[];
  cartRecords: CartDueRecord[];
}): GlobalAdvanceCandidateRecord[] {
  if (!isValidClientId(params.clientId)) return [];
  const normKey = normalizeClientIdKey(params.clientId);

  const candidates: GlobalAdvanceCandidateRecord[] = [];

  params.invoices.forEach(inv => {
    if (normalizeClientIdKey(inv.client_id) !== normKey) return;
    const bal = round2(Number(inv.balance) || 0);
    if (bal <= 0) return;
    candidates.push({
      module: 'INVOICE_DUES',
      id: inv.id,
      recordDate: String(inv.date || '').slice(0, 10),
      refNo: inv.invoice_no,
      clientId: preserveTrimmedClientId(inv.client_id),
      clientName: inv.client_name,
      clinicOrProvider: inv.clinic_name || inv.user_name || 'Hospital Clinic',
      currentOutstanding: bal,
    });
  });

  params.cartRecords.forEach(rec => {
    if (normalizeClientIdKey(rec.client_id) !== normKey) return;
    const rem = round2(Number(rec.remaining_amount) || 0);
    if (rem <= 0) return;
    candidates.push({
      module: 'CART_DUE',
      id: rec.id,
      recordDate: String(rec.record_date || '').slice(0, 10),
      refNo: rec.sr_no ? `Cart #${rec.sr_no}` : `Cart ${rec.id.slice(0, 8)}`,
      clientId: preserveTrimmedClientId(rec.client_id),
      clientName: rec.client_name,
      clinicOrProvider: rec.provider_name || rec.resolved_clinic_name || 'Provider',
      currentOutstanding: rem,
    });
  });

  candidates.sort((a, b) => {
    if (a.recordDate !== b.recordDate) {
      return a.recordDate.localeCompare(b.recordDate);
    }
    return a.id.localeCompare(b.id);
  });

  return candidates;
}

/**
 * Computes the complete Global Client Advance Allocation Preview without mutating state.
 */
export function computeGlobalAdvancePreview(params: {
  clientId: string;
  clientName?: string;
  advanceAmount: number;
  advanceDate?: string;
  referenceNo?: string | null;
  idempotencyKey?: string | null;
  invoices: Invoice[];
  cartRecords: CartDueRecord[];
  existingTransactions?: ClientAdvanceTransaction[];
}): GlobalAdvanceAllocationPreview {
  const cleanId = preserveTrimmedClientId(params.clientId);
  const normId = normalizeClientIdKey(cleanId);
  const advAmt = round2(Math.max(0, Number(params.advanceAmount) || 0));

  const idIssue = detectClientIdIssue({
    clientId: cleanId,
    incomingClientName: params.clientName,
    invoices: params.invoices,
    cartRecords: params.cartRecords,
  });

  const dupCheck =
    params.existingTransactions && params.existingTransactions.length > 0
      ? detectDuplicateAdvanceTransaction({
          clientId: cleanId,
          amount: advAmt,
          advanceDate: params.advanceDate || new Date().toISOString().split('T')[0],
          referenceNo: params.referenceNo,
          idempotencyKey: params.idempotencyKey,
          existingTransactions: params.existingTransactions,
        })
      : { duplicate: false, reason: null };

  const candidates = idIssue.reviewRequired
    ? []
    : getOrderedEligibleCandidates({
        clientId: cleanId,
        invoices: params.invoices,
        cartRecords: params.cartRecords,
      });

  const invoiceOutstanding = round2(
    candidates
      .filter(c => c.module === 'INVOICE_DUES')
      .reduce((sum, c) => sum + c.currentOutstanding, 0)
  );
  const cartDueOutstanding = round2(
    candidates
      .filter(c => c.module === 'CART_DUE')
      .reduce((sum, c) => sum + c.currentOutstanding, 0)
  );
  const combinedOutstanding = round2(invoiceOutstanding + cartDueOutstanding);

  let remainingAdvance = idIssue.reviewRequired || dupCheck.duplicate ? 0 : advAmt;
  let proposedInvoiceAllocation = 0;
  let proposedCartDueAllocation = 0;
  const proposedLines: GlobalAdvanceProposedLine[] = [];

  for (const c of candidates) {
    if (remainingAdvance <= 0) break;
    const apply = round2(Math.min(remainingAdvance, c.currentOutstanding));
    if (apply <= 0) continue;

    const afterOutstanding = round2(Math.max(0, c.currentOutstanding - apply));
    proposedLines.push({
      module: c.module,
      recordId: c.id,
      refNo: c.refNo,
      recordDate: c.recordDate,
      clinicOrProvider: c.clinicOrProvider,
      beforeOutstanding: c.currentOutstanding,
      proposedAllocation: apply,
      afterOutstanding,
    });

    if (c.module === 'INVOICE_DUES') {
      proposedInvoiceAllocation = round2(proposedInvoiceAllocation + apply);
    } else {
      proposedCartDueAllocation = round2(proposedCartDueAllocation + apply);
    }
    remainingAdvance = round2(Math.max(0, remainingAdvance - apply));
  }

  const totalProposedAllocation = round2(proposedInvoiceAllocation + proposedCartDueAllocation);
  const remainingInvoiceOutstanding = round2(Math.max(0, invoiceOutstanding - proposedInvoiceAllocation));
  const remainingCartDueOutstanding = round2(Math.max(0, cartDueOutstanding - proposedCartDueAllocation));
  const remainingCombinedOutstanding = round2(remainingInvoiceOutstanding + remainingCartDueOutstanding);
  const excessAvailableAdvanceCredit = idIssue.reviewRequired
    ? advAmt
    : dupCheck.duplicate
    ? 0
    : round2(Math.max(0, advAmt - totalProposedAllocation));

  return {
    clientId: cleanId,
    normalizedClientId: normId,
    clientName: idIssue.resolvedClientName,
    invoiceOutstanding,
    cartDueOutstanding,
    combinedOutstanding,
    advanceAmount: advAmt,
    proposedInvoiceAllocation,
    proposedCartDueAllocation,
    totalProposedAllocation,
    remainingInvoiceOutstanding,
    remainingCartDueOutstanding,
    remainingCombinedOutstanding,
    excessAvailableAdvanceCredit,
    proposedLines,
    reviewRequired: idIssue.reviewRequired,
    reviewReason: idIssue.reviewReason,
    conflictingNames: idIssue.conflictingNames,
    duplicateDetected: dupCheck.duplicate,
    duplicateReason: dupCheck.reason,
  };
}

/**
 * Aggregates client-level Global Advance & Combined Outstanding reporting without double counting.
 */
export function buildGlobalAdvanceClientSummaries(params: {
  invoices: Invoice[];
  cartRecords: CartDueRecord[];
  transactions: ClientAdvanceTransaction[];
  allocations: ClientAdvanceAllocation[];
}): GlobalAdvanceClientSummary[] {
  const map = new Map<string, GlobalAdvanceClientSummary>();

  const ensureClient = (rawId: string | null | undefined, clientName?: string | null) => {
    const cleanId = preserveTrimmedClientId(rawId);
    const norm = normalizeClientIdKey(cleanId);
    if (!norm) return null;

    if (!map.has(norm)) {
      map.set(norm, {
        normalizedClientId: norm,
        clientIdDisplay: cleanId,
        clientName: (clientName || '').trim() || `Client ${cleanId}`,
        invoiceOutstanding: 0,
        cartDueOutstanding: 0,
        combinedOutstanding: 0,
        totalAdvanceReceived: 0,
        allocatedToInvoices: 0,
        allocatedToCartDue: 0,
        availableAdvanceCredit: 0,
        needsReviewCount: 0,
      });
    } else if (clientName && clientName.trim() && map.get(norm)!.clientName.startsWith('Client ')) {
      map.get(norm)!.clientName = clientName.trim();
    }
    return map.get(norm)!;
  };

  params.invoices.forEach(inv => {
    const bal = round2(Number(inv.balance) || 0);
    if (!isValidClientId(inv.client_id)) return;
    const entry = ensureClient(inv.client_id, inv.client_name);
    if (entry && bal > 0) {
      entry.invoiceOutstanding = round2(entry.invoiceOutstanding + bal);
    }
  });

  params.cartRecords.forEach(rec => {
    const rem = round2(Number(rec.remaining_amount) || 0);
    if (!isValidClientId(rec.client_id)) return;
    const entry = ensureClient(rec.client_id, rec.client_name);
    if (entry && rem > 0) {
      entry.cartDueOutstanding = round2(entry.cartDueOutstanding + rem);
    }
  });

  params.transactions.forEach(txn => {
    if (txn.review_status === 'REJECTED') return;
    const entry = ensureClient(txn.client_id, txn.client_name);
    if (!entry) return;
    entry.totalAdvanceReceived = round2(entry.totalAdvanceReceived + (Number(txn.amount_received) || 0));
    if (txn.review_status === 'NEEDS_REVIEW') {
      entry.needsReviewCount += 1;
    } else {
      entry.availableAdvanceCredit = round2(
        entry.availableAdvanceCredit + (Number(txn.available_amount) || 0)
      );
    }
  });

  params.allocations.forEach(alloc => {
    const entry = ensureClient(alloc.client_id);
    if (!entry) return;
    const amt = round2(Number(alloc.allocated_amount) || 0);
    if (alloc.target_module === 'INVOICE_DUES') {
      entry.allocatedToInvoices = round2(entry.allocatedToInvoices + amt);
    } else {
      entry.allocatedToCartDue = round2(entry.allocatedToCartDue + amt);
    }
  });

  const rows: GlobalAdvanceClientSummary[] = [];
  map.forEach(entry => {
    entry.combinedOutstanding = round2(entry.invoiceOutstanding + entry.cartDueOutstanding);
    if (
      entry.combinedOutstanding > 0 ||
      entry.totalAdvanceReceived > 0 ||
      entry.availableAdvanceCredit > 0 ||
      entry.needsReviewCount > 0
    ) {
      rows.push(entry);
    }
  });

  return rows.sort((a, b) => {
    if (b.availableAdvanceCredit !== a.availableAdvanceCredit) {
      return b.availableAdvanceCredit - a.availableAdvanceCredit;
    }
    return b.combinedOutstanding - a.combinedOutstanding;
  });
}

/**
 * Pure transactional state simulator for deterministic automated testing of all 12 scenarios,
 * including rollback verification and concurrent locking behavior.
 */
export interface SimulatedLedgerState {
  invoices: Invoice[];
  cartRecords: CartDueRecord[];
  transactions: ClientAdvanceTransaction[];
  allocations: ClientAdvanceAllocation[];
  auditLogs: ClientAdvanceAuditLog[];
  clientLocks: Set<string>;
}

export function simulateAtomicReceiveAndAllocate(
  state: SimulatedLedgerState,
  params: {
    clientId: string;
    clientName: string;
    amount: number;
    advanceDate?: string;
    paymentMode?: string;
    referenceNo?: string | null;
    notes?: string | null;
    sourceModule?: GlobalAdvanceSourceModule;
    idempotencyKey?: string | null;
    autoAllocate?: boolean;
    failMidAllocation?: boolean;
  }
): {
  success: boolean;
  duplicate?: boolean;
  reviewRequired?: boolean;
  reviewReason?: string | null;
  transaction?: ClientAdvanceTransaction;
  allocations: ClientAdvanceAllocation[];
  error?: string;
} {
  const amt = round2(params.amount);
  if (isNaN(amt) || amt <= 0) {
    return { success: false, allocations: [], error: 'Advance amount must be greater than zero' };
  }

  const cleanId = preserveTrimmedClientId(params.clientId);
  const normKey = normalizeClientIdKey(cleanId) || '__NO_ID__';

  if (state.clientLocks.has(normKey)) {
    return {
      success: false,
      allocations: [],
      error: 'Concurrent transaction in progress for client',
    };
  }

  // Deep snapshot for strict rollback guarantee
  const snapshot = structuredClone({
    invoices: state.invoices,
    cartRecords: state.cartRecords,
    transactions: state.transactions,
    allocations: state.allocations,
    auditLogs: state.auditLogs,
  });

  state.clientLocks.add(normKey);

  try {
    const advanceDate = params.advanceDate || new Date().toISOString().split('T')[0];

    // 1. Idempotency & duplicate reference guard
    const dup = detectDuplicateAdvanceTransaction({
      clientId: cleanId,
      amount: amt,
      advanceDate,
      referenceNo: params.referenceNo,
      idempotencyKey: params.idempotencyKey,
      existingTransactions: state.transactions,
    });
    if (dup.duplicate) {
      state.auditLogs.unshift({
        id: crypto.randomUUID(),
        advance_transaction_id: dup.existing?.id || null,
        client_id: cleanId,
        event_type: 'DUPLICATE_BLOCKED',
        details: { reason: dup.reason },
        created_at: new Date().toISOString(),
      });
      return {
        success: true,
        duplicate: true,
        transaction: dup.existing,
        allocations: [],
      };
    }

    // 2. Client ID & Ambiguity guard
    const idCheck = detectClientIdIssue({
      clientId: cleanId,
      incomingClientName: params.clientName,
      invoices: state.invoices,
      cartRecords: state.cartRecords,
    });

    const txnId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const fp = buildAdvanceReferenceFingerprint({
      clientId: cleanId,
      referenceNo: params.referenceNo,
      advanceDate,
      amount: amt,
    });

    if (idCheck.reviewRequired) {
      const flaggedTxn: ClientAdvanceTransaction = {
        id: txnId,
        client_id: cleanId,
        client_name: idCheck.resolvedClientName,
        amount_received: amt,
        allocated_amount: 0,
        available_amount: amt,
        advance_date: advanceDate,
        payment_mode: params.paymentMode || 'UPI',
        reference_no: params.referenceNo || null,
        notes: params.notes || null,
        source_module: params.sourceModule || 'MANUAL',
        idempotency_key: params.idempotencyKey || null,
        dedupe_fingerprint: fp,
        review_status: 'NEEDS_REVIEW',
        review_reason:
          idCheck.reviewReason === 'AMBIGUOUS_CLIENT_ID'
            ? `Conflicting names: ${idCheck.conflictingNames.join(' vs ')}`
            : 'Missing or invalid Client ID',
        created_at: nowIso,
        updated_at: nowIso,
      };
      state.transactions.unshift(flaggedTxn);
      state.auditLogs.unshift({
        id: crypto.randomUUID(),
        advance_transaction_id: txnId,
        client_id: cleanId,
        event_type: 'FLAGGED_FOR_REVIEW',
        details: {
          reason: idCheck.reviewReason,
          conflictingNames: idCheck.conflictingNames,
        },
        created_at: nowIso,
      });
      return {
        success: true,
        reviewRequired: true,
        reviewReason: idCheck.reviewReason,
        transaction: flaggedTxn,
        allocations: [],
      };
    }

    // 3. Atomic allocation oldest-first across both modules
    const newAllocations: ClientAdvanceAllocation[] = [];
    let allocatedTotal = 0;
    let remainingAdvance = amt;

    if (params.autoAllocate !== false) {
      const ordered = getOrderedEligibleCandidates({
        clientId: cleanId,
        invoices: state.invoices,
        cartRecords: state.cartRecords,
      });

      for (let i = 0; i < ordered.length; i++) {
        if (remainingAdvance <= 0) break;
        const target = ordered[i];
        const apply = round2(Math.min(remainingAdvance, target.currentOutstanding));
        if (apply <= 0) continue;

        if (params.failMidAllocation && i === 0) {
          throw new Error('Simulated mid-transaction failure');
        }

        if (target.module === 'INVOICE_DUES') {
          const inv = state.invoices.find(x => x.id === target.id)!;
          const nextBal = round2(Math.max(0, Number(inv.balance) - apply));
          inv.balance = nextBal;
          inv.status = nextBal === 0 ? 'Paid' : 'Partial';
          inv.updated_at = nowIso;
        } else {
          const rec = state.cartRecords.find(x => x.id === target.id)!;
          const nextPaid = round2(Number(rec.paid_amount) + apply);
          const nextRem = round2(Math.max(0, Number(rec.remaining_amount) - apply));
          rec.paid_amount = nextPaid;
          rec.remaining_amount = nextRem;
          rec.status = nextRem === 0 ? 'Paid' : 'Partial';
          rec.updated_at = nowIso;
        }

        const alloc: ClientAdvanceAllocation = {
          id: crypto.randomUUID(),
          advance_transaction_id: txnId,
          client_id: cleanId,
          target_module: target.module,
          target_record_id: target.id,
          target_record_ref: target.refNo,
          target_record_date: target.recordDate,
          allocated_amount: apply,
          allocation_date: advanceDate,
          notes: params.notes || `Global auto-allocation (${target.module})`,
          created_at: nowIso,
        };
        newAllocations.push(alloc);
        state.allocations.unshift(alloc);
        allocatedTotal = round2(allocatedTotal + apply);
        remainingAdvance = round2(Math.max(0, remainingAdvance - apply));
      }
    }

    const txn: ClientAdvanceTransaction = {
      id: txnId,
      client_id: cleanId,
      client_name: idCheck.resolvedClientName,
      amount_received: amt,
      allocated_amount: allocatedTotal,
      available_amount: round2(amt - allocatedTotal),
      advance_date: advanceDate,
      payment_mode: params.paymentMode || 'UPI',
      reference_no: params.referenceNo || null,
      notes: params.notes || null,
      source_module: params.sourceModule || 'MANUAL',
      idempotency_key: params.idempotencyKey || null,
      dedupe_fingerprint: fp,
      review_status: 'CLEAR',
      created_at: nowIso,
      updated_at: nowIso,
    };

    state.transactions.unshift(txn);
    state.auditLogs.unshift({
      id: crypto.randomUUID(),
      advance_transaction_id: txnId,
      client_id: cleanId,
      event_type: allocatedTotal > 0 ? 'ALLOCATED' : 'ADVANCE_RECEIVED',
      details: {
        amount_received: amt,
        allocated_amount: allocatedTotal,
        available_amount: txn.available_amount,
        allocation_count: newAllocations.length,
      },
      created_at: nowIso,
    });

    return {
      success: true,
      transaction: txn,
      allocations: newAllocations,
    };
  } catch (err: unknown) {
    // Full rollback on failure
    state.invoices = snapshot.invoices;
    state.cartRecords = snapshot.cartRecords;
    state.transactions = snapshot.transactions;
    state.allocations = snapshot.allocations;
    state.auditLogs = snapshot.auditLogs;
    return {
      success: false,
      allocations: [],
      error: err instanceof Error ? err.message : 'Transaction rolled back',
    };
  } finally {
    state.clientLocks.delete(normKey);
  }
}

export function simulateAllocateExistingAdvance(
  state: SimulatedLedgerState,
  params: {
    transactionId: string;
    maxAmount?: number;
    notes?: string;
    failMidAllocation?: boolean;
  }
): {
  success: boolean;
  transaction?: ClientAdvanceTransaction;
  allocations: ClientAdvanceAllocation[];
  error?: string;
} {
  const existing = state.transactions.find(t => t.id === params.transactionId);
  if (!existing) {
    return { success: false, allocations: [], error: 'Advance transaction not found' };
  }
  if (existing.review_status === 'NEEDS_REVIEW' || existing.review_status === 'REJECTED') {
    return { success: false, allocations: [], error: 'Advance requires manual review approval first' };
  }
  if (existing.available_amount <= 0) {
    return { success: false, allocations: [], error: 'No available credit left on this advance' };
  }

  const normKey = normalizeClientIdKey(existing.client_id);
  if (state.clientLocks.has(normKey)) {
    return { success: false, allocations: [], error: 'Concurrent lock active for client' };
  }

  const snapshot = structuredClone({
    invoices: state.invoices,
    cartRecords: state.cartRecords,
    transactions: state.transactions,
    allocations: state.allocations,
    auditLogs: state.auditLogs,
  });
  state.clientLocks.add(normKey);

  try {
    const budget = round2(
      Math.min(
        existing.available_amount,
        params.maxAmount !== undefined ? Math.max(0, params.maxAmount) : existing.available_amount
      )
    );
    let remaining = budget;
    let allocatedNow = 0;
    const createdAllocs: ClientAdvanceAllocation[] = [];
    const nowIso = new Date().toISOString();
    const today = nowIso.split('T')[0];

    const ordered = getOrderedEligibleCandidates({
      clientId: existing.client_id,
      invoices: state.invoices,
      cartRecords: state.cartRecords,
    });

    for (let i = 0; i < ordered.length; i++) {
      if (remaining <= 0) break;
      const target = ordered[i];
      const apply = round2(Math.min(remaining, target.currentOutstanding));
      if (apply <= 0) continue;

      if (params.failMidAllocation && i === 0) {
        throw new Error('Simulated mid-allocation rollback');
      }

      if (target.module === 'INVOICE_DUES') {
        const inv = state.invoices.find(x => x.id === target.id)!;
        const nextBal = round2(Math.max(0, Number(inv.balance) - apply));
        inv.balance = nextBal;
        inv.status = nextBal === 0 ? 'Paid' : 'Partial';
        inv.updated_at = nowIso;
      } else {
        const rec = state.cartRecords.find(x => x.id === target.id)!;
        rec.paid_amount = round2(Number(rec.paid_amount) + apply);
        const nextRem = round2(Math.max(0, Number(rec.remaining_amount) - apply));
        rec.remaining_amount = nextRem;
        rec.status = nextRem === 0 ? 'Paid' : 'Partial';
        rec.updated_at = nowIso;
      }

      const alloc: ClientAdvanceAllocation = {
        id: crypto.randomUUID(),
        advance_transaction_id: existing.id,
        client_id: existing.client_id,
        target_module: target.module,
        target_record_id: target.id,
        target_record_ref: target.refNo,
        target_record_date: target.recordDate,
        allocated_amount: apply,
        allocation_date: today,
        notes: params.notes || `Allocated available credit to ${target.module}`,
        created_at: nowIso,
      };
      createdAllocs.push(alloc);
      state.allocations.unshift(alloc);
      allocatedNow = round2(allocatedNow + apply);
      remaining = round2(Math.max(0, remaining - apply));
    }

    const txnRef = state.transactions.find(t => t.id === existing.id)!;
    txnRef.allocated_amount = round2(txnRef.allocated_amount + allocatedNow);
    txnRef.available_amount = round2(txnRef.amount_received - txnRef.allocated_amount);
    txnRef.updated_at = nowIso;

    if (allocatedNow > 0) {
      state.auditLogs.unshift({
        id: crypto.randomUUID(),
        advance_transaction_id: txnRef.id,
        client_id: txnRef.client_id,
        event_type: 'ALLOCATED',
        details: {
          allocated_now: allocatedNow,
          remaining_available: txnRef.available_amount,
        },
        created_at: nowIso,
      });
    }

    return {
      success: true,
      transaction: txnRef,
      allocations: createdAllocs,
    };
  } catch (err: unknown) {
    state.invoices = snapshot.invoices;
    state.cartRecords = snapshot.cartRecords;
    state.transactions = snapshot.transactions;
    state.allocations = snapshot.allocations;
    state.auditLogs = snapshot.auditLogs;
    return {
      success: false,
      allocations: [],
      error: err instanceof Error ? err.message : 'Rollback',
    };
  } finally {
    state.clientLocks.delete(normKey);
  }
}
