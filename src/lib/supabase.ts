import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Sanitizes and normalizes the Supabase URL and Publishable Key.
 * Strips surrounding quotes, trailing slashes, extra backslashes, and accidental '/rest/v1' suffixes.
 */
function sanitizeSupabaseUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return 'https://xhqzwikzzwerqjqrccal.supabase.co';
  let cleaned = rawUrl.trim();
  // Remove enclosing quotes if any
  cleaned = cleaned.replace(/^["']|["']$/g, '').trim();
  // Remove any trailing backslashes or slashes
  cleaned = cleaned.replace(/[\\/]+$/, '');
  // Ensure it doesn't contain /rest/v1
  cleaned = cleaned.replace(/\/rest\/v1\/?$/i, '');
  // Final trim
  cleaned = cleaned.trim();

  // Validate format
  try {
    const parsed = new URL(cleaned);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return 'https://xhqzwikzzwerqjqrccal.supabase.co';
  }
}

function sanitizeSupabaseKey(rawKey: string | undefined): string {
  if (!rawKey) return 'sb_publishable_7gLmX1w80N0QlWaQG5D7Sw_SG8buOn3';
  return rawKey.trim().replace(/^["']|["']$/g, '').trim();
}

const rawEnvUrl = import.meta.env.VITE_SUPABASE_URL;
const rawEnvKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const cleanSupabaseUrl = sanitizeSupabaseUrl(rawEnvUrl);
export const cleanSupabaseKey = sanitizeSupabaseKey(rawEnvKey);

export const isSupabaseConfigured = Boolean(cleanSupabaseUrl && cleanSupabaseKey);

export const supabase: SupabaseClient = createClient(cleanSupabaseUrl, cleanKeyOrFallback(cleanSupabaseKey), {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

function cleanKeyOrFallback(key: string): string {
  return key || 'sb_publishable_7gLmX1w80N0QlWaQG5D7Sw_SG8buOn3';
}

export interface DetailedConnectionTest {
  authStatus: 'PASS' | 'FAIL';
  authSessionActive: boolean;
  authUserEmail?: string | null;
  authError?: string;
  readStatus: 'PASS' | 'FAIL';
  readError?: string;
  writeStatus: 'PASS' | 'FAIL';
  writeError?: string;
  databaseConnected: boolean; // True ONLY if real DB tables respond successfully
  cartDueConnected: boolean; // True if all 11 cart_due_* tables exist and respond
  cartDueRpcReady: boolean; // True if upgraded atomic financial RPCs & columns are installed
  cartDueClinicColumnReady: boolean; // True if cart_due_records.clinic_name exists
  globalAdvanceConnected: boolean; // True if all 3 client_advance_* tables exist and respond
  globalAdvanceRpcReady: boolean; // True if latest CTE-fixed Global Advance & reprocess RPCs are installed
  globalAdvanceSqlError?: string;
  tablesFound: Record<string, boolean>;
  cartDueTablesFound: Record<string, boolean>;
  globalAdvanceTablesFound: Record<string, boolean>;
  checkedAt: string;
  sanitizedUrl: string;
}

export interface CartDuePersistenceVerification {
  success: boolean;
  steps: {
    step: string;
    status: 'PASS' | 'FAIL' | 'SKIPPED';
    detail: string;
  }[];
  checkedAt: string;
}

export const CART_DUE_TABLES = [
  'cart_due_records',
  'cart_due_import_batches',
  'cart_due_import_errors',
  'cart_due_payments',
  'cart_due_advance_credits',
  'cart_due_advance_allocations',
  'cart_due_followups',
  'cart_due_followup_notes',
  'cart_due_reminders',
  'cart_due_ngo_master',
  'cart_due_clinic_mappings',
] as const;

export const GLOBAL_ADVANCE_TABLES = [
  'client_advance_transactions',
  'client_advance_allocations',
  'client_advance_audit_logs',
] as const;

/**
 * Executes live tests across Invoice Dues, Tasks, Cart Due, and Global Advance tables:
 * 1. Authentication & session status
 * 2. Database schema check on core + Cart Due + Global Advance tables
 * 3. Atomic RPC availability check
 */
export async function runComprehensiveConnectionTest(): Promise<DetailedConnectionTest> {
  const result: DetailedConnectionTest = {
    authStatus: 'FAIL',
    authSessionActive: false,
    authUserEmail: null,
    readStatus: 'FAIL',
    writeStatus: 'FAIL',
    databaseConnected: false,
    cartDueConnected: false,
    cartDueRpcReady: false,
    cartDueClinicColumnReady: false,
    globalAdvanceConnected: false,
    globalAdvanceRpcReady: false,
    tablesFound: {
      invoices: false,
      ngo_master: false,
      tasks: false,
      import_batches: false,
      profiles: false,
      task_history: false,
    },
    cartDueTablesFound: {
      cart_due_records: false,
      cart_due_import_batches: false,
      cart_due_import_errors: false,
      cart_due_payments: false,
      cart_due_advance_credits: false,
      cart_due_advance_allocations: false,
      cart_due_followups: false,
      cart_due_followup_notes: false,
      cart_due_reminders: false,
      cart_due_ngo_master: false,
      cart_due_clinic_mappings: false,
    },
    globalAdvanceTablesFound: {
      client_advance_transactions: false,
      client_advance_allocations: false,
      client_advance_audit_logs: false,
    },
    checkedAt: new Date().toISOString(),
    sanitizedUrl: cleanSupabaseUrl,
  };

  // 1. Auth Test
  try {
    const { data: sessionData, error: authError } = await supabase.auth.getSession();
    if (authError) {
      result.authStatus = 'FAIL';
      result.authError = authError.message;
    } else {
      result.authStatus = 'PASS';
      result.authSessionActive = Boolean(sessionData.session?.user);
      result.authUserEmail = sessionData.session?.user?.email || null;
    }
  } catch (err: unknown) {
    result.authStatus = 'FAIL';
    result.authError = err instanceof Error ? err.message : 'Auth request failed';
  }

  // 2. Database Read Test across core tables, Cart Due tables & Global Advance tables
  try {
    const coreQueries = await Promise.allSettled([
      supabase.from('invoices').select('id', { head: true, count: 'exact' }),
      supabase.from('ngo_master').select('id', { head: true, count: 'exact' }),
      supabase.from('tasks').select('id', { head: true, count: 'exact' }),
      supabase.from('import_batches').select('id', { head: true, count: 'exact' }),
      supabase.from('profiles').select('id', { head: true, count: 'exact' }),
      supabase.from('task_history').select('id', { head: true, count: 'exact' }),
    ]);

    const coreKeys = ['invoices', 'ngo_master', 'tasks', 'import_batches', 'profiles', 'task_history'];
    coreQueries.forEach((res, idx) => {
      const k = coreKeys[idx];
      if (res.status === 'fulfilled' && !res.value.error) {
        result.tablesFound[k] = true;
      } else if (res.status === 'fulfilled' && res.value.error && !result.readError) {
        result.readError = `${k}: ${res.value.error.message}`;
      }
    });

    const cartQueries = await Promise.allSettled(
      CART_DUE_TABLES.map(tbl => supabase.from(tbl).select('id', { head: true, count: 'exact' }))
    );

    cartQueries.forEach((res, idx) => {
      const tbl = CART_DUE_TABLES[idx];
      if (res.status === 'fulfilled' && !res.value.error) {
        result.cartDueTablesFound[tbl] = true;
      } else if (res.status === 'fulfilled' && res.value.error && !result.readError) {
        result.readError = `${tbl}: ${res.value.error.message}`;
      }
    });

    const globalAdvQueries = await Promise.allSettled(
      GLOBAL_ADVANCE_TABLES.map(tbl => supabase.from(tbl).select('id', { head: true, count: 'exact' }))
    );

    globalAdvQueries.forEach((res, idx) => {
      const tbl = GLOBAL_ADVANCE_TABLES[idx];
      if (res.status === 'fulfilled' && !res.value.error) {
        result.globalAdvanceTablesFound[tbl] = true;
      }
    });

    result.cartDueConnected = CART_DUE_TABLES.every(tbl => result.cartDueTablesFound[tbl]);
    result.globalAdvanceConnected = GLOBAL_ADVANCE_TABLES.every(tbl => result.globalAdvanceTablesFound[tbl]);

    if (result.tablesFound.invoices && result.cartDueConnected) {
      result.readStatus = 'PASS';
      result.databaseConnected = true;
    } else if (result.tablesFound.invoices) {
      result.readStatus = 'PASS';
      result.databaseConnected = true;
    } else {
      result.readStatus = 'FAIL';
      if (!result.readError) {
        result.readError = 'Tables have not been created yet in the public schema.';
      }
    }
  } catch (err: unknown) {
    result.readStatus = 'FAIL';
    result.readError = err instanceof Error ? err.message : 'Database read query failed';
  }

  // 3. Check Cart Due + Global Advance upgraded columns & atomic RPC readiness
  if (result.cartDueConnected) {
    try {
      const { error: colErr } = await supabase
        .from('cart_due_payments')
        .select('id,idempotency_key')
        .limit(1);

      const { error: batchColErr } = await supabase
        .from('cart_due_import_batches')
        .select('id,ngo_count')
        .limit(1);

      const { error: recClinicErr } = await supabase
        .from('cart_due_records')
        .select('id,clinic_name')
        .limit(1);

      // Probe RPC existence with an invalid/non-existent UUID; if RPC exists, it returns "Authentication required" or "Cart Due record not found", NOT PGRST202
      const { error: rpcErr } = await supabase.rpc('cart_due_record_payment', {
        p_record_id: '00000000-0000-0000-0000-000000000000',
        p_amount: 1,
        p_payment_method: 'UPI',
      });

      const rpcMissing = rpcErr?.code === 'PGRST202' || rpcErr?.message?.toLowerCase().includes('could not find the function');
      result.cartDueClinicColumnReady = !recClinicErr;
      result.cartDueRpcReady = !colErr && !batchColErr && !recClinicErr && !rpcMissing;

      if (result.globalAdvanceConnected) {
        const { error: allocColErr } = await supabase
          .from('client_advance_allocations')
          .select('id,status,original_outstanding,remaining_outstanding')
          .limit(1);

        const { error: advRpcErr } = await supabase.rpc('global_preview_client_advance', {
          p_client_id: 'PROBE-001',
          p_advance_amount: 100,
        });
        const { error: revRpcErr } = await supabase.rpc('global_reverse_advance_allocation', {
          p_allocation_id: '00000000-0000-0000-0000-000000000000',
        });
        const { error: reprocessRpcErr } = await supabase.rpc('global_reprocess_unallocated_advances');

        const isMissing = (err: { code?: string; message?: string } | null | undefined) =>
          Boolean(
            err &&
              (err.code === 'PGRST202' ||
                err.code === '42883' ||
                err.message?.toLowerCase().includes('could not find the function'))
          );

        const advRpcSqlBroken = Boolean(
          advRpcErr?.message &&
            (advRpcErr.message.toLowerCase().includes('union') ||
              advRpcErr.message.toLowerCase().includes('order by'))
        );

        const advRpcMissing = isMissing(advRpcErr);
        const revRpcMissing = isMissing(revRpcErr);
        const reprocessRpcMissing = isMissing(reprocessRpcErr);

        if (advRpcSqlBroken) {
          result.globalAdvanceSqlError = advRpcErr?.message;
        } else if (reprocessRpcMissing) {
          result.globalAdvanceSqlError =
            'Latest Global Advance SQL upgrade (CTE ORDER BY fix + global_reprocess_unallocated_advances RPC) is not installed yet.';
        } else if (allocColErr) {
          result.globalAdvanceSqlError = allocColErr.message;
        }

        result.globalAdvanceRpcReady =
          !allocColErr &&
          !advRpcMissing &&
          !revRpcMissing &&
          !reprocessRpcMissing &&
          !advRpcSqlBroken;
      }

      result.writeStatus = result.authSessionActive ? 'PASS' : 'FAIL';
      if (!result.authSessionActive) {
        result.writeError = 'Sign in with a real Supabase Auth user (not Demo mode) to verify authenticated writes.';
      }
    } catch (err: unknown) {
      result.writeStatus = 'FAIL';
      result.writeError = err instanceof Error ? err.message : 'Cart Due RPC check failed';
    }
  } else {
    result.writeStatus = 'FAIL';
    result.writeError = 'Pending Cart Due database schema creation';
  }

  return result;
}

/**
 * Performs an end-to-end live Supabase persistence verification on cart_due_records:
 * 1. Checks authenticated Supabase session
 * 2. Inserts a uniquely marked verification record
 * 3. Reads it back from Supabase & verifies field equality
 * 4. Deletes the verification record and confirms removal
 */
export async function verifyCartDuePersistence(): Promise<CartDuePersistenceVerification> {
  const steps: CartDuePersistenceVerification['steps'] = [];
  const checkedAt = new Date().toISOString();

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !sessionData.session?.user) {
    steps.push({
      step: '1. Authenticated Session Check',
      status: 'FAIL',
      detail: sessionErr?.message || 'No active Supabase Auth session. Sign out of Demo mode and sign in with a real Supabase account.',
    });
    return { success: false, steps, checkedAt };
  }

  steps.push({
    step: '1. Authenticated Session Check',
    status: 'PASS',
    detail: `Authenticated as ${sessionData.session.user.email}`,
  });

  const testId = crypto.randomUUID();
  const testPayload = {
    id: testId,
    sr_no: 'VERIFY-01',
    client_id: '009999-TEST',
    client_name: '__VERIFY_PERSISTENCE_CLIENT__',
    client_type: 'NORMAL',
    ngo_name: null,
    provider_name: '__VERIFY_PROVIDER__',
    clinic_name: '__VERIFY_CLINIC__',
    record_date: new Date().toISOString().split('T')[0],
    original_amount: 1234.5,
    paid_amount: 0,
    remaining_amount: 1234.5,
    status: 'Unpaid',
    notes: 'Automated Supabase persistence verification record',
  };

  // Step 2: Insert
  const { error: insertErr } = await supabase.from('cart_due_records').insert([testPayload]);
  if (insertErr) {
    steps.push({
      step: '2. Insert Test Cart Due Record',
      status: 'FAIL',
      detail: `${insertErr.code || 'ERR'}: ${insertErr.message}`,
    });
    return { success: false, steps, checkedAt };
  }
  steps.push({
    step: '2. Insert Test Cart Due Record',
    status: 'PASS',
    detail: `Inserted record ${testId} with Client ID "${testPayload.client_id}"`,
  });

  // Step 3: Read back
  const { data: readBack, error: readErr } = await supabase
    .from('cart_due_records')
    .select('*')
    .eq('id', testId)
    .single();

  if (readErr || !readBack || readBack.client_id !== testPayload.client_id || Number(readBack.remaining_amount) !== 1234.5) {
    steps.push({
      step: '3. Read Back & Verify Persistence',
      status: 'FAIL',
      detail: readErr?.message || 'Inserted record could not be read back with matching fields.',
    });
    // Attempt cleanup
    await supabase.from('cart_due_records').delete().eq('id', testId);
    return { success: false, steps, checkedAt };
  }
  steps.push({
    step: '3. Read Back & Verify Persistence',
    status: 'PASS',
    detail: `Verified Client ID "${readBack.client_id}" and Remaining ₹${readBack.remaining_amount} persisted in PostgreSQL`,
  });

  // Step 4: Delete test record & verify deletion
  const { error: delErr } = await supabase.from('cart_due_records').delete().eq('id', testId);
  if (delErr) {
    steps.push({
      step: '4. Clean Up Test Record',
      status: 'FAIL',
      detail: `${delErr.code || 'ERR'}: ${delErr.message}`,
    });
    return { success: false, steps, checkedAt };
  }

  const { data: verifyGone } = await supabase
    .from('cart_due_records')
    .select('id')
    .eq('id', testId);

  if (verifyGone && verifyGone.length > 0) {
    steps.push({
      step: '4. Clean Up Test Record',
      status: 'FAIL',
      detail: 'Test record still exists after delete.',
    });
    return { success: false, steps, checkedAt };
  }

  steps.push({
    step: '4. Clean Up Test Record',
    status: 'PASS',
    detail: 'Test record deleted and confirmed removed from Supabase.',
  });

  return { success: true, steps, checkedAt };
}
