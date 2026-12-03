import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  CartDueRecord,
  ClientAdvanceTransaction,
  ClientAdvanceAllocation,
  ClientAdvanceAuditLog,
  ManualTargetAllocationInput,
  GlobalAdvanceAllocationPreview,
  GlobalAdvanceClientSummary,
  GlobalAdvanceSourceModule,
} from '../types';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { useDues } from './DuesContext';
import { useCartDue } from './CartDueContext';
import {
  round2,
  computeGlobalAdvancePreview,
  buildGlobalAdvanceClientSummaries,
  preserveTrimmedClientId,
  normalizeClientIdKey,
  isValidClientId,
} from '../services/globalAdvanceEngine';

const isRpcMissingError = (err: { code?: string; message?: string } | null | undefined) => {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === 'PGRST202' ||
    err.code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('schema cache')
  );
};

const isMissingTableError = (err: { code?: string; message?: string } | null | undefined) => {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return err.code === '42P01' || err.code === 'PGRST205' || msg.includes('does not exist') || msg.includes('could not find the table');
};

export interface GlobalAdvanceTotals {
  totalInvoiceDuesOutstanding: number;
  totalCartDueOutstanding: number;
  combinedClientOutstanding: number;
  totalAdvanceReceived: number;
  totalAllocatedToInvoices: number;
  totalAllocatedToCartDue: number;
  totalAvailableAdvanceCredit: number;
  needsReviewCount: number;
  readyToAllocateCount: number;
}

interface GlobalAdvanceContextType {
  transactions: ClientAdvanceTransaction[];
  allocations: ClientAdvanceAllocation[];
  auditLogs: ClientAdvanceAuditLog[];
  clientSummaries: GlobalAdvanceClientSummary[];
  totals: GlobalAdvanceTotals;
  loading: boolean;
  schemaReady: boolean;
  syncError: string | null;
  legacyAvailableCreditTotal: number;
  legacyAccountsCount: number;
  refreshGlobalAdvances: () => Promise<void>;
  previewAdvance: (params: {
    clientId: string;
    clientName?: string;
    advanceAmount: number;
    advanceDate?: string;
    referenceNo?: string | null;
    idempotencyKey?: string | null;
    extraCartRecords?: CartDueRecord[];
  }) => GlobalAdvanceAllocationPreview;
  receiveAndAllocateAdvance: (params: {
    clientId: string;
    clientName: string;
    amount: number;
    advanceDate?: string;
    paymentMode?: string;
    referenceNo?: string | null;
    notes?: string | null;
    sourceModule?: GlobalAdvanceSourceModule;
    sourceBatchId?: string | null;
    sourceRecordId?: string | null;
    idempotencyKey?: string | null;
    autoAllocate?: boolean;
    deferSync?: boolean;
  }) => Promise<{
    success: boolean;
    duplicate?: boolean;
    duplicateReason?: string;
    reviewRequired?: boolean;
    reviewReason?: string;
    transaction?: ClientAdvanceTransaction;
    allocations?: ClientAdvanceAllocation[];
    invoiceAllocated?: number;
    cartAllocated?: number;
    allocatedTotal?: number;
    availableAmount?: number;
    error?: string;
  }>;
  allocateExistingAdvance: (params: {
    transactionId: string;
    maxAmount?: number;
    notes?: string;
    idempotencyKey?: string;
    targetAllocations?: ManualTargetAllocationInput[];
  }) => Promise<{
    success: boolean;
    allocatedTotal?: number;
    allocations?: ClientAdvanceAllocation[];
    error?: string;
  }>;
  reverseAllocation: (params: {
    allocationId: string;
    reason?: string;
  }) => Promise<{
    success: boolean;
    error?: string;
  }>;
  resolveAdvanceReview: (params: {
    transactionId: string;
    resolvedClientId: string;
    action: 'APPROVE' | 'REJECT';
    autoAllocate?: boolean;
  }) => Promise<{
    success: boolean;
    error?: string;
  }>;
  reprocessUnallocatedAdvances: () => Promise<{
    success: boolean;
    processedCount?: number;
    totalAllocated?: number;
    error?: string;
  }>;
  syncAllModules: () => Promise<void>;
  reconcileLegacyAdvances: () => Promise<{
    success: boolean;
    migratedCount?: number;
    migratedAmount?: number;
    error?: string;
  }>;
}

const GlobalAdvanceContext = createContext<GlobalAdvanceContextType | undefined>(undefined);

export const GlobalAdvanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, session } = useAuth();
  const isDemoMode = !session?.user;
  const { invoices, refreshData: refreshDues } = useDues();
  const { records: cartRecords, advanceCredits: legacyCartCredits, refreshData: refreshCartData } = useCartDue();

  const [transactions, setTransactions] = useState<ClientAdvanceTransaction[]>([]);
  const [allocations, setAllocations] = useState<ClientAdvanceAllocation[]>([]);
  const [auditLogs, setAuditLogs] = useState<ClientAdvanceAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  const requireAuthSession = async () => {
    if (isDemoMode || !user) {
      return { error: 'Authenticated Supabase session required. Sign out of Demo mode and sign in with a portal account.' };
    }
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) {
      return { error: error?.message || 'Supabase session expired. Please sign in again.' };
    }
    return { user: data.session.user };
  };

  const fetchGlobalAdvances = useCallback(async () => {
    setLoading(true);
    setSyncError(null);
    try {
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session?.user || isDemoMode) {
        setTransactions([]);
        setAllocations([]);
        setAuditLogs([]);
        setLoading(false);
        return;
      }

      const [txnRes, allocRes, auditRes] = await Promise.all([
        supabase
          .from('client_advance_transactions')
          .select('*')
          .order('advance_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('client_advance_allocations')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('client_advance_audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      if (txnRes.error) {
        if (isMissingTableError(txnRes.error)) {
          setSchemaReady(false);
          setSyncError('Central Global Client Advance tables not yet created in Supabase. Run Global Advance SQL in Settings & SQL.');
        } else {
          setSyncError(txnRes.error.message);
        }
        setTransactions([]);
        setAllocations([]);
        setAuditLogs([]);
        setLoading(false);
        return;
      }

      setSchemaReady(true);
      setTransactions(
        (txnRes.data || []).map((t: Record<string, unknown>) => ({
          ...(t as unknown as ClientAdvanceTransaction),
          amount_received: Number(t.amount_received) || 0,
          allocated_amount: Number(t.allocated_amount) || 0,
          available_amount: Number(t.available_amount) || 0,
        }))
      );
      setAllocations(
        (allocRes.data || []).map((a: Record<string, unknown>) => ({
          ...(a as unknown as ClientAdvanceAllocation),
          original_outstanding:
            a.original_outstanding !== null && a.original_outstanding !== undefined
              ? Number(a.original_outstanding)
              : null,
          allocated_amount: Number(a.allocated_amount) || 0,
          remaining_outstanding:
            a.remaining_outstanding !== null && a.remaining_outstanding !== undefined
              ? Number(a.remaining_outstanding)
              : null,
          status: a.status === 'REVERSED' ? 'REVERSED' : 'ACTIVE',
        }))
      );
      setAuditLogs((auditRes.data || []) as ClientAdvanceAuditLog[]);
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to load Global Advance Ledger.');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode]);

  useEffect(() => {
    fetchGlobalAdvances();
  }, [fetchGlobalAdvances, user?.id]);

  const legacyOpenCredits = useMemo(
    () => legacyCartCredits.filter(c => (Number(c.available_credit) || 0) > 0),
    [legacyCartCredits]
  );

  const legacyAvailableCreditTotal = useMemo(
    () => round2(legacyOpenCredits.reduce((sum, c) => sum + (Number(c.available_credit) || 0), 0)),
    [legacyOpenCredits]
  );

  const clientSummaries = useMemo(
    () =>
      buildGlobalAdvanceClientSummaries({
        invoices,
        cartRecords,
        transactions,
        allocations,
      }),
    [invoices, cartRecords, transactions, allocations]
  );

  const totals = useMemo<GlobalAdvanceTotals>(() => {
    const totalInvoiceDuesOutstanding = round2(
      invoices.reduce((sum, inv) => sum + Math.max(0, Number(inv.balance) || 0), 0)
    );
    const totalCartDueOutstanding = round2(
      cartRecords.reduce((sum, rec) => sum + Math.max(0, Number(rec.remaining_amount) || 0), 0)
    );
    const combinedClientOutstanding = round2(totalInvoiceDuesOutstanding + totalCartDueOutstanding);

    const activeTxns = transactions.filter(t => t.review_status !== 'REJECTED');
    const totalAdvanceReceived = round2(
      activeTxns.reduce((sum, t) => sum + (Number(t.amount_received) || 0), 0)
    );
    const activeAllocs = allocations.filter(a => a.status !== 'REVERSED');
    const totalAllocatedToInvoices = round2(
      activeAllocs
        .filter(a => a.target_module === 'INVOICE_DUES')
        .reduce((sum, a) => sum + (Number(a.allocated_amount) || 0), 0)
    );
    const totalAllocatedToCartDue = round2(
      activeAllocs
        .filter(a => a.target_module === 'CART_DUE')
        .reduce((sum, a) => sum + (Number(a.allocated_amount) || 0), 0)
    );
    const totalAvailableAdvanceCredit = round2(
      activeTxns
        .filter(t => t.review_status !== 'NEEDS_REVIEW')
        .reduce((sum, t) => sum + Math.max(0, Number(t.available_amount) || 0), 0)
    );
    const needsReviewCount = transactions.filter(t => t.review_status === 'NEEDS_REVIEW').length;

    // Count CLEAR/APPROVED transactions with available_amount > 0 whose client has combined outstanding > 0
    const openByNormClient = new Map<string, number>();
    clientSummaries.forEach(cs => {
      openByNormClient.set(cs.normalizedClientId, cs.combinedOutstanding);
    });
    const readyToAllocateCount = activeTxns.filter(t => {
      if (t.review_status === 'NEEDS_REVIEW' || t.available_amount <= 0) return false;
      const norm = normalizeClientIdKey(t.client_id);
      return (openByNormClient.get(norm) || 0) > 0;
    }).length;

    return {
      totalInvoiceDuesOutstanding,
      totalCartDueOutstanding,
      combinedClientOutstanding,
      totalAdvanceReceived,
      totalAllocatedToInvoices,
      totalAllocatedToCartDue,
      totalAvailableAdvanceCredit,
      needsReviewCount,
      readyToAllocateCount,
    };
  }, [invoices, cartRecords, transactions, allocations, clientSummaries]);

  const previewAdvance: GlobalAdvanceContextType['previewAdvance'] = useCallback(
    params =>
      computeGlobalAdvancePreview({
        clientId: params.clientId,
        clientName: params.clientName,
        advanceAmount: params.advanceAmount,
        advanceDate: params.advanceDate,
        referenceNo: params.referenceNo,
        idempotencyKey: params.idempotencyKey,
        invoices,
        cartRecords: params.extraCartRecords && params.extraCartRecords.length > 0
          ? [...cartRecords, ...params.extraCartRecords]
          : cartRecords,
        existingTransactions: transactions,
      }),
    [invoices, cartRecords, transactions]
  );

  const syncAllModules = async () => {
    await Promise.all([refreshDues(), refreshCartData(), fetchGlobalAdvances()]);
  };

  const receiveAndAllocateAdvance: GlobalAdvanceContextType['receiveAndAllocateAdvance'] = async params => {
    const auth = await requireAuthSession();
    if (auth.error) return { success: false, error: auth.error };

    const amt = round2(params.amount);
    if (isNaN(amt) || amt <= 0) {
      return { success: false, error: 'Advance amount must be greater than zero.' };
    }

    const cleanId = preserveTrimmedClientId(params.clientId);
    const idem = params.idempotencyKey || crypto.randomUUID();

    const { data, error } = await supabase.rpc('global_receive_and_allocate_advance', {
      p_client_id: cleanId,
      p_client_name: params.clientName.trim() || (isValidClientId(cleanId) ? `Client ${cleanId}` : 'Unknown Client'),
      p_amount: amt,
      p_advance_date: params.advanceDate || new Date().toISOString().split('T')[0],
      p_payment_mode: params.paymentMode || 'UPI',
      p_reference_no: params.referenceNo?.trim() || null,
      p_notes: params.notes?.trim() || null,
      p_source_module: params.sourceModule || 'MANUAL',
      p_source_batch_id: params.sourceBatchId || null,
      p_source_record_id: params.sourceRecordId || null,
      p_idempotency_key: idem,
      p_auto_allocate: params.autoAllocate !== false,
    });

    if (error) {
      if (isRpcMissingError(error)) {
        return {
          success: false,
          error:
            'Global Client Advance PostgreSQL RPCs are not installed yet. Open Settings & SQL, run the Global Advance SQL migration, and retry.',
        };
      }
      return { success: false, error: error.message };
    }

    if (!params.deferSync) {
      await syncAllModules();
    }

    const txn = data?.transaction as ClientAdvanceTransaction | undefined;
    const invAlloc = Number(data?.invoice_allocated) || 0;
    const cartAlloc = Number(data?.cart_allocated) || 0;
    const allocatedTotal = round2(
      txn?.allocated_amount !== undefined ? Number(txn.allocated_amount) || 0 : invAlloc + cartAlloc
    );
    const availableAmount = round2(
      txn?.available_amount !== undefined
        ? Number(txn.available_amount) || 0
        : Math.max(0, amt - allocatedTotal)
    );

    return {
      success: true,
      duplicate: Boolean(data?.duplicate),
      duplicateReason: data?.duplicate_reason,
      reviewRequired: Boolean(data?.review_required),
      reviewReason: data?.review_reason,
      transaction: txn,
      allocations: (data?.allocations || []) as ClientAdvanceAllocation[],
      invoiceAllocated: invAlloc,
      cartAllocated: cartAlloc,
      allocatedTotal,
      availableAmount,
    };
  };

  const allocateExistingAdvance: GlobalAdvanceContextType['allocateExistingAdvance'] = async params => {
    const auth = await requireAuthSession();
    if (auth.error) return { success: false, error: auth.error };

    const targetPayload =
      params.targetAllocations && params.targetAllocations.length > 0
        ? params.targetAllocations.map(t => ({
            module: t.module,
            record_id: t.recordId,
            amount: round2(t.amount),
          }))
        : null;

    let rpcRes = await supabase.rpc('global_allocate_existing_advance', {
      p_transaction_id: params.transactionId,
      p_max_amount: params.maxAmount !== undefined ? round2(params.maxAmount) : null,
      p_idempotency_key: params.idempotencyKey || crypto.randomUUID(),
      p_notes: params.notes?.trim() || null,
      p_target_allocations: targetPayload,
    });

    // Backward-compatible retry ONLY in auto oldest-first mode if DB still has 4-arg signature
    if (rpcRes.error && isRpcMissingError(rpcRes.error) && !targetPayload) {
      rpcRes = await supabase.rpc('global_allocate_existing_advance', {
        p_transaction_id: params.transactionId,
        p_max_amount: params.maxAmount !== undefined ? round2(params.maxAmount) : null,
        p_idempotency_key: params.idempotencyKey || crypto.randomUUID(),
        p_notes: params.notes?.trim() || null,
      });
    }

    if (rpcRes.error) {
      if (isRpcMissingError(rpcRes.error)) {
        return {
          success: false,
          error:
            'Updated Global Client Advance RPCs are not installed yet. Run the Global Advance SQL migration in Settings & SQL.',
        };
      }
      return { success: false, error: rpcRes.error.message };
    }

    await syncAllModules();
    return {
      success: true,
      allocatedTotal: Number(rpcRes.data?.allocated_total) || 0,
      allocations: (rpcRes.data?.allocations || []) as ClientAdvanceAllocation[],
    };
  };

  const reverseAllocation: GlobalAdvanceContextType['reverseAllocation'] = async params => {
    const auth = await requireAuthSession();
    if (auth.error) return { success: false, error: auth.error };

    const { error } = await supabase.rpc('global_reverse_advance_allocation', {
      p_allocation_id: params.allocationId,
      p_reason: params.reason?.trim() || null,
    });

    if (error) {
      if (isRpcMissingError(error)) {
        return {
          success: false,
          error:
            'Allocation Reversal RPC (global_reverse_advance_allocation) is not installed yet. Run the updated Global Advance SQL migration in Settings & SQL.',
        };
      }
      return { success: false, error: error.message };
    }

    await syncAllModules();
    return { success: true };
  };

  const resolveAdvanceReview: GlobalAdvanceContextType['resolveAdvanceReview'] = async params => {
    const auth = await requireAuthSession();
    if (auth.error) return { success: false, error: auth.error };

    const { error } = await supabase.rpc('global_resolve_advance_review', {
      p_transaction_id: params.transactionId,
      p_resolved_client_id: preserveTrimmedClientId(params.resolvedClientId),
      p_action: params.action,
      p_auto_allocate: params.autoAllocate !== false,
    });

    if (error) {
      if (isRpcMissingError(error)) {
        return {
          success: false,
          error: 'Global Client Advance RPCs are not installed yet. Run Global Advance SQL in Settings & SQL.',
        };
      }
      return { success: false, error: error.message };
    }

    await syncAllModules();
    return { success: true };
  };

  const reconcileLegacyAdvances: GlobalAdvanceContextType['reconcileLegacyAdvances'] = async () => {
    const auth = await requireAuthSession();
    if (auth.error) return { success: false, error: auth.error };

    const { data, error } = await supabase.rpc('reconcile_legacy_advances_to_central_ledger');
    if (error) {
      if (isRpcMissingError(error)) {
        return {
          success: false,
          error: 'Reconciliation RPC not installed yet. Run Global Advance SQL in Settings & SQL.',
        };
      }
      return { success: false, error: error.message };
    }

    await syncAllModules();
    return {
      success: true,
      migratedCount: Number(data?.migrated_count) || 0,
      migratedAmount: Number(data?.migrated_amount) || 0,
    };
  };

  const reprocessUnallocatedAdvances: GlobalAdvanceContextType['reprocessUnallocatedAdvances'] = async () => {
    const auth = await requireAuthSession();
    if (auth.error) return { success: false, error: auth.error };

    const { data, error } = await supabase.rpc('global_reprocess_unallocated_advances');
    if (error) {
      if (isRpcMissingError(error)) {
        return {
          success: false,
          error:
            'Recovery RPC (global_reprocess_unallocated_advances) is not installed yet. Copy and run the updated Global Advance SQL in Settings & SQL first.',
        };
      }
      return { success: false, error: error.message };
    }

    await syncAllModules();
    return {
      success: true,
      processedCount: Number(data?.processed_count) || 0,
      totalAllocated: Number(data?.total_allocated) || 0,
    };
  };

  return (
    <GlobalAdvanceContext.Provider
      value={{
        transactions,
        allocations,
        auditLogs,
        clientSummaries,
        totals,
        loading,
        schemaReady,
        syncError,
        legacyAvailableCreditTotal,
        legacyAccountsCount: legacyOpenCredits.length,
        refreshGlobalAdvances: fetchGlobalAdvances,
        previewAdvance,
        receiveAndAllocateAdvance,
        allocateExistingAdvance,
        reverseAllocation,
        resolveAdvanceReview,
        reprocessUnallocatedAdvances,
        syncAllModules,
        reconcileLegacyAdvances,
      }}
    >
      {children}
    </GlobalAdvanceContext.Provider>
  );
};

export function useGlobalAdvance(): GlobalAdvanceContextType {
  const ctx = useContext(GlobalAdvanceContext);
  if (!ctx) {
    throw new Error('useGlobalAdvance must be used within a GlobalAdvanceProvider');
  }
  return ctx;
}
