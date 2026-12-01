import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import {
  CartDueRecord,
  CartDuePayment,
  CartDueAdvanceCredit,
  CartDueAdvanceAllocation,
  CartDueFollowup,
  CartDueFollowupNote,
  CartDueReminder,
  CartDueImportBatch,
  CartDueImportError,
  CartDueFilterState,
  CartDueClientSummary,
  CartDueProviderSummary,
  CartDuePaymentMethod,
  CartDueRecordStatus,
  CartDueNGO,
  CartDueNgoAnalyticsSummary,
  CartDueClientCategory,
  CartDueClinicMapping,
  CartDueClinicSource,
  CartDueClinicAnalyticsSummary,
  NGO,
} from '../types';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { subDays, startOfMonth, endOfMonth, subMonths, isWithinInterval, parseISO, startOfDay } from 'date-fns';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export interface PaginatedCartDueRecordsParams {
  page: number;
  pageSize: number;
  sortBy:
    | 'record_date'
    | 'remaining_amount'
    | 'original_amount'
    | 'paid_amount'
    | 'client_name'
    | 'provider_name'
    | 'clinic_name'
    | 'status';
  sortDir: 'asc' | 'desc';
  search?: string;
  clientIdSearch?: string;
  providerSearch?: string;
  providers?: string[];
  clinics?: string[];
  statuses?: CartDueRecordStatus[];
  clientType?: 'all' | 'ngo' | 'normal' | 'unclassified';
  datePreset?: CartDueFilterState['datePreset'];
  startDate?: string;
  endDate?: string;
}

export interface PaginatedCartDueRecordsResult {
  rows: CartDueRecord[];
  totalCount: number;
  error?: string;
}

interface CartDueContextType {
  records: CartDueRecord[];
  filteredRecords: CartDueRecord[];
  payments: CartDuePayment[];
  filteredPayments: CartDuePayment[];
  advanceCredits: CartDueAdvanceCredit[];
  advanceAllocations: CartDueAdvanceAllocation[];
  followups: CartDueFollowup[];
  filteredFollowups: CartDueFollowup[];
  followupNotes: CartDueFollowupNote[];
  reminders: CartDueReminder[];
  importBatches: CartDueImportBatch[];
  importErrors: CartDueImportError[];
  cartNgos: CartDueNGO[];
  clinicMappings: CartDueClinicMapping[];
  clinicMappingsReady: boolean;
  clinicColumnReady: boolean;
  loading: boolean;
  syncError: string | null;
  isAuthenticatedSession: boolean;
  refreshData: () => Promise<void>;
  filters: CartDueFilterState;
  setFilters: React.Dispatch<React.SetStateAction<CartDueFilterState>>;
  resetFilters: () => void;

  // 7 Primary Cart Due KPIs (respecting active filters)
  totalCartOutstanding: number;
  totalCartClients: number;
  totalCartRecords: number;
  todayFollowupsCount: number;
  overdueFollowupsCount: number;
  totalCollectionReceived: number;
  availableAdvanceCredit: number;

  // 3-Way Category Outstanding Distribution (Strict: Total = NGO + Normal + Unclassified)
  totalCartNgoOutstanding: number;
  totalNormalClientOutstanding: number;
  totalUnclassifiedOutstanding: number;
  ngoClientCount: number;
  normalClientCount: number;
  unclassifiedClientCount: number;

  // Analytics & Aggregates
  unfilteredCategoryTotals: {
    all: number;
    ngo: number;
    normal: number;
    unclassified: number;
  };
  clientSummaries: CartDueClientSummary[];
  providerSummaries: CartDueProviderSummary[];
  clinicSummaries: CartDueClinicAnalyticsSummary[];
  cartNgoSummaries: CartDueNgoAnalyticsSummary[];
  dailyTrends: { date: string; amount: number; count: number }[];
  monthlyTrends: { month: string; amount: number; count: number }[];
  topClients: CartDueClientSummary[];
  followupStatusDistribution: { status: string; count: number; color: string }[];
  availableProviders: string[];
  availableClinics: string[];
  availableClients: { id: string; name: string }[];

  // Server-side Paginated Query for Cart Due Records Ledger
  fetchPaginatedCartDueRecords: (params: PaginatedCartDueRecordsParams) => Promise<PaginatedCartDueRecordsResult>;

  // Follow-up Pipeline Subsets
  allFollowups: CartDueFollowup[];
  todayFollowups: CartDueFollowup[];
  upcomingFollowups: CartDueFollowup[];
  overdueFollowups: CartDueFollowup[];
  completedFollowups: CartDueFollowup[];

  // Cart Due Record CRUD Actions
  addCartDueRecord: (params: {
    client_id: string;
    client_name: string;
    provider_name: string;
    clinic_name?: string | null;
    record_date: string;
    original_amount: number;
    sr_no?: string;
    notes?: string;
  }) => Promise<{ success: boolean; record?: CartDueRecord; error?: string }>;
  updateCartDueRecord: (
    id: string,
    updates: Partial<Pick<CartDueRecord, 'client_id' | 'client_name' | 'provider_name' | 'clinic_name' | 'record_date' | 'original_amount' | 'sr_no' | 'notes'>>
  ) => Promise<{ success: boolean; error?: string }>;
  deleteCartDueRecord: (id: string) => Promise<{ success: boolean; error?: string }>;

  // Verified Clinic Mapping CRUD Actions
  addClinicMapping: (
    mapping: Omit<CartDueClinicMapping, 'id' | 'created_at' | 'updated_at'>
  ) => Promise<{ success: boolean; error?: string }>;
  updateClinicMapping: (
    id: string,
    updates: Partial<CartDueClinicMapping>
  ) => Promise<{ success: boolean; error?: string }>;
  toggleClinicMappingStatus: (id: string) => Promise<{ success: boolean; error?: string }>;
  deleteClinicMapping: (id: string) => Promise<{ success: boolean; error?: string }>;

  // NGO Master Management Actions
  addCartNgo: (
    ngoData: Omit<CartDueNGO, 'id' | 'created_at' | 'updated_at'>
  ) => Promise<{ success: boolean; error?: string }>;
  updateCartNgo: (
    id: string,
    updates: Partial<CartDueNGO>
  ) => Promise<{ success: boolean; error?: string }>;
  toggleCartNgoStatus: (id: string) => Promise<{ success: boolean; error?: string }>;
  deleteCartNgo: (id: string) => Promise<{ success: boolean; error?: string }>;
  copyFromDuesNgoMaster: (
    duesNgos: NGO[]
  ) => Promise<{ importedCount: number; skippedCount: number; error?: string }>;

  // Payment & Advance Actions
  recordPayment: (params: {
    recordId: string;
    amount: number;
    paymentMethod: CartDuePaymentMethod;
    referenceNo?: string;
    notes?: string;
    idempotencyKey?: string;
  }) => Promise<{ success: boolean; isExcess?: boolean; excessAmount?: number; error?: string }>;
  addAdvanceCredit: (
    clientId: string,
    clientName: string,
    amount: number,
    paymentMethod: CartDuePaymentMethod,
    notes?: string,
    idempotencyKey?: string
  ) => Promise<{ success: boolean; error?: string }>;
  allocateAdvanceCredit: (
    advanceCreditId: string,
    recordId: string,
    amount: number,
    notes?: string,
    idempotencyKey?: string
  ) => Promise<{ success: boolean; error?: string }>;

  // Follow-up, Notes & Reminders Actions
  addFollowup: (
    followup: Omit<CartDueFollowup, 'id' | 'created_at' | 'updated_at'>
  ) => Promise<CartDueFollowup>;
  updateFollowup: (id: string, updates: Partial<CartDueFollowup>) => Promise<{ success: boolean; error?: string }>;
  completeFollowup: (id: string, notes?: string) => Promise<{ success: boolean; error?: string }>;
  deleteFollowup: (id: string) => Promise<{ success: boolean; error?: string }>;
  addFollowupNote: (followupId: string, noteText: string) => Promise<{ success: boolean; error?: string }>;
  dismissReminder: (reminderId: string) => Promise<{ success: boolean; error?: string }>;

  // Data Management & Import Operations
  commitImport: (
    recordsToInsert: Omit<CartDueRecord, 'id'>[],
    recordsToUpdate: { id: string; data: Partial<CartDueRecord> }[],
    batchMeta: {
      fileName: string;
      fileSize: number;
      totalRows: number;
      skippedCount: number;
      invalidRows?: { rowIndex: number; raw: Record<string, unknown>; error: string }[];
    }
  ) => Promise<{ success: boolean; batchId?: string; error?: string }>;
  recordImportErrors: (
    batchId: string,
    errors: { rowIndex: number; clientId?: string; clientName?: string; raw: Record<string, unknown>; error: string }[]
  ) => Promise<void>;
  deleteBatch: (batchId: string) => Promise<{ success: boolean; error?: string }>;
  deleteSelectedRecords: (ids: string[]) => Promise<{ success: boolean; error?: string }>;
  deleteAllCartDueData: () => Promise<{ success: boolean; error?: string }>;
}

const initialFilters: CartDueFilterState = {
  search: '',
  clientIdSearch: '',
  providerSearch: '',
  clientType: 'all',
  datePreset: 'all',
  providers: [],
  clinics: [],
  statuses: [],
};

const CartDueContext = createContext<CartDueContextType | undefined>(undefined);

function isRpcMissingError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST202' ||
    Boolean(err.message && err.message.toLowerCase().includes('could not find the function'))
  );
}

function isMissingTableOrColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('could not find the')
  );
}

function getDateWindow(filters: CartDueFilterState): { startStr?: string; endStr?: string; exactStr?: string } {
  const today = new Date();
  const fmt = (d: Date) => d.toISOString().split('T')[0];

  switch (filters.datePreset) {
    case 'today':
      return { exactStr: fmt(today) };
    case 'yesterday':
      return { exactStr: fmt(subDays(today, 1)) };
    case 'last_7_days':
      return { startStr: fmt(subDays(today, 7)), endStr: fmt(today) };
    case 'last_30_days':
      return { startStr: fmt(subDays(today, 30)), endStr: fmt(today) };
    case 'this_month':
      return { startStr: fmt(startOfMonth(today)), endStr: fmt(endOfMonth(today)) };
    case 'last_month': {
      const lastM = subMonths(today, 1);
      return { startStr: fmt(startOfMonth(lastM)), endStr: fmt(endOfMonth(lastM)) };
    }
    case 'custom':
      return { startStr: filters.startDate || undefined, endStr: filters.endDate || undefined };
    default:
      return {};
  }
}

function matchesDateFilter(dateStr: string | null | undefined, filters: CartDueFilterState): boolean {
  if (!filters.datePreset || filters.datePreset === 'all') return true;
  if (!dateStr) return false;
  const cleanDate = dateStr.substring(0, 10);
  const today = new Date();

  try {
    if (filters.datePreset === 'today') {
      return cleanDate === today.toISOString().split('T')[0];
    }
    if (filters.datePreset === 'yesterday') {
      return cleanDate === subDays(today, 1).toISOString().split('T')[0];
    }
    if (filters.datePreset === 'custom') {
      if (filters.startDate && cleanDate < filters.startDate) return false;
      if (filters.endDate && cleanDate > filters.endDate) return false;
      return true;
    }

    const parsed = parseISO(cleanDate);
    if (filters.datePreset === 'last_7_days') {
      return isWithinInterval(parsed, { start: startOfDay(subDays(today, 7)), end: today });
    }
    if (filters.datePreset === 'last_30_days') {
      return isWithinInterval(parsed, { start: startOfDay(subDays(today, 30)), end: today });
    }
    if (filters.datePreset === 'this_month') {
      return isWithinInterval(parsed, { start: startOfMonth(today), end: endOfMonth(today) });
    }
    if (filters.datePreset === 'last_month') {
      const lastM = subMonths(today, 1);
      return isWithinInterval(parsed, { start: startOfMonth(lastM), end: endOfMonth(lastM) });
    }
  } catch {
    return true;
  }
  return true;
}

export const CartDueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session } = useAuth();
  const isAuthenticatedSession = Boolean(session?.user);

  const [rawRecords, setRawRecords] = useState<CartDueRecord[]>([]);
  const [payments, setPayments] = useState<CartDuePayment[]>([]);
  const [advanceCredits, setAdvanceCredits] = useState<CartDueAdvanceCredit[]>([]);
  const [advanceAllocations, setAdvanceAllocations] = useState<CartDueAdvanceAllocation[]>([]);
  const [followups, setFollowups] = useState<CartDueFollowup[]>([]);
  const [followupNotes, setFollowupNotes] = useState<CartDueFollowupNote[]>([]);
  const [reminders, setReminders] = useState<CartDueReminder[]>([]);
  const [importBatches, setImportBatches] = useState<CartDueImportBatch[]>([]);
  const [importErrors, setImportErrors] = useState<CartDueImportError[]>([]);
  const [cartNgos, setCartNgos] = useState<CartDueNGO[]>([]);
  const [clinicMappings, setClinicMappings] = useState<CartDueClinicMapping[]>([]);
  const [clinicMappingsReady, setClinicMappingsReady] = useState(true);
  const [clinicColumnReady, setClinicColumnReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [filters, setFilters] = useState<CartDueFilterState>(initialFilters);

  const clearState = useCallback(() => {
    setRawRecords([]);
    setPayments([]);
    setAdvanceCredits([]);
    setAdvanceAllocations([]);
    setFollowups([]);
    setFollowupNotes([]);
    setReminders([]);
    setImportBatches([]);
    setImportErrors([]);
    setCartNgos([]);
    setClinicMappings([]);
  }, []);

  const requireAuthSession = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) {
      return {
        user: null,
        error:
          'Active Supabase login required. Please sign out of Demo mode and sign in with your portal account so changes persist to the database.',
      };
    }
    return { user: data.session.user, error: null };
  }, []);

  // Load all 11 Cart Due tables directly from Supabase (no localStorage primary DB)
  const fetchData = useCallback(async () => {
    setLoading(true);
    setSyncError(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session?.user) {
        clearState();
        setSyncError(
          'Demo session active — Supabase Row Level Security requires a real user sign-in to load and persist Cart Due records.'
        );
        setLoading(false);
        return;
      }

      const [
        ngoRes,
        recRes,
        payRes,
        advRes,
        allocRes,
        folRes,
        notesRes,
        remRes,
        batchRes,
        errRes,
        clinicMapRes,
        clinicColCheckRes,
      ] = await Promise.all([
        supabase.from('cart_due_ngo_master').select('*').order('ngo_name', { ascending: true }),
        supabase.from('cart_due_records').select('*').order('record_date', { ascending: false }),
        supabase.from('cart_due_payments').select('*').order('created_at', { ascending: false }),
        supabase.from('cart_due_advance_credits').select('*').order('updated_at', { ascending: false }),
        supabase.from('cart_due_advance_allocations').select('*').order('created_at', { ascending: false }),
        supabase.from('cart_due_followups').select('*').order('followup_date', { ascending: false }),
        supabase.from('cart_due_followup_notes').select('*').order('created_at', { ascending: true }),
        supabase.from('cart_due_reminders').select('*').order('reminder_time', { ascending: true }),
        supabase.from('cart_due_import_batches').select('*').order('created_at', { ascending: false }),
        supabase.from('cart_due_import_errors').select('*').order('created_at', { ascending: false }),
        supabase.from('cart_due_clinic_mappings').select('*').order('created_at', { ascending: false }),
        supabase.from('cart_due_records').select('id,clinic_name').limit(1),
      ]);

      const errors: string[] = [];
      if (ngoRes.error) errors.push(`cart_due_ngo_master: ${ngoRes.error.message}`);
      else setCartNgos((ngoRes.data || []) as CartDueNGO[]);

      if (recRes.error) errors.push(`cart_due_records: ${recRes.error.message}`);
      else
        setRawRecords(
          ((recRes.data || []) as CartDueRecord[]).map(r => ({
            ...r,
            original_amount: Number(r.original_amount) || 0,
            paid_amount: Number(r.paid_amount) || 0,
            remaining_amount: Number(r.remaining_amount) || 0,
          }))
        );

      if (payRes.error) errors.push(`cart_due_payments: ${payRes.error.message}`);
      else
        setPayments(
          ((payRes.data || []) as CartDuePayment[]).map(p => ({
            ...p,
            amount: Number(p.amount) || 0,
          }))
        );

      if (advRes.error) errors.push(`cart_due_advance_credits: ${advRes.error.message}`);
      else
        setAdvanceCredits(
          ((advRes.data || []) as CartDueAdvanceCredit[]).map(a => ({
            ...a,
            total_credit: Number(a.total_credit) || 0,
            used_credit: Number(a.used_credit) || 0,
            available_credit: Number(a.available_credit) || 0,
          }))
        );

      if (allocRes.error) errors.push(`cart_due_advance_allocations: ${allocRes.error.message}`);
      else
        setAdvanceAllocations(
          ((allocRes.data || []) as CartDueAdvanceAllocation[]).map(al => ({
            ...al,
            allocated_amount: Number(al.allocated_amount) || 0,
          }))
        );

      if (folRes.error) errors.push(`cart_due_followups: ${folRes.error.message}`);
      else setFollowups((folRes.data || []) as CartDueFollowup[]);

      if (notesRes.error) errors.push(`cart_due_followup_notes: ${notesRes.error.message}`);
      else setFollowupNotes((notesRes.data || []) as CartDueFollowupNote[]);

      if (remRes.error) errors.push(`cart_due_reminders: ${remRes.error.message}`);
      else setReminders((remRes.data || []) as CartDueReminder[]);

      if (batchRes.error) errors.push(`cart_due_import_batches: ${batchRes.error.message}`);
      else
        setImportBatches(
          ((batchRes.data || []) as CartDueImportBatch[]).map(b => ({
            ...b,
            total_outstanding_imported: Number(b.total_outstanding_imported) || 0,
          }))
        );

      if (errRes.error) errors.push(`cart_due_import_errors: ${errRes.error.message}`);
      else setImportErrors((errRes.data || []) as CartDueImportError[]);

      if (clinicMapRes.error) {
        if (isMissingTableOrColumnError(clinicMapRes.error)) {
          setClinicMappings([]);
          setClinicMappingsReady(false);
        } else {
          errors.push(`cart_due_clinic_mappings: ${clinicMapRes.error.message}`);
        }
      } else {
        setClinicMappings((clinicMapRes.data || []) as CartDueClinicMapping[]);
        setClinicMappingsReady(true);
      }

      if (clinicColCheckRes.error && isMissingTableOrColumnError(clinicColCheckRes.error)) {
        setClinicColumnReady(false);
      } else if (!clinicColCheckRes.error) {
        setClinicColumnReady(true);
      }

      if (errors.length > 0) {
        setSyncError(errors[0]);
      }
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to load Cart Due data from Supabase');
    } finally {
      setLoading(false);
    }
  }, [clearState]);

  useEffect(() => {
    fetchData();
  }, [fetchData, session?.user?.id]);

  const resetFilters = () => setFilters(initialFilters);

  // Active NGO Map for exact normalized Client ID matching
  const activeCartNgoMap = useMemo(() => {
    const map = new Map<string, CartDueNGO>();
    cartNgos.forEach(n => {
      if (n.status === 'ACTIVE' && n.client_id) {
        map.set(n.client_id.trim().toUpperCase(), n);
      }
    });
    return map;
  }, [cartNgos]);

  const classifyClientId = useCallback(
    (clientId: string | null | undefined, ngoList: CartDueNGO[] = cartNgos): { client_type: CartDueClientCategory; ngo_name: string | null } => {
      const cleanId = (clientId || '').trim();
      if (!cleanId) {
        return { client_type: 'UNCLASSIFIED', ngo_name: null };
      }
      const norm = cleanId.toUpperCase();
      const matched = ngoList.find(
        n => n.status === 'ACTIVE' && n.client_id && n.client_id.trim().toUpperCase() === norm
      );
      if (matched) {
        return { client_type: 'NGO', ngo_name: matched.ngo_name };
      }
      return { client_type: 'NORMAL', ngo_name: null };
    },
    [cartNgos]
  );

  // Persist NGO classification updates back to cart_due_records in Supabase
  const syncRecordClassificationForNgos = useCallback(
    async (affectedNormClientIds: Set<string>, nextNgoList: CartDueNGO[]) => {
      if (affectedNormClientIds.size === 0) return;

      const recordsToSync = rawRecords.filter(r =>
        affectedNormClientIds.has((r.client_id || '').trim().toUpperCase())
      );

      const updatesByBucket = new Map<string, { client_type: CartDueClientCategory; ngo_name: string | null; ids: string[] }>();
      recordsToSync.forEach(r => {
        const cls = classifyClientId(r.client_id, nextNgoList);
        if (r.client_type !== cls.client_type || (r.ngo_name || null) !== cls.ngo_name) {
          const bucketKey = `${cls.client_type}___${cls.ngo_name || ''}`;
          if (!updatesByBucket.has(bucketKey)) {
            updatesByBucket.set(bucketKey, { ...cls, ids: [] });
          }
          updatesByBucket.get(bucketKey)!.ids.push(r.id);
        }
      });

      for (const bucket of updatesByBucket.values()) {
        const { error } = await supabase
          .from('cart_due_records')
          .update({
            client_type: bucket.client_type,
            ngo_name: bucket.ngo_name,
            updated_at: new Date().toISOString(),
          })
          .in('id', bucket.ids);

        if (error) {
          console.error('Failed to persist record NGO classification:', error.message);
        }
      }

      setRawRecords(prev =>
        prev.map(r => {
          if (!affectedNormClientIds.has((r.client_id || '').trim().toUpperCase())) return r;
          const cls = classifyClientId(r.client_id, nextNgoList);
          return { ...r, client_type: cls.client_type, ngo_name: cls.ngo_name };
        })
      );
    },
    [rawRecords, classifyClientId]
  );

  // Clinic resolution precedence:
  // 1. Record's own verified clinic_name
  // 2. Active RECORD mapping
  // 3. Active CLIENT_ID mapping (trimmed, uppercase)
  // 4. Active PROVIDER mapping (trimmed, uppercase)
  // 5. Fallback -> 'Unassigned Clinic'
  const clinicLookupMaps = useMemo(() => {
    const byRecord = new Map<string, string>();
    const byClient = new Map<string, string>();
    const byProvider = new Map<string, string>();

    clinicMappings.forEach(m => {
      if (!m.is_active || !m.clinic_name?.trim()) return;
      const clinic = m.clinic_name.trim();
      if (m.mapping_scope === 'RECORD' && m.record_id) {
        byRecord.set(m.record_id, clinic);
      } else if (m.mapping_scope === 'CLIENT_ID' && m.client_id?.trim()) {
        byClient.set(m.client_id.trim().toUpperCase(), clinic);
      } else if (m.mapping_scope === 'PROVIDER' && m.provider_name?.trim()) {
        byProvider.set(m.provider_name.trim().toUpperCase(), clinic);
      }
    });

    return { byRecord, byClient, byProvider };
  }, [clinicMappings]);

  const resolveRecordClinic = useCallback(
    (rec: { id: string; client_id?: string | null; provider_name?: string | null; clinic_name?: string | null }): {
      resolved_clinic_name: string;
      clinic_source: CartDueClinicSource;
    } => {
      const ownClinic = (rec.clinic_name || '').trim();
      if (ownClinic) {
        return { resolved_clinic_name: ownClinic, clinic_source: 'RECORD' };
      }
      const recMap = clinicLookupMaps.byRecord.get(rec.id);
      if (recMap) {
        return { resolved_clinic_name: recMap, clinic_source: 'RECORD' };
      }
      const normClient = (rec.client_id || '').trim().toUpperCase();
      if (normClient) {
        const clientMap = clinicLookupMaps.byClient.get(normClient);
        if (clientMap) {
          return { resolved_clinic_name: clientMap, clinic_source: 'CLIENT_MAP' };
        }
      }
      const normProv = (rec.provider_name || '').trim().toUpperCase();
      if (normProv) {
        const provMap = clinicLookupMaps.byProvider.get(normProv);
        if (provMap) {
          return { resolved_clinic_name: provMap, clinic_source: 'PROVIDER_MAP' };
        }
      }
      return { resolved_clinic_name: 'Unassigned Clinic', clinic_source: 'UNASSIGNED' };
    },
    [clinicLookupMaps]
  );

  // Dynamic automatic classification & verified clinic resolution on top of DB records
  const records = useMemo<CartDueRecord[]>(() => {
    return rawRecords.map(r => {
      const rawId = (r.client_id || '').trim();
      const { resolved_clinic_name, clinic_source } = resolveRecordClinic(r);
      if (!rawId) {
        return {
          ...r,
          client_type: 'UNCLASSIFIED',
          ngo_name: null,
          resolved_clinic_name,
          clinic_source,
        };
      }
      const matchedNgo = activeCartNgoMap.get(rawId.toUpperCase());
      if (matchedNgo) {
        return {
          ...r,
          client_type: 'NGO',
          ngo_name: matchedNgo.ngo_name,
          resolved_clinic_name,
          clinic_source,
        };
      }
      return {
        ...r,
        client_type: 'NORMAL',
        ngo_name: null,
        resolved_clinic_name,
        clinic_source,
      };
    });
  }, [rawRecords, activeCartNgoMap, resolveRecordClinic]);

  const recordById = useMemo(() => {
    const map = new Map<string, CartDueRecord>();
    records.forEach(r => map.set(r.id, r));
    return map;
  }, [records]);

  const availableProviders = useMemo(() => {
    return Array.from(new Set(records.map(r => r.provider_name).filter(Boolean))).sort();
  }, [records]);

  const availableClinics = useMemo(() => {
    const clinics = Array.from(new Set(records.map(r => r.resolved_clinic_name || 'Unassigned Clinic')));
    return clinics.sort((a, b) => {
      if (a === 'Unassigned Clinic') return 1;
      if (b === 'Unassigned Clinic') return -1;
      return a.localeCompare(b);
    });
  }, [records]);

  const availableClients = useMemo(() => {
    const map = new Map<string, string>();
    records.forEach(r => {
      if (r.client_id && !map.has(r.client_id)) {
        map.set(r.client_id, r.client_name);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [records]);

  const unfilteredCategoryTotals = useMemo(() => {
    let all = 0;
    let ngo = 0;
    let normal = 0;
    let unclassified = 0;
    records.forEach(r => {
      const rem = Number(r.remaining_amount) || 0;
      all += rem;
      if (r.client_type === 'NGO') ngo += rem;
      else if (r.client_type === 'NORMAL') normal += rem;
      else unclassified += rem;
    });
    return {
      all: round2(all),
      ngo: round2(ngo),
      normal: round2(normal),
      unclassified: round2(unclassified),
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    return records.filter(rec => {
      if (filters.clientType && filters.clientType !== 'all') {
        if (filters.clientType === 'ngo' && rec.client_type !== 'NGO') return false;
        if (filters.clientType === 'normal' && rec.client_type !== 'NORMAL') return false;
        if (filters.clientType === 'unclassified' && rec.client_type !== 'UNCLASSIFIED') return false;
      }

      if (filters.search) {
        const q = filters.search.toLowerCase();
        const match =
          rec.client_name.toLowerCase().includes(q) ||
          rec.client_id.toLowerCase().includes(q) ||
          rec.provider_name.toLowerCase().includes(q) ||
          (rec.resolved_clinic_name && rec.resolved_clinic_name.toLowerCase().includes(q)) ||
          (rec.ngo_name && rec.ngo_name.toLowerCase().includes(q));
        if (!match) return false;
      }

      if (filters.clientIdSearch) {
        const qId = filters.clientIdSearch.trim().toLowerCase();
        if (!rec.client_id.toLowerCase().includes(qId)) return false;
      }

      if (filters.providerSearch) {
        const qP = filters.providerSearch.trim().toLowerCase();
        if (!rec.provider_name.toLowerCase().includes(qP)) return false;
      }

      if (filters.providers.length > 0 && !filters.providers.includes(rec.provider_name)) {
        return false;
      }

      if (filters.clinics && filters.clinics.length > 0) {
        const recClinic = rec.resolved_clinic_name || 'Unassigned Clinic';
        if (!filters.clinics.includes(recClinic)) return false;
      }

      if (filters.statuses.length > 0 && !filters.statuses.includes(rec.status)) {
        return false;
      }

      if (!matchesDateFilter(rec.record_date, filters)) {
        return false;
      }

      if (filters.minAmount !== undefined && rec.remaining_amount < filters.minAmount) {
        return false;
      }
      if (filters.maxAmount !== undefined && rec.remaining_amount > filters.maxAmount) {
        return false;
      }

      return true;
    });
  }, [records, filters]);

  const categorizedPayments = useMemo<CartDuePayment[]>(() => {
    return payments.map(p => {
      const rawId = (p.client_id || '').trim();
      let cat: CartDueClientCategory = 'UNCLASSIFIED';
      if (rawId) {
        cat = activeCartNgoMap.has(rawId.toUpperCase()) ? 'NGO' : 'NORMAL';
      }
      return { ...p, client_type: cat };
    });
  }, [payments, activeCartNgoMap]);

  // Domain-consistent payment filtering (payment_date + linked record clinic/provider)
  const filteredPayments = useMemo<CartDuePayment[]>(() => {
    return categorizedPayments.filter(p => {
      if (filters.clientType && filters.clientType !== 'all') {
        if (filters.clientType === 'ngo' && p.client_type !== 'NGO') return false;
        if (filters.clientType === 'normal' && p.client_type !== 'NORMAL') return false;
        if (filters.clientType === 'unclassified' && p.client_type !== 'UNCLASSIFIED') return false;
      }

      if (!matchesDateFilter(p.payment_date, filters)) return false;

      if (filters.clientIdSearch) {
        const qId = filters.clientIdSearch.trim().toLowerCase();
        if (!(p.client_id || '').toLowerCase().includes(qId)) return false;
      }

      const linkedRec = recordById.get(p.record_id);

      if (filters.providers.length > 0) {
        if (!linkedRec || !filters.providers.includes(linkedRec.provider_name)) return false;
      }

      if (filters.providerSearch) {
        const qP = filters.providerSearch.trim().toLowerCase();
        if (!linkedRec || !linkedRec.provider_name.toLowerCase().includes(qP)) return false;
      }

      if (filters.clinics && filters.clinics.length > 0) {
        const recClinic = linkedRec?.resolved_clinic_name || 'Unassigned Clinic';
        if (!linkedRec || !filters.clinics.includes(recClinic)) return false;
      }

      if (filters.search) {
        const q = filters.search.toLowerCase();
        const match =
          p.client_name.toLowerCase().includes(q) ||
          (p.client_id || '').toLowerCase().includes(q) ||
          (p.reference_no && p.reference_no.toLowerCase().includes(q)) ||
          (linkedRec &&
            (linkedRec.provider_name.toLowerCase().includes(q) ||
              (linkedRec.resolved_clinic_name && linkedRec.resolved_clinic_name.toLowerCase().includes(q))));
        if (!match) return false;
      }

      return true;
    });
  }, [categorizedPayments, filters, recordById]);

  const categorizedFollowups = useMemo<CartDueFollowup[]>(() => {
    return followups.map(f => {
      const rawId = (f.client_id || '').trim();
      let cat: CartDueClientCategory = 'UNCLASSIFIED';
      if (rawId) {
        cat = activeCartNgoMap.has(rawId.toUpperCase()) ? 'NGO' : 'NORMAL';
      }
      return { ...f, client_type: cat };
    });
  }, [followups, activeCartNgoMap]);

  // Domain-consistent followup filtering (followup_date + provider/clinic)
  const filteredFollowups = useMemo<CartDueFollowup[]>(() => {
    return categorizedFollowups.filter(f => {
      if (filters.clientType && filters.clientType !== 'all') {
        if (filters.clientType === 'ngo' && f.client_type !== 'NGO') return false;
        if (filters.clientType === 'normal' && f.client_type !== 'NORMAL') return false;
        if (filters.clientType === 'unclassified' && f.client_type !== 'UNCLASSIFIED') return false;
      }

      if (!matchesDateFilter(f.followup_date, filters)) return false;

      if (filters.clientIdSearch) {
        const qId = filters.clientIdSearch.trim().toLowerCase();
        if (!(f.client_id || '').toLowerCase().includes(qId)) return false;
      }

      const linkedRec = f.record_id ? recordById.get(f.record_id) : undefined;
      const effectiveProvider = f.provider_name || linkedRec?.provider_name || '';

      if (filters.providers.length > 0 && (!effectiveProvider || !filters.providers.includes(effectiveProvider))) {
        return false;
      }

      if (filters.providerSearch) {
        const qP = filters.providerSearch.trim().toLowerCase();
        if (!effectiveProvider.toLowerCase().includes(qP)) return false;
      }

      if (filters.clinics && filters.clinics.length > 0) {
        const resolvedClinic = linkedRec?.resolved_clinic_name || 'Unassigned Clinic';
        if (!filters.clinics.includes(resolvedClinic)) return false;
      }

      if (filters.search) {
        const q = filters.search.toLowerCase();
        const match =
          f.client_name.toLowerCase().includes(q) ||
          (f.client_id || '').toLowerCase().includes(q) ||
          effectiveProvider.toLowerCase().includes(q) ||
          f.notes.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [categorizedFollowups, filters, recordById]);

  const { allFollowups, todayFollowups, upcomingFollowups, overdueFollowups, completedFollowups } =
    useMemo(() => {
      const todayDate = startOfDay(new Date());

      const todayList: CartDueFollowup[] = [];
      const upcomingList: CartDueFollowup[] = [];
      const overdueList: CartDueFollowup[] = [];
      const completedList: CartDueFollowup[] = [];

      filteredFollowups.forEach(f => {
        if (f.status === 'Completed') {
          completedList.push(f);
          return;
        }

        const targetDate = f.next_followup_date || f.followup_date;
        if (!targetDate) {
          todayList.push(f);
          return;
        }

        try {
          const pDate = startOfDay(parseISO(targetDate));
          if (pDate.getTime() === todayDate.getTime()) {
            todayList.push(f);
          } else if (pDate < todayDate) {
            overdueList.push(f);
          } else {
            upcomingList.push(f);
          }
        } catch {
          todayList.push(f);
        }
      });

      return {
        allFollowups: filteredFollowups,
        todayFollowups: todayList,
        upcomingFollowups: upcomingList,
        overdueFollowups: overdueList,
        completedFollowups: completedList,
      };
    }, [filteredFollowups]);

  const {
    totalCartOutstanding,
    totalCartNgoOutstanding,
    totalNormalClientOutstanding,
    totalUnclassifiedOutstanding,
    ngoClientCount,
    normalClientCount,
    unclassifiedClientCount,
  } = useMemo(() => {
    let total = 0;
    let ngoOut = 0;
    let normalOut = 0;
    let unclassifiedOut = 0;

    const ngoClients = new Set<string>();
    const normalClients = new Set<string>();
    const unclassifiedClients = new Set<string>();

    filteredRecords.forEach(r => {
      const remaining = Number(r.remaining_amount) || 0;
      total += remaining;

      const normId = (r.client_id || '').trim().toUpperCase();

      if (r.client_type === 'NGO') {
        ngoOut += remaining;
        if (remaining > 0 && normId) ngoClients.add(normId);
      } else if (r.client_type === 'NORMAL') {
        normalOut += remaining;
        if (remaining > 0 && normId) normalClients.add(normId);
      } else {
        unclassifiedOut += remaining;
        if (remaining > 0) unclassifiedClients.add(`UNCLASSIFIED_REC:${r.id}`);
      }
    });

    return {
      totalCartOutstanding: round2(total),
      totalCartNgoOutstanding: round2(ngoOut),
      totalNormalClientOutstanding: round2(normalOut),
      totalUnclassifiedOutstanding: round2(unclassifiedOut),
      ngoClientCount: ngoClients.size,
      normalClientCount: normalClients.size,
      unclassifiedClientCount: unclassifiedClients.size,
    };
  }, [filteredRecords]);

  const totalCartClients = useMemo(() => {
    const set = new Set<string>();
    filteredRecords.forEach(r => {
      if (r.remaining_amount > 0) {
        const cleanId = (r.client_id || '').trim();
        set.add(cleanId ? cleanId.toUpperCase() : `UNCLASSIFIED_REC:${r.id}`);
      }
    });
    return set.size;
  }, [filteredRecords]);

  const totalCartRecords = filteredRecords.length;
  const todayFollowupsCount = todayFollowups.length;
  const overdueFollowupsCount = overdueFollowups.length;

  // Prevent double-counting: exclude internal 'Advance Credit' allocations since cash was already counted upon receipt/deposit
  const totalCollectionReceived = useMemo(() => {
    return round2(
      filteredPayments
        .filter(p => p.payment_method !== 'Advance Credit')
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    );
  }, [filteredPayments]);

  const availableAdvanceCredit = useMemo(() => {
    return round2(advanceCredits.reduce((sum, a) => sum + (Number(a.available_credit) || 0), 0));
  }, [advanceCredits]);

  // Client consolidation strictly by normalized client_id.
  // Records missing client_id NEVER merge by name — each stays isolated as 'UNCLASSIFIED_REC:<id>'
  const clientSummaries = useMemo<CartDueClientSummary[]>(() => {
    const map = new Map<
      string,
      {
        client_key: string;
        client_id_display: string;
        client_name: string;
        client_type: CartDueClientCategory;
        ngo_name?: string | null;
        clinics: Set<string>;
        clinic_sources: Set<CartDueClinicSource>;
        record_ids: Set<string>;
        total_original_due: number;
        total_paid: number;
        remaining_due: number;
        record_count: number;
        open_records_count: number;
        providers: Set<string>;
        last_record_date: string;
      }
    >();

    filteredRecords.forEach(r => {
      const cleanId = (r.client_id || '').trim();
      const key = cleanId ? cleanId.toUpperCase() : `UNCLASSIFIED_REC:${r.id}`;

      if (!map.has(key)) {
        map.set(key, {
          client_key: key,
          client_id_display: cleanId,
          client_name: r.client_name,
          client_type: r.client_type || 'NORMAL',
          ngo_name: r.ngo_name,
          clinics: new Set<string>(),
          clinic_sources: new Set<CartDueClinicSource>(),
          record_ids: new Set<string>(),
          total_original_due: 0,
          total_paid: 0,
          remaining_due: 0,
          record_count: 0,
          open_records_count: 0,
          providers: new Set<string>(),
          last_record_date: r.record_date,
        });
      }

      const c = map.get(key)!;
      c.record_ids.add(r.id);
      c.total_original_due += Number(r.original_amount) || 0;
      c.total_paid += Number(r.paid_amount) || 0;
      c.remaining_due += Number(r.remaining_amount) || 0;
      c.record_count += 1;
      if (r.remaining_amount > 0) c.open_records_count += 1;
      if (r.provider_name) c.providers.add(r.provider_name);
      if (r.resolved_clinic_name) c.clinics.add(r.resolved_clinic_name);
      if (r.clinic_source) c.clinic_sources.add(r.clinic_source);
      if (r.record_date > c.last_record_date) c.last_record_date = r.record_date;
    });

    const creditMap = new Map<string, number>();
    advanceCredits.forEach(a => {
      if (a.client_id?.trim()) {
        creditMap.set(a.client_id.trim().toUpperCase(), Number(a.available_credit) || 0);
      }
    });

    // Cash collections mapped by client key (or record_id for unclassified missing client_id)
    const cashCollectionsByClientId = new Map<string, number>();
    const cashCollectionsByRecordId = new Map<string, number>();
    filteredPayments
      .filter(p => p.payment_method !== 'Advance Credit')
      .forEach(p => {
        const amt = Number(p.amount) || 0;
        const cleanId = (p.client_id || '').trim().toUpperCase();
        if (cleanId) {
          cashCollectionsByClientId.set(cleanId, (cashCollectionsByClientId.get(cleanId) || 0) + amt);
        }
        if (p.record_id) {
          cashCollectionsByRecordId.set(p.record_id, (cashCollectionsByRecordId.get(p.record_id) || 0) + amt);
        }
      });

    const overdueSet = new Set(overdueFollowups.map(o => o.id));
    const todaySet = new Set(todayFollowups.map(t => t.id));
    const upcomingSet = new Set(upcomingFollowups.map(u => u.id));

    const followupStatusByClientKey = new Map<
      string,
      { status: 'Overdue' | 'Today' | 'Upcoming' | 'None'; lastDate?: string; nextDate?: string }
    >();

    const recordFollowupForKey = (key: string, f: CartDueFollowup) => {
      const current = followupStatusByClientKey.get(key);
      let status: 'Overdue' | 'Today' | 'Upcoming' | 'None' = 'None';
      if (overdueSet.has(f.id)) status = 'Overdue';
      else if (todaySet.has(f.id)) status = 'Today';
      else if (upcomingSet.has(f.id)) status = 'Upcoming';

      const lastDate = !current?.lastDate || f.followup_date > current.lastDate ? f.followup_date : current.lastDate;
      const candidateNext = f.status !== 'Completed' ? f.next_followup_date || undefined : undefined;
      const nextDate =
        candidateNext && (!current?.nextDate || candidateNext < current.nextDate)
          ? candidateNext
          : current?.nextDate;

      const priority = { Overdue: 3, Today: 2, Upcoming: 1, None: 0 };
      const bestStatus = current && priority[current.status] > priority[status] ? current.status : status;
      followupStatusByClientKey.set(key, { status: bestStatus, lastDate, nextDate });
    };

    filteredFollowups.forEach(f => {
      const cleanId = (f.client_id || '').trim().toUpperCase();
      if (cleanId) {
        recordFollowupForKey(cleanId, f);
      } else if (f.record_id) {
        recordFollowupForKey(`UNCLASSIFIED_REC:${f.record_id}`, f);
      }
    });

    const result: CartDueClientSummary[] = [];
    map.forEach((data, key) => {
      const followupInfo = followupStatusByClientKey.get(key);
      const clinicArr = Array.from(data.clinics);
      const assignedClinics = clinicArr.filter(c => c !== 'Unassigned Clinic');
      const clinicNameDisplay =
        assignedClinics.length > 0 ? assignedClinics.join(', ') : 'Unassigned Clinic';
      const sourceArr = Array.from(data.clinic_sources).filter(s => s !== 'UNASSIGNED');
      const clinicSourceDisplay: CartDueClinicSource =
        sourceArr.length > 0 ? sourceArr[0] : 'UNASSIGNED';

      let cashCollected = 0;
      if (data.client_id_display) {
        cashCollected = cashCollectionsByClientId.get(key) || 0;
      } else {
        data.record_ids.forEach(rid => {
          cashCollected += cashCollectionsByRecordId.get(rid) || 0;
        });
      }

      const rem = round2(data.remaining_due);
      const paid = round2(data.total_paid);
      const fStatus = followupInfo?.status || 'None';
      const client_status: CartDueClientSummary['client_status'] =
        rem <= 0
          ? 'Cleared'
          : fStatus === 'Overdue'
          ? 'Overdue Follow-up'
          : paid > 0
          ? 'Partial Payment'
          : 'Active Due';

      result.push({
        client_key: data.client_key,
        client_id: data.client_id_display,
        client_name: data.client_name,
        client_type: data.client_type,
        ngo_name: data.ngo_name,
        clinic_name: clinicNameDisplay,
        clinics: assignedClinics.length > 0 ? assignedClinics : ['Unassigned Clinic'],
        clinic_source: clinicSourceDisplay,
        total_original_due: round2(data.total_original_due),
        total_paid: paid,
        total_collections_received: round2(cashCollected),
        remaining_due: rem,
        available_advance_credit: data.client_id_display ? creditMap.get(key) || 0 : 0,
        record_count: data.record_count,
        open_records_count: data.open_records_count,
        providers: Array.from(data.providers),
        last_record_date: data.last_record_date,
        last_followup_date: followupInfo?.lastDate,
        next_followup_date: followupInfo?.nextDate,
        followup_status: fStatus,
        client_status,
      });
    });

    return result.sort((a, b) => b.remaining_due - a.remaining_due);
  }, [
    filteredRecords,
    filteredPayments,
    filteredFollowups,
    advanceCredits,
    overdueFollowups,
    todayFollowups,
    upcomingFollowups,
  ]);

  // Provider (Staff) Performance summaries: collections linked to Provider's Cart Due records, cash-only
  const providerSummaries = useMemo<CartDueProviderSummary[]>(() => {
    const map = new Map<
      string,
      {
        total_records: number;
        total_original_amount: number;
        total_paid: number;
        total_outstanding: number;
        ngo_outstanding: number;
        normal_outstanding: number;
        unclassified_outstanding: number;
        clients: Set<string>;
        clinics: Set<string>;
      }
    >();

    filteredRecords.forEach(r => {
      const p = r.provider_name || 'General Provider';
      if (!map.has(p)) {
        map.set(p, {
          total_records: 0,
          total_original_amount: 0,
          total_paid: 0,
          total_outstanding: 0,
          ngo_outstanding: 0,
          normal_outstanding: 0,
          unclassified_outstanding: 0,
          clients: new Set<string>(),
          clinics: new Set<string>(),
        });
      }

      const item = map.get(p)!;
      item.total_records += 1;
      item.total_original_amount += Number(r.original_amount) || 0;
      item.total_paid += Number(r.paid_amount) || 0;
      const rem = Number(r.remaining_amount) || 0;
      item.total_outstanding += rem;
      if (r.client_type === 'NGO') {
        item.ngo_outstanding += rem;
      } else if (r.client_type === 'UNCLASSIFIED') {
        item.unclassified_outstanding += rem;
      } else {
        item.normal_outstanding += rem;
      }
      const clientKey = r.client_id?.trim() ? r.client_id.trim().toUpperCase() : `UNCLASSIFIED_REC:${r.id}`;
      item.clients.add(clientKey);
      if (r.resolved_clinic_name) {
        item.clinics.add(r.resolved_clinic_name);
      }
    });

    // Collections strictly linked to each provider's records (excluding internal Advance Credit allocations)
    const collectionsByProvider = new Map<string, number>();
    filteredPayments
      .filter(pmt => pmt.payment_method !== 'Advance Credit')
      .forEach(pmt => {
        const linkedRec = recordById.get(pmt.record_id);
        if (!linkedRec) return;
        const prov = linkedRec.provider_name || 'General Provider';
        collectionsByProvider.set(prov, (collectionsByProvider.get(prov) || 0) + (Number(pmt.amount) || 0));
      });

    // Follow-up stats by provider
    const overdueIds = new Set(overdueFollowups.map(o => o.id));
    const followupStatsByProvider = new Map<
      string,
      { completed: number; pending: number; overdue: number }
    >();
    filteredFollowups.forEach(f => {
      const linkedRec = f.record_id ? recordById.get(f.record_id) : undefined;
      const prov = f.provider_name || linkedRec?.provider_name;
      if (!prov) return;
      if (!followupStatsByProvider.has(prov)) {
        followupStatsByProvider.set(prov, { completed: 0, pending: 0, overdue: 0 });
      }
      const stat = followupStatsByProvider.get(prov)!;
      if (f.status === 'Completed') {
        stat.completed += 1;
      } else {
        stat.pending += 1;
        if (overdueIds.has(f.id)) {
          stat.overdue += 1;
        }
      }
    });

    const result: CartDueProviderSummary[] = [];
    map.forEach((data, provider_name) => {
      const collection_rate =
        data.total_original_amount > 0 ? (data.total_paid / data.total_original_amount) * 100 : 0;
      const unique_clients = data.clients.size;
      const cashCollected = round2(collectionsByProvider.get(provider_name) || 0);
      const fStats = followupStatsByProvider.get(provider_name) || { completed: 0, pending: 0, overdue: 0 };

      result.push({
        provider_name,
        total_records: data.total_records,
        total_original_amount: round2(data.total_original_amount),
        total_paid: round2(data.total_paid),
        total_outstanding: round2(data.total_outstanding),
        total_collections_received: cashCollected,
        avg_outstanding_per_client: unique_clients > 0 ? round2(data.total_outstanding / unique_clients) : 0,
        ngo_outstanding: round2(data.ngo_outstanding),
        normal_outstanding: round2(data.normal_outstanding),
        unclassified_outstanding: round2(data.unclassified_outstanding),
        unique_clients,
        collection_rate: Math.round(collection_rate * 10) / 10,
        followups_completed: fStats.completed,
        followups_pending: fStats.pending,
        followups_overdue: fStats.overdue,
        associated_clinics: Array.from(data.clinics),
      });
    });

    return result.sort((a, b) => b.total_outstanding - a.total_outstanding);
  }, [filteredRecords, filteredPayments, filteredFollowups, overdueFollowups, recordById]);

  // Verified Clinic Analytics Summaries (never invented; defaults to 'Unassigned Clinic')
  const clinicSummaries = useMemo<CartDueClinicAnalyticsSummary[]>(() => {
    const map = new Map<
      string,
      {
        total_records: number;
        open_records_count: number;
        total_original_amount: number;
        total_paid: number;
        total_outstanding: number;
        ngo_outstanding: number;
        normal_outstanding: number;
        unclassified_outstanding: number;
        clients: Set<string>;
        providers: Set<string>;
      }
    >();

    let grandTotalOutstanding = 0;

    filteredRecords.forEach(r => {
      const clinicName = r.resolved_clinic_name || 'Unassigned Clinic';
      if (!map.has(clinicName)) {
        map.set(clinicName, {
          total_records: 0,
          open_records_count: 0,
          total_original_amount: 0,
          total_paid: 0,
          total_outstanding: 0,
          ngo_outstanding: 0,
          normal_outstanding: 0,
          unclassified_outstanding: 0,
          clients: new Set<string>(),
          providers: new Set<string>(),
        });
      }

      const item = map.get(clinicName)!;
      const rem = Number(r.remaining_amount) || 0;
      grandTotalOutstanding += rem;

      item.total_records += 1;
      if (rem > 0) item.open_records_count += 1;
      item.total_original_amount += Number(r.original_amount) || 0;
      item.total_paid += Number(r.paid_amount) || 0;
      item.total_outstanding += rem;

      if (r.client_type === 'NGO') item.ngo_outstanding += rem;
      else if (r.client_type === 'UNCLASSIFIED') item.unclassified_outstanding += rem;
      else item.normal_outstanding += rem;

      const clientKey = r.client_id?.trim() ? r.client_id.trim().toUpperCase() : `UNCLASSIFIED_REC:${r.id}`;
      item.clients.add(clientKey);
      if (r.provider_name) item.providers.add(r.provider_name);
    });

    const collectionsByClinic = new Map<string, number>();
    filteredPayments
      .filter(p => p.payment_method !== 'Advance Credit')
      .forEach(p => {
        const linkedRec = recordById.get(p.record_id);
        if (!linkedRec) return;
        const cName = linkedRec.resolved_clinic_name || 'Unassigned Clinic';
        collectionsByClinic.set(cName, (collectionsByClinic.get(cName) || 0) + (Number(p.amount) || 0));
      });

    const result: CartDueClinicAnalyticsSummary[] = [];
    map.forEach((data, clinic_name) => {
      const totalClients = data.clients.size;
      const totalOut = round2(data.total_outstanding);
      result.push({
        clinic_name,
        is_unassigned: clinic_name === 'Unassigned Clinic',
        total_records: data.total_records,
        open_records_count: data.open_records_count,
        total_original_amount: round2(data.total_original_amount),
        total_paid: round2(data.total_paid),
        total_outstanding: totalOut,
        total_collections_received: round2(collectionsByClinic.get(clinic_name) || 0),
        total_clients: totalClients,
        avg_outstanding: totalClients > 0 ? round2(totalOut / totalClients) : 0,
        percentage_contribution:
          grandTotalOutstanding > 0
            ? Math.round((totalOut / grandTotalOutstanding) * 1000) / 10
            : 0,
        ngo_outstanding: round2(data.ngo_outstanding),
        normal_outstanding: round2(data.normal_outstanding),
        unclassified_outstanding: round2(data.unclassified_outstanding),
        unique_providers: data.providers.size,
      });
    });

    return result.sort((a, b) => b.total_outstanding - a.total_outstanding);
  }, [filteredRecords, filteredPayments, recordById]);

  const cartNgoSummaries = useMemo<CartDueNgoAnalyticsSummary[]>(() => {
    return cartNgos.map(ngo => {
      const normId = ngo.client_id.trim().toUpperCase();
      const matchedRecords = filteredRecords.filter(
        r => (r.client_id || '').trim().toUpperCase() === normId
      );

      let totalOutstanding = 0;
      let totalOriginal = 0;
      let totalPaid = 0;
      let openCount = 0;
      const providers = new Set<string>();

      matchedRecords.forEach(r => {
        totalOutstanding += Number(r.remaining_amount) || 0;
        totalOriginal += Number(r.original_amount) || 0;
        totalPaid += Number(r.paid_amount) || 0;
        if (Number(r.remaining_amount) > 0) openCount += 1;
        if (r.provider_name) providers.add(r.provider_name);
      });

      return {
        id: ngo.id,
        ngo_name: ngo.ngo_name,
        client_id: ngo.client_id,
        total_outstanding: round2(totalOutstanding),
        total_original_amount: round2(totalOriginal),
        total_paid: round2(totalPaid),
        record_count: matchedRecords.length,
        open_record_count: openCount,
        providers: Array.from(providers),
        status: ngo.status,
      };
    });
  }, [cartNgos, filteredRecords]);

  const dailyTrends = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    filteredRecords.forEach(r => {
      if (!r.record_date) return;
      const d = r.record_date;
      if (!map.has(d)) map.set(d, { amount: 0, count: 0 });
      const cur = map.get(d)!;
      cur.amount += Number(r.original_amount) || 0;
      cur.count += 1;
    });

    return Array.from(map.entries())
      .map(([date, data]) => ({ date, amount: round2(data.amount), count: data.count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredRecords]);

  const monthlyTrends = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    filteredRecords.forEach(r => {
      if (!r.record_date) return;
      const m = r.record_date.substring(0, 7);
      if (!map.has(m)) map.set(m, { amount: 0, count: 0 });
      const cur = map.get(m)!;
      cur.amount += Number(r.original_amount) || 0;
      cur.count += 1;
    });

    return Array.from(map.entries())
      .map(([month, data]) => ({ month, amount: round2(data.amount), count: data.count }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }, [filteredRecords]);

  const topClients = useMemo(() => clientSummaries.slice(0, 10), [clientSummaries]);

  const followupStatusDistribution = useMemo(() => {
    return [
      { status: "Today's Calls", count: todayFollowups.length, color: '#3B82F6' },
      { status: 'Overdue Calls', count: overdueFollowups.length, color: '#EF4444' },
      { status: 'Upcoming Calls', count: upcomingFollowups.length, color: '#F59E0B' },
      { status: 'Completed', count: completedFollowups.length, color: '#10B981' },
    ];
  }, [todayFollowups, overdueFollowups, upcomingFollowups, completedFollowups]);

  // ==========================================
  // SERVER-SIDE PAGINATED CART DUE RECORDS QUERY
  // ==========================================

  const fetchPaginatedCartDueRecords = useCallback(
    async (params: PaginatedCartDueRecordsParams): Promise<PaginatedCartDueRecordsResult> => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session?.user) {
        return { rows: [], totalCount: 0, error: 'Authenticated Supabase session required.' };
      }

      const page = Math.max(1, params.page);
      const pageSize = Math.max(1, Math.min(200, params.pageSize));
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      const buildFilteredQuery = () => {
        let query = supabase.from('cart_due_records').select('*', { count: 'exact' });

        if (params.clientType && params.clientType !== 'all') {
          if (params.clientType === 'ngo') {
            const ngoIds = Array.from(activeCartNgoMap.values()).map(n => n.client_id);
            if (ngoIds.length > 0) {
              query = query.in('client_id', ngoIds);
            } else {
              query = query.eq('client_type', 'NGO');
            }
          } else if (params.clientType === 'unclassified') {
            query = query.eq('client_id', '');
          } else if (params.clientType === 'normal') {
            query = query.neq('client_id', '');
            const ngoIds = Array.from(activeCartNgoMap.values()).map(n => n.client_id);
            if (ngoIds.length > 0) {
              const escaped = ngoIds.map(id => `"${id.replace(/"/g, '\\"')}"`).join(',');
              query = query.not('client_id', 'in', `(${escaped})`);
            }
          }
        }

        if (params.statuses && params.statuses.length > 0) {
          query = query.in('status', params.statuses);
        }

        if (params.providers && params.providers.length > 0) {
          query = query.in('provider_name', params.providers);
        }

        if (params.providerSearch?.trim()) {
          query = query.ilike('provider_name', `%${params.providerSearch.trim()}%`);
        }

        if (params.clientIdSearch?.trim()) {
          query = query.ilike('client_id', `%${params.clientIdSearch.trim()}%`);
        }

        if (params.search?.trim()) {
          const safe = params.search.trim().replace(/[,()]/g, ' ');
          const searchFields = [
            `client_name.ilike.%${safe}%`,
            `client_id.ilike.%${safe}%`,
            `provider_name.ilike.%${safe}%`,
            `ngo_name.ilike.%${safe}%`,
            ...(clinicColumnReady ? [`clinic_name.ilike.%${safe}%`] : []),
          ];
          query = query.or(searchFields.join(','));
        }

        const win = getDateWindow({
          search: '',
          clientType: 'all',
          datePreset: params.datePreset || 'all',
          startDate: params.startDate,
          endDate: params.endDate,
          providers: [],
          clinics: [],
          statuses: [],
        });

        if (win.exactStr) {
          query = query.eq('record_date', win.exactStr);
        } else {
          if (win.startStr) query = query.gte('record_date', win.startStr);
          if (win.endStr) query = query.lte('record_date', win.endStr);
        }

        return query;
      };

      const enrichRows = (list: CartDueRecord[]) =>
        list.map(r => {
          const rawId = (r.client_id || '').trim();
          const { resolved_clinic_name, clinic_source } = resolveRecordClinic(r);
          const matchedNgo = rawId ? activeCartNgoMap.get(rawId.toUpperCase()) : undefined;
          return {
            ...r,
            original_amount: Number(r.original_amount) || 0,
            paid_amount: Number(r.paid_amount) || 0,
            remaining_amount: Number(r.remaining_amount) || 0,
            client_type: (!rawId ? 'UNCLASSIFIED' : matchedNgo ? 'NGO' : 'NORMAL') as CartDueClientCategory,
            ngo_name: matchedNgo ? matchedNgo.ngo_name : null,
            resolved_clinic_name,
            clinic_source,
          };
        });

      const effectiveSortBy =
        params.sortBy === 'clinic_name' && !clinicColumnReady ? 'record_date' : params.sortBy;

      // If clinic filter is active, evaluate clinic resolution cleanly while keeping deterministic pagination
      if (params.clinics && params.clinics.length > 0) {
        const selectedClinicSet = new Set(params.clinics);
        const query = buildFilteredQuery().order(effectiveSortBy, { ascending: params.sortDir === 'asc' });
        const { data, error } = await query;
        if (error) {
          return { rows: [], totalCount: 0, error: error.message };
        }
        const matched = enrichRows((data || []) as CartDueRecord[]).filter(r =>
          selectedClinicSet.has(r.resolved_clinic_name || 'Unassigned Clinic')
        );
        return {
          rows: matched.slice(from, to + 1),
          totalCount: matched.length,
        };
      }

      const query = buildFilteredQuery()
        .order(effectiveSortBy, { ascending: params.sortDir === 'asc' })
        .range(from, to);

      const { data, count, error } = await query;
      if (error) {
        return { rows: [], totalCount: 0, error: error.message };
      }

      return {
        rows: enrichRows((data || []) as CartDueRecord[]),
        totalCount: count || 0,
      };
    },
    [activeCartNgoMap, resolveRecordClinic, clinicColumnReady]
  );

  // ==========================================
  // VERIFIED CLINIC MAPPING CRUD ACTIONS
  // ==========================================

  const addClinicMapping: CartDueContextType['addClinicMapping'] = async mapping => {
    const { user: authUser, error: authErr } = await requireAuthSession();
    if (authErr || !authUser) return { success: false, error: authErr || 'Authentication required' };

    const cleanClinic = (mapping.clinic_name || '').trim();
    if (!cleanClinic) return { success: false, error: 'Verified Clinic Name is required.' };
    if (mapping.mapping_scope === 'CLIENT_ID' && !mapping.client_id?.trim()) {
      return { success: false, error: 'Client ID is required for Client-level clinic mapping.' };
    }
    if (mapping.mapping_scope === 'PROVIDER' && !mapping.provider_name?.trim()) {
      return { success: false, error: 'Provider Name is required for Provider-level clinic mapping.' };
    }
    if (mapping.mapping_scope === 'RECORD' && !mapping.record_id?.trim()) {
      return { success: false, error: 'Record ID is required for Record-level clinic mapping.' };
    }

    const payload = {
      id: crypto.randomUUID(),
      mapping_scope: mapping.mapping_scope,
      client_id: mapping.mapping_scope === 'CLIENT_ID' ? mapping.client_id!.trim() : null,
      provider_name: mapping.mapping_scope === 'PROVIDER' ? mapping.provider_name!.trim() : null,
      record_id: mapping.mapping_scope === 'RECORD' ? mapping.record_id!.trim() : null,
      clinic_name: cleanClinic,
      notes: mapping.notes?.trim() || null,
      is_active: mapping.is_active !== false,
      verified_by: authUser.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('cart_due_clinic_mappings')
      .insert([payload])
      .select()
      .single();

    if (error || !data) {
      if (isMissingTableOrColumnError(error)) {
        setClinicMappingsReady(false);
        return {
          success: false,
          error:
            'The cart_due_clinic_mappings table is not installed in Supabase yet. Run the updated Cart Due SQL Migration in Settings & SQL first.',
        };
      }
      return { success: false, error: error?.message || 'Failed to create clinic mapping.' };
    }

    setClinicMappingsReady(true);
    setClinicMappings(prev => [data as CartDueClinicMapping, ...prev]);
    return { success: true };
  };

  const updateClinicMapping: CartDueContextType['updateClinicMapping'] = async (id, updates) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const { data, error } = await supabase
      .from('cart_due_clinic_mappings')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to update clinic mapping.' };
    }

    setClinicMappings(prev => prev.map(m => (m.id === id ? (data as CartDueClinicMapping) : m)));
    return { success: true };
  };

  const toggleClinicMappingStatus = async (id: string) => {
    const target = clinicMappings.find(m => m.id === id);
    if (!target) return { success: false, error: 'Clinic mapping not found.' };
    return updateClinicMapping(id, { is_active: !target.is_active });
  };

  const deleteClinicMapping = async (id: string) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const { error } = await supabase.from('cart_due_clinic_mappings').delete().eq('id', id);
    if (error) return { success: false, error: error.message };

    setClinicMappings(prev => prev.filter(m => m.id !== id));
    return { success: true };
  };

  // ==========================================
  // CART DUE RECORD CRUD ACTIONS
  // ==========================================

  const addCartDueRecord: CartDueContextType['addCartDueRecord'] = async params => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const cleanClientId = (params.client_id || '').trim();
    const cleanClientName = (params.client_name || '').trim();
    const cleanProvider = (params.provider_name || '').trim();
    const cleanClinic = params.clinic_name?.trim() || null;
    const origAmount = round2(params.original_amount);

    if (!cleanClientName || !cleanProvider || !params.record_date) {
      return { success: false, error: 'Client Name, Provider Name, and Record Date are required.' };
    }
    if (isNaN(origAmount) || origAmount < 0) {
      return { success: false, error: 'Original amount cannot be negative.' };
    }

    const cls = classifyClientId(cleanClientId);
    const payload: Record<string, unknown> = {
      id: crypto.randomUUID(),
      sr_no: params.sr_no?.trim() || null,
      client_id: cleanClientId,
      client_name: cleanClientName,
      client_type: cls.client_type,
      ngo_name: cls.ngo_name,
      provider_name: cleanProvider,
      clinic_name: cleanClinic,
      record_date: params.record_date,
      original_amount: origAmount,
      paid_amount: 0,
      remaining_amount: origAmount,
      status: (origAmount === 0 ? 'Paid' : 'Unpaid') as CartDueRecordStatus,
      notes: params.notes?.trim() || null,
    };

    let { data, error } = await supabase
      .from('cart_due_records')
      .insert([payload])
      .select()
      .single();

    if (error && isMissingTableOrColumnError(error)) {
      setClinicColumnReady(false);
      if (cleanClinic) {
        const msg =
          'Database column cart_due_records.clinic_name is missing in Supabase. Run the updated Cart Due SQL Migration under Dues Dashboard → Settings & SQL first so Clinic Name is saved.';
        setSyncError(msg);
        return { success: false, error: msg };
      }
      const { clinic_name: _omit, ...fallbackPayload } = payload;
      void _omit;
      const retryRes = await supabase
        .from('cart_due_records')
        .insert([fallbackPayload])
        .select()
        .single();
      data = retryRes.data;
      error = retryRes.error;
    }

    if (error || !data) {
      const msg = error?.message || 'Failed to save Cart Due record to Supabase.';
      setSyncError(msg);
      return { success: false, error: msg };
    }

    const saved: CartDueRecord = {
      ...(data as CartDueRecord),
      original_amount: Number(data.original_amount) || 0,
      paid_amount: Number(data.paid_amount) || 0,
      remaining_amount: Number(data.remaining_amount) || 0,
    };

    setRawRecords(prev => [saved, ...prev]);
    return { success: true, record: saved };
  };

  const updateCartDueRecord: CartDueContextType['updateCartDueRecord'] = async (id, updates) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const target = rawRecords.find(r => r.id === id);
    const nextPaid = target ? target.paid_amount : 0;
    const nextClientId =
      updates.client_id !== undefined ? updates.client_id.trim() : target?.client_id || '';
    const nextOriginal =
      updates.original_amount !== undefined ? round2(updates.original_amount) : target?.original_amount || 0;

    if (target && nextOriginal < target.paid_amount) {
      return {
        success: false,
        error: `Original amount cannot be less than already paid amount (₹${target.paid_amount}).`,
      };
    }

    const nextRemaining = round2(Math.max(0, nextOriginal - nextPaid));
    const nextStatus: CartDueRecordStatus =
      nextRemaining === 0 ? 'Paid' : nextPaid > 0 ? 'Partial' : 'Unpaid';
    const cls = classifyClientId(nextClientId);

    const dbPatch: Record<string, unknown> = {
      sr_no: updates.sr_no !== undefined ? updates.sr_no : target?.sr_no ?? null,
      client_id: nextClientId,
      client_name: updates.client_name !== undefined ? updates.client_name.trim() : target?.client_name,
      client_type: cls.client_type,
      ngo_name: cls.ngo_name,
      provider_name: updates.provider_name !== undefined ? updates.provider_name.trim() : target?.provider_name,
      clinic_name:
        updates.clinic_name !== undefined
          ? updates.clinic_name?.trim() || null
          : target?.clinic_name ?? null,
      record_date: updates.record_date !== undefined ? updates.record_date : target?.record_date,
      original_amount: nextOriginal,
      remaining_amount: nextRemaining,
      status: nextStatus,
      notes: updates.notes !== undefined ? updates.notes : target?.notes ?? null,
      updated_at: new Date().toISOString(),
    };

    let { data, error } = await supabase
      .from('cart_due_records')
      .update(dbPatch)
      .eq('id', id)
      .select()
      .single();

    if (error && isMissingTableOrColumnError(error)) {
      setClinicColumnReady(false);
      if (dbPatch.clinic_name) {
        const msg =
          'Database column cart_due_records.clinic_name is missing in Supabase. Run the updated Cart Due SQL Migration under Dues Dashboard → Settings & SQL first so Clinic Name is saved.';
        setSyncError(msg);
        return { success: false, error: msg };
      }
      const { clinic_name: _omit, ...fallbackPatch } = dbPatch;
      void _omit;
      const retryRes = await supabase
        .from('cart_due_records')
        .update(fallbackPatch)
        .eq('id', id)
        .select()
        .single();
      data = retryRes.data;
      error = retryRes.error;
    }

    if (error || !data) {
      const msg = error?.message || 'Failed to update Cart Due record.';
      setSyncError(msg);
      return { success: false, error: msg };
    }

    const saved: CartDueRecord = {
      ...(data as CartDueRecord),
      original_amount: Number(data.original_amount) || 0,
      paid_amount: Number(data.paid_amount) || 0,
      remaining_amount: Number(data.remaining_amount) || 0,
    };

    setRawRecords(prev => {
      const exists = prev.some(r => r.id === id);
      return exists ? prev.map(r => (r.id === id ? saved : r)) : [saved, ...prev];
    });
    return { success: true };
  };

  const deleteCartDueRecord = async (id: string) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const { error } = await supabase.from('cart_due_records').delete().eq('id', id);
    if (error) {
      setSyncError(error.message);
      return { success: false, error: error.message };
    }

    setRawRecords(prev => prev.filter(r => r.id !== id));
    return { success: true };
  };

  // ==========================================
  // CART DUE NGO MASTER CRUD ACTIONS
  // ==========================================

  const addCartNgo = async (
    ngoData: Omit<CartDueNGO, 'id' | 'created_at' | 'updated_at'>
  ): Promise<{ success: boolean; error?: string }> => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const cleanClientId = (ngoData.client_id || '').trim();
    if (!cleanClientId) return { success: false, error: 'Client ID is required' };
    if (!ngoData.ngo_name.trim()) return { success: false, error: 'NGO Name is required' };

    const normKey = cleanClientId.toUpperCase();
    const duplicate = cartNgos.some(n => n.client_id.trim().toUpperCase() === normKey);
    if (duplicate) {
      return { success: false, error: `Client ID "${cleanClientId}" is already registered in Cart Due NGO Master` };
    }

    const newNgo: CartDueNGO = {
      ...ngoData,
      client_id: cleanClientId,
      ngo_name: ngoData.ngo_name.trim(),
      id: crypto.randomUUID(),
      status: ngoData.status || 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('cart_due_ngo_master')
      .insert([newNgo])
      .select()
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to save Cart Due NGO to Supabase.' };
    }

    const nextNgos = [data as CartDueNGO, ...cartNgos];
    setCartNgos(nextNgos);
    await syncRecordClassificationForNgos(new Set([normKey]), nextNgos);
    return { success: true };
  };

  const updateCartNgo = async (
    id: string,
    updates: Partial<CartDueNGO>
  ): Promise<{ success: boolean; error?: string }> => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const target = cartNgos.find(n => n.id === id);
    if (!target) return { success: false, error: 'Cart Due NGO not found' };

    const nextUpdates = { ...updates };
    if (nextUpdates.client_id !== undefined) {
      const cleanClientId = nextUpdates.client_id.trim();
      if (!cleanClientId) return { success: false, error: 'Client ID cannot be empty' };
      const normKey = cleanClientId.toUpperCase();
      const duplicate = cartNgos.some(n => n.id !== id && n.client_id.trim().toUpperCase() === normKey);
      if (duplicate) {
        return { success: false, error: `Client ID "${cleanClientId}" already in use by another NGO` };
      }
      nextUpdates.client_id = cleanClientId;
    }

    const { data, error } = await supabase
      .from('cart_due_ngo_master')
      .update({ ...nextUpdates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to update Cart Due NGO.' };
    }

    const updatedNgo = data as CartDueNGO;
    const nextNgos = cartNgos.map(n => (n.id === id ? updatedNgo : n));
    setCartNgos(nextNgos);

    const affected = new Set([target.client_id.trim().toUpperCase(), updatedNgo.client_id.trim().toUpperCase()]);
    await syncRecordClassificationForNgos(affected, nextNgos);
    return { success: true };
  };

  const toggleCartNgoStatus = async (id: string) => {
    const target = cartNgos.find(n => n.id === id);
    if (!target) return { success: false, error: 'NGO not found' };
    const nextStatus = target.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    return updateCartNgo(id, { status: nextStatus });
  };

  const deleteCartNgo = async (id: string) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const target = cartNgos.find(n => n.id === id);
    const { error } = await supabase.from('cart_due_ngo_master').delete().eq('id', id);
    if (error) {
      setSyncError(error.message);
      return { success: false, error: error.message };
    }

    const nextNgos = cartNgos.filter(n => n.id !== id);
    setCartNgos(nextNgos);
    if (target) {
      await syncRecordClassificationForNgos(new Set([target.client_id.trim().toUpperCase()]), nextNgos);
    }
    return { success: true };
  };

  const copyFromDuesNgoMaster = async (
    duesNgos: NGO[]
  ): Promise<{ importedCount: number; skippedCount: number; error?: string }> => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { importedCount: 0, skippedCount: duesNgos.length, error: authErr };

    const existingNormIds = new Set(cartNgos.map(n => n.client_id.trim().toUpperCase()));
    const toImport: CartDueNGO[] = [];
    let skipped = 0;

    duesNgos.forEach(dn => {
      const cleanId = (dn.client_id || '').trim();
      if (!cleanId) {
        skipped++;
        return;
      }
      const normId = cleanId.toUpperCase();
      if (existingNormIds.has(normId)) {
        skipped++;
        return;
      }

      existingNormIds.add(normId);
      toImport.push({
        id: crypto.randomUUID(),
        client_id: cleanId,
        ngo_name: dn.ngo_name,
        contact_person: dn.contact_person,
        email: dn.email,
        phone: dn.phone,
        notes: dn.notes ? `Copied from Dues NGO Master. ${dn.notes}` : 'Copied from Dues NGO Master',
        status: dn.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });

    if (toImport.length > 0) {
      const { data, error } = await supabase.from('cart_due_ngo_master').insert(toImport).select();
      if (error) {
        return { importedCount: 0, skippedCount: skipped, error: error.message };
      }

      const inserted = (data || toImport) as CartDueNGO[];
      const nextNgos = [...inserted, ...cartNgos];
      setCartNgos(nextNgos);
      const affected = new Set(inserted.map(n => n.client_id.trim().toUpperCase()));
      await syncRecordClassificationForNgos(affected, nextNgos);
    }

    return { importedCount: toImport.length, skippedCount: skipped };
  };

  // ==========================================
  // TRANSACTION-SAFE PAYMENT & ADVANCE ACTIONS
  // ==========================================

  const recordPayment: CartDueContextType['recordPayment'] = async params => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const paymentAmount = round2(params.amount);
    if (isNaN(paymentAmount) || paymentAmount <= 0) {
      return { success: false, error: 'Payment amount must be greater than zero.' };
    }

    const idempotencyKey = params.idempotencyKey || crypto.randomUUID();

    // Try atomic PostgreSQL RPC first
    const { data: rpcData, error: rpcError } = await supabase.rpc('cart_due_record_payment', {
      p_record_id: params.recordId,
      p_amount: paymentAmount,
      p_payment_method: params.paymentMethod,
      p_reference_no: params.referenceNo || null,
      p_notes: params.notes || null,
      p_idempotency_key: idempotencyKey,
    });

    if (!rpcError && rpcData) {
      const updatedRec = rpcData.record as CartDueRecord;
      const newPayment = rpcData.payment as CartDuePayment;
      const updatedAdv = rpcData.advance_credit as CartDueAdvanceCredit | null;

      if (updatedRec) {
        setRawRecords(prev =>
          prev.map(r =>
            r.id === updatedRec.id
              ? {
                  ...updatedRec,
                  original_amount: Number(updatedRec.original_amount) || 0,
                  paid_amount: Number(updatedRec.paid_amount) || 0,
                  remaining_amount: Number(updatedRec.remaining_amount) || 0,
                }
              : r
          )
        );
      }

      if (newPayment && !rpcData.duplicate) {
        setPayments(prev => [
          { ...newPayment, amount: Number(newPayment.amount) || 0 },
          ...prev,
        ]);
      }

      if (updatedAdv) {
        const normalizedAdv: CartDueAdvanceCredit = {
          ...updatedAdv,
          total_credit: Number(updatedAdv.total_credit) || 0,
          used_credit: Number(updatedAdv.used_credit) || 0,
          available_credit: Number(updatedAdv.available_credit) || 0,
        };
        setAdvanceCredits(prev => {
          const idx = prev.findIndex(a => a.id === normalizedAdv.id);
          if (idx >= 0) {
            return prev.map(a => (a.id === normalizedAdv.id ? normalizedAdv : a));
          }
          return [normalizedAdv, ...prev];
        });
      }

      return {
        success: true,
        isExcess: Boolean(rpcData.is_excess),
        excessAmount: Number(rpcData.excess_amount) || 0,
      };
    }

    // If RPC exists and returned a real domain/SQL error, surface it cleanly
    if (rpcError && !isRpcMissingError(rpcError)) {
      return { success: false, error: rpcError.message };
    }

    // Optimistic-concurrency fallback ONLY if RPC function hasn't been installed yet in Supabase SQL Editor
    const target = rawRecords.find(r => r.id === params.recordId);
    if (!target) return { success: false, error: 'Cart Due record not found.' };

    const currentRemaining = round2(target.remaining_amount);
    const amountAllocatedToDue = Math.min(paymentAmount, currentRemaining);
    const excessAmount = round2(Math.max(0, paymentAmount - currentRemaining));
    const isExcess = excessAmount > 0;

    const nextPaid = round2(target.paid_amount + amountAllocatedToDue);
    const nextRemaining = round2(Math.max(0, currentRemaining - amountAllocatedToDue));
    const nextStatus: CartDueRecordStatus = nextRemaining === 0 ? 'Paid' : 'Partial';

    const { data: updatedRows, error: recUpdateErr } = await supabase
      .from('cart_due_records')
      .update({
        paid_amount: nextPaid,
        remaining_amount: nextRemaining,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', target.id)
      .eq('remaining_amount', target.remaining_amount)
      .select();

    if (recUpdateErr) {
      return { success: false, error: recUpdateErr.message };
    }
    if (!updatedRows || updatedRows.length === 0) {
      await fetchData();
      return {
        success: false,
        error: 'Record balance changed concurrently. Ledger refreshed — please verify and retry.',
      };
    }

    const newPaymentPayload: Record<string, unknown> = {
      id: crypto.randomUUID(),
      record_id: target.id,
      client_id: target.client_id,
      client_name: target.client_name,
      amount: paymentAmount,
      payment_date: new Date().toISOString().split('T')[0],
      payment_method: params.paymentMethod,
      reference_no: params.referenceNo || null,
      notes: params.notes || null,
      is_advance_excess: isExcess,
      recorded_by: (await requireAuthSession()).user?.id || null,
    };

    let { data: payData, error: payErr } = await supabase
      .from('cart_due_payments')
      .insert([newPaymentPayload])
      .select()
      .single();

    if (payErr && isMissingTableOrColumnError(payErr)) {
      const { recorded_by: _omit, ...fallbackPmt } = newPaymentPayload;
      void _omit;
      const retry = await supabase
        .from('cart_due_payments')
        .insert([fallbackPmt])
        .select()
        .single();
      payData = retry.data;
      payErr = retry.error;
    }

    if (payErr || !payData) {
      await fetchData();
      return { success: false, error: payErr?.message || 'Failed to record payment transaction.' };
    }

    if (isExcess && excessAmount > 0) {
      const cleanClientId = target.client_id.trim();
      const { error: globalAdvErr } = await supabase.rpc('global_receive_and_allocate_advance', {
        p_client_id: cleanClientId,
        p_client_name: target.client_name,
        p_amount: excessAmount,
        p_advance_date: new Date().toISOString().split('T')[0],
        p_payment_mode: params.paymentMethod || 'UPI',
        p_reference_no: params.referenceNo || null,
        p_notes: params.notes || 'Excess payment transferred to Global Client Advance Ledger',
        p_source_module: 'PAYMENT_EXCESS',
        p_source_batch_id: null,
        p_source_record_id: target.id,
        p_idempotency_key: `${idempotencyKey}:excess`,
        p_auto_allocate: true,
      });

      if (globalAdvErr) {
        await fetchData();
        return {
          success: false,
          error: isRpcMissingError(globalAdvErr)
            ? 'Excess payment was recorded on the due, but Global Client Advance RPCs are not installed yet. Run the SQL migration in Settings & SQL.'
            : globalAdvErr.message,
        };
      }
    }

    const savedRec = updatedRows[0] as CartDueRecord;
    setRawRecords(prev =>
      prev.map(r =>
        r.id === savedRec.id
          ? {
              ...savedRec,
              original_amount: Number(savedRec.original_amount) || 0,
              paid_amount: Number(savedRec.paid_amount) || 0,
              remaining_amount: Number(savedRec.remaining_amount) || 0,
            }
          : r
      )
    );
    setPayments(prev => [
      { ...(payData as CartDuePayment), amount: Number(payData.amount) || 0 },
      ...prev,
    ]);

    return { success: true, isExcess, excessAmount };
  };

  const addAdvanceCredit: CartDueContextType['addAdvanceCredit'] = async (
    clientId,
    clientName,
    amount,
    paymentMethod,
    notes,
    idempotencyKey
  ) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const cleanId = clientId.trim();
    const cleanName = clientName.trim();
    const depositAmount = round2(amount);
    if (!cleanId || !cleanName || depositAmount <= 0) {
      return { success: false, error: 'Client ID, Client Name, and positive amount are required.' };
    }

    const idemKey = idempotencyKey || crypto.randomUUID();
    const { data: rpcData, error: rpcError } = await supabase.rpc('cart_due_add_advance_credit', {
      p_client_id: cleanId,
      p_client_name: cleanName,
      p_amount: depositAmount,
      p_payment_method: paymentMethod,
      p_notes: notes || null,
      p_idempotency_key: idemKey,
    });

    if (!rpcError && rpcData) {
      const adv = rpcData.advance_credit as CartDueAdvanceCredit;
      const pmt = rpcData.payment as CartDuePayment;
      if (adv) {
        const normalizedAdv: CartDueAdvanceCredit = {
          ...adv,
          total_credit: Number(adv.total_credit) || 0,
          used_credit: Number(adv.used_credit) || 0,
          available_credit: Number(adv.available_credit) || 0,
        };
        setAdvanceCredits(prev => {
          const idx = prev.findIndex(a => a.id === normalizedAdv.id);
          return idx >= 0
            ? prev.map(a => (a.id === normalizedAdv.id ? normalizedAdv : a))
            : [normalizedAdv, ...prev];
        });
      }
      if (pmt && !rpcData.duplicate) {
        setPayments(prev => [{ ...pmt, amount: Number(pmt.amount) || 0 }, ...prev]);
      }
      return { success: true };
    }

    if (rpcError && !isRpcMissingError(rpcError)) {
      return { success: false, error: rpcError.message };
    }

    // Fallback when RPC not yet installed
    const { data: existingAdv } = await supabase
      .from('cart_due_advance_credits')
      .select('*')
      .eq('client_id', cleanId)
      .maybeSingle();

    let savedAdv: CartDueAdvanceCredit | null = null;
    if (existingAdv) {
      const { data: advUpd, error: updErr } = await supabase
        .from('cart_due_advance_credits')
        .update({
          total_credit: round2(Number(existingAdv.total_credit) + depositAmount),
          available_credit: round2(Number(existingAdv.available_credit) + depositAmount),
          client_name: cleanName,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingAdv.id)
        .select()
        .single();

      if (updErr || !advUpd) return { success: false, error: updErr?.message || 'Failed to update advance credit.' };
      savedAdv = advUpd as CartDueAdvanceCredit;
    } else {
      const { data: advIns, error: insErr } = await supabase
        .from('cart_due_advance_credits')
        .insert([
          {
            id: crypto.randomUUID(),
            client_id: cleanId,
            client_name: cleanName,
            total_credit: depositAmount,
            used_credit: 0,
            available_credit: depositAmount,
          },
        ])
        .select()
        .single();

      if (insErr || !advIns) return { success: false, error: insErr?.message || 'Failed to create advance credit.' };
      savedAdv = advIns as CartDueAdvanceCredit;
    }

    const pmtPayload: Record<string, unknown> = {
      id: crypto.randomUUID(),
      record_id: 'advance-credit',
      client_id: cleanId,
      client_name: cleanName,
      amount: depositAmount,
      payment_date: new Date().toISOString().split('T')[0],
      payment_method: paymentMethod,
      notes: notes || 'Direct Advance Credit Deposit',
      is_advance_excess: true,
      recorded_by: (await requireAuthSession()).user?.id || null,
    };

    let { data: pmtData, error: pmtErr } = await supabase
      .from('cart_due_payments')
      .insert([pmtPayload])
      .select()
      .single();

    if (pmtErr && isMissingTableOrColumnError(pmtErr)) {
      const { recorded_by: _omit, ...fallbackPmt } = pmtPayload;
      void _omit;
      const retry = await supabase
        .from('cart_due_payments')
        .insert([fallbackPmt])
        .select()
        .single();
      pmtData = retry.data;
      pmtErr = retry.error;
    }

    if (pmtErr || !pmtData) {
      await fetchData();
      return { success: false, error: pmtErr?.message || 'Failed to record advance deposit payment.' };
    }

    setAdvanceCredits(prev => {
      const idx = prev.findIndex(a => a.id === savedAdv!.id);
      return idx >= 0
        ? prev.map(a => (a.id === savedAdv!.id ? savedAdv! : a))
        : [savedAdv!, ...prev];
    });
    setPayments(prev => [{ ...(pmtData as CartDuePayment), amount: Number(pmtData.amount) || 0 }, ...prev]);

    return { success: true };
  };

  const allocateAdvanceCredit: CartDueContextType['allocateAdvanceCredit'] = async (
    advanceCreditId,
    recordId,
    amount,
    notes,
    idempotencyKey
  ) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const allocAmount = round2(amount);
    if (isNaN(allocAmount) || allocAmount <= 0) {
      return { success: false, error: 'Allocation amount must be greater than zero.' };
    }

    const idemKey = idempotencyKey || crypto.randomUUID();
    const { data: rpcData, error: rpcError } = await supabase.rpc('cart_due_allocate_advance_credit', {
      p_advance_credit_id: advanceCreditId,
      p_record_id: recordId,
      p_amount: allocAmount,
      p_notes: notes || null,
      p_idempotency_key: idemKey,
    });

    if (!rpcError && rpcData) {
      const adv = rpcData.advance_credit as CartDueAdvanceCredit;
      const rec = rpcData.record as CartDueRecord;
      const alloc = rpcData.allocation as CartDueAdvanceAllocation;
      const pmt = rpcData.payment as CartDuePayment | undefined;

      if (adv) {
        setAdvanceCredits(prev =>
          prev.map(a =>
            a.id === adv.id
              ? {
                  ...adv,
                  total_credit: Number(adv.total_credit) || 0,
                  used_credit: Number(adv.used_credit) || 0,
                  available_credit: Number(adv.available_credit) || 0,
                }
              : a
          )
        );
      }
      if (rec) {
        setRawRecords(prev =>
          prev.map(r =>
            r.id === rec.id
              ? {
                  ...rec,
                  original_amount: Number(rec.original_amount) || 0,
                  paid_amount: Number(rec.paid_amount) || 0,
                  remaining_amount: Number(rec.remaining_amount) || 0,
                }
              : r
          )
        );
      }
      if (alloc && !rpcData.duplicate) {
        setAdvanceAllocations(prev => [
          { ...alloc, allocated_amount: Number(alloc.allocated_amount) || 0 },
          ...prev,
        ]);
      }
      if (pmt && !rpcData.duplicate) {
        setPayments(prev => [{ ...pmt, amount: Number(pmt.amount) || 0 }, ...prev]);
      }
      return { success: true };
    }

    if (rpcError && !isRpcMissingError(rpcError)) {
      return { success: false, error: rpcError.message };
    }

    // Optimistic-concurrency fallback
    const adv = advanceCredits.find(a => a.id === advanceCreditId);
    if (!adv) return { success: false, error: 'Advance credit account not found.' };
    const targetRec = rawRecords.find(r => r.id === recordId);
    if (!targetRec) return { success: false, error: 'Cart Due record not found.' };

    if (allocAmount > adv.available_credit) {
      return { success: false, error: 'Requested amount exceeds available advance credit.' };
    }
    if (allocAmount > targetRec.remaining_amount) {
      return { success: false, error: 'Allocation exceeds the record remaining balance.' };
    }

    const nextUsed = round2(adv.used_credit + allocAmount);
    const nextAvail = round2(adv.available_credit - allocAmount);
    const { data: advRows, error: advErr } = await supabase
      .from('cart_due_advance_credits')
      .update({ used_credit: nextUsed, available_credit: nextAvail, updated_at: new Date().toISOString() })
      .eq('id', adv.id)
      .eq('available_credit', adv.available_credit)
      .select();

    if (advErr) return { success: false, error: advErr.message };
    if (!advRows || advRows.length === 0) {
      await fetchData();
      return { success: false, error: 'Advance credit changed concurrently. Please retry.' };
    }

    const nextPaid = round2(targetRec.paid_amount + allocAmount);
    const nextRemaining = round2(targetRec.remaining_amount - allocAmount);
    const nextStatus: CartDueRecordStatus = nextRemaining === 0 ? 'Paid' : 'Partial';

    const { data: recRows, error: recErr } = await supabase
      .from('cart_due_records')
      .update({
        paid_amount: nextPaid,
        remaining_amount: nextRemaining,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetRec.id)
      .eq('remaining_amount', targetRec.remaining_amount)
      .select();

    if (recErr || !recRows || recRows.length === 0) {
      // Compensate advance credit deduction
      await supabase
        .from('cart_due_advance_credits')
        .update({ used_credit: adv.used_credit, available_credit: adv.available_credit })
        .eq('id', adv.id);
      await fetchData();
      return { success: false, error: recErr?.message || 'Target record modified concurrently. Please retry.' };
    }

    const allocPayload = {
      id: crypto.randomUUID(),
      advance_credit_id: adv.id,
      client_id: adv.client_id,
      record_id: targetRec.id,
      allocated_amount: allocAmount,
      allocated_date: new Date().toISOString().split('T')[0],
      notes: notes || `Allocated from advance credit to record ${targetRec.sr_no || targetRec.id}`,
    };

    const { data: allocData, error: allocErr } = await supabase
      .from('cart_due_advance_allocations')
      .insert([allocPayload])
      .select()
      .single();

    if (allocErr) {
      await fetchData();
      return { success: false, error: allocErr.message };
    }

    const pmtPayload: Record<string, unknown> = {
      id: crypto.randomUUID(),
      record_id: targetRec.id,
      client_id: targetRec.client_id,
      client_name: targetRec.client_name,
      amount: allocAmount,
      payment_date: new Date().toISOString().split('T')[0],
      payment_method: 'Advance Credit' as CartDuePaymentMethod,
      notes: `Allocated from Advance Credit Account #${adv.id.substring(0, 8)}`,
      is_advance_excess: false,
      recorded_by: (await requireAuthSession()).user?.id || null,
    };

    let { data: pmtData, error: pmtErr } = await supabase
      .from('cart_due_payments')
      .insert([pmtPayload])
      .select()
      .single();

    if (pmtErr && isMissingTableOrColumnError(pmtErr)) {
      const { recorded_by: _omit, ...fallbackPmt } = pmtPayload;
      void _omit;
      const retry = await supabase
        .from('cart_due_payments')
        .insert([fallbackPmt])
        .select()
        .single();
      pmtData = retry.data;
      pmtErr = retry.error;
    }

    if (pmtErr) {
      await fetchData();
      return { success: false, error: pmtErr.message };
    }

    setAdvanceCredits(prev => prev.map(a => (a.id === adv.id ? (advRows[0] as CartDueAdvanceCredit) : a)));
    setRawRecords(prev => prev.map(r => (r.id === targetRec.id ? (recRows[0] as CartDueRecord) : r)));
    if (allocData) setAdvanceAllocations(prev => [allocData as CartDueAdvanceAllocation, ...prev]);
    if (pmtData) setPayments(prev => [pmtData as CartDuePayment, ...prev]);

    return { success: true };
  };

  // ==========================================
  // FOLLOW-UP CRM, NOTES & REMINDERS ACTIONS
  // ==========================================

  const addFollowup = async (
    followupData: Omit<CartDueFollowup, 'id' | 'created_at' | 'updated_at'>
  ): Promise<CartDueFollowup> => {
    const { user: authUser, error: authErr } = await requireAuthSession();
    if (authErr || !authUser) {
      throw new Error(authErr || 'Authentication required');
    }

    const payload = {
      id: crypto.randomUUID(),
      record_id: followupData.record_id || null,
      client_id: followupData.client_id.trim(),
      client_name: followupData.client_name.trim(),
      provider_name: followupData.provider_name || null,
      contact_person: followupData.contact_person || null,
      phone: followupData.phone || null,
      contact_method: followupData.contact_method,
      contact_result: followupData.contact_result,
      notes: followupData.notes.trim(),
      followup_date: followupData.followup_date,
      next_followup_date: followupData.next_followup_date || null,
      has_reminder: Boolean(followupData.has_reminder),
      status: followupData.status || 'Pending',
    };

    const { data, error } = await supabase
      .from('cart_due_followups')
      .insert([payload])
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed to save follow-up to Supabase');
    }

    const saved = data as CartDueFollowup;
    setFollowups(prev => [saved, ...prev]);

    // Persist reminder if requested
    if (saved.has_reminder && saved.next_followup_date) {
      const reminderPayload = {
        id: crypto.randomUUID(),
        followup_id: saved.id,
        user_id: authUser.id,
        reminder_time: `${saved.next_followup_date}T09:00:00Z`,
        is_dismissed: false,
      };
      const { data: remData, error: remErr } = await supabase
        .from('cart_due_reminders')
        .insert([reminderPayload])
        .select()
        .single();

      if (!remErr && remData) {
        setReminders(prev => [...prev, remData as CartDueReminder]);
      }
    }

    return saved;
  };

  const updateFollowup = async (id: string, updates: Partial<CartDueFollowup>) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const { data, error } = await supabase
      .from('cart_due_followups')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to update follow-up.' };
    }

    setFollowups(prev => prev.map(f => (f.id === id ? (data as CartDueFollowup) : f)));
    return { success: true };
  };

  const completeFollowup = async (id: string, notes?: string) => {
    const target = followups.find(f => f.id === id);
    if (!target) return { success: false, error: 'Follow-up not found.' };

    const mergedNotes = notes ? `${target.notes}\n[Resolution]: ${notes}` : target.notes;
    return updateFollowup(id, { status: 'Completed', notes: mergedNotes });
  };

  const deleteFollowup = async (id: string) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const { error } = await supabase.from('cart_due_followups').delete().eq('id', id);
    if (error) return { success: false, error: error.message };

    setFollowups(prev => prev.filter(f => f.id !== id));
    setFollowupNotes(prev => prev.filter(n => n.followup_id !== id));
    setReminders(prev => prev.filter(r => r.followup_id !== id));
    return { success: true };
  };

  const addFollowupNote = async (followupId: string, noteText: string) => {
    const { user: authUser, error: authErr } = await requireAuthSession();
    if (authErr || !authUser) return { success: false, error: authErr || 'Auth required' };

    const cleanNote = noteText.trim();
    if (!cleanNote) return { success: false, error: 'Note text cannot be empty.' };

    const { data, error } = await supabase
      .from('cart_due_followup_notes')
      .insert([
        {
          id: crypto.randomUUID(),
          followup_id: followupId,
          author_id: authUser.id,
          note_text: cleanNote,
        },
      ])
      .select()
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to save follow-up note.' };
    }

    setFollowupNotes(prev => [...prev, data as CartDueFollowupNote]);
    return { success: true };
  };

  const dismissReminder = async (reminderId: string) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const { error } = await supabase
      .from('cart_due_reminders')
      .update({ is_dismissed: true })
      .eq('id', reminderId);

    if (error) return { success: false, error: error.message };

    setReminders(prev => prev.map(r => (r.id === reminderId ? { ...r, is_dismissed: true } : r)));
    return { success: true };
  };

  // ==========================================
  // IMPORT & BATCH OPERATIONS
  // ==========================================

  const commitImport: CartDueContextType['commitImport'] = async (
    recordsToInsert,
    recordsToUpdate,
    batchMeta
  ) => {
    const { user: authUser, error: authErr } = await requireAuthSession();
    if (authErr || !authUser) return { success: false, error: authErr || 'Auth required' };

    try {
      const batchId = crypto.randomUUID();
      let totalOutstandingBatch = 0;
      let ngoCount = 0;
      let normalCount = 0;
      let unclassifiedCount = 0;

      const preparedInserts: CartDueRecord[] = recordsToInsert.map(r => {
        totalOutstandingBatch += Number(r.original_amount) || 0;
        const normId = (r.client_id || '').trim();
        let cat: CartDueClientCategory = 'UNCLASSIFIED';
        let ngoName: string | null = null;
        if (!normId) {
          unclassifiedCount++;
        } else if (activeCartNgoMap.has(normId.toUpperCase())) {
          cat = 'NGO';
          ngoName = activeCartNgoMap.get(normId.toUpperCase())!.ngo_name;
          ngoCount++;
        } else {
          cat = 'NORMAL';
          normalCount++;
        }

        return {
          ...r,
          id: crypto.randomUUID(),
          client_type: cat,
          ngo_name: ngoName,
          import_batch_id: batchId,
        };
      });

      const baseBatchPayload = {
        id: batchId,
        file_name: batchMeta.fileName,
        file_size: batchMeta.fileSize,
        total_rows: batchMeta.totalRows,
        imported_rows: recordsToInsert.length,
        skipped_rows: batchMeta.skippedCount,
        updated_rows: recordsToUpdate.length,
        total_outstanding_imported: round2(totalOutstandingBatch),
        uploaded_by: authUser.id,
      };

      const extendedBatchPayload = {
        ...baseBatchPayload,
        ngo_count: ngoCount,
        normal_count: normalCount,
        unclassified_count: unclassifiedCount,
      };

      let batchData: CartDueImportBatch | null = null;
      const { data: extData, error: extErr } = await supabase
        .from('cart_due_import_batches')
        .insert([extendedBatchPayload])
        .select()
        .single();

      if (extErr && (extErr.code === '42703' || extErr.code === 'PGRST204')) {
        // Fallback if optional count columns haven't been added via SQL upgrade yet
        const { data: baseData, error: baseErr } = await supabase
          .from('cart_due_import_batches')
          .insert([baseBatchPayload])
          .select()
          .single();
        if (baseErr || !baseData) {
          return { success: false, error: baseErr?.message || 'Failed to create import batch.' };
        }
        batchData = {
          ...(baseData as CartDueImportBatch),
          ngo_count: ngoCount,
          normal_count: normalCount,
          unclassified_count: unclassifiedCount,
        };
      } else if (extErr || !extData) {
        return { success: false, error: extErr?.message || 'Failed to create import batch.' };
      } else {
        batchData = extData as CartDueImportBatch;
      }

      // Insert records in chunks of 200; require clinic_name column when any imported row specifies a Clinic Name
      const insertedRecords: CartDueRecord[] = [];
      for (let i = 0; i < preparedInserts.length; i += 200) {
        const chunk = preparedInserts.slice(i, i + 200);
        const chunkHasClinic = chunk.some(r => Boolean(r.clinic_name && r.clinic_name.trim()));
        let { data: chunkData, error: chunkErr } = await supabase
          .from('cart_due_records')
          .insert(chunk)
          .select();

        if (chunkErr && isMissingTableOrColumnError(chunkErr)) {
          setClinicColumnReady(false);
          if (chunkHasClinic) {
            await supabase.from('cart_due_records').delete().eq('import_batch_id', batchId);
            await supabase.from('cart_due_import_batches').delete().eq('id', batchId);
            return {
              success: false,
              error:
                'Database column cart_due_records.clinic_name is missing in Supabase. Run the updated Cart Due SQL Migration under Dues Dashboard → Settings & SQL before importing so Clinic Name is saved with every record.',
            };
          }
          const strippedChunk = chunk.map(({ clinic_name: _omit, ...rest }) => {
            void _omit;
            return rest;
          });
          const retryRes = await supabase
            .from('cart_due_records')
            .insert(strippedChunk)
            .select();
          chunkData = retryRes.data;
          chunkErr = retryRes.error;
        }

        if (chunkErr) {
          // Rollback batch & partial inserts on failure
          await supabase.from('cart_due_records').delete().eq('import_batch_id', batchId);
          await supabase.from('cart_due_import_batches').delete().eq('id', batchId);
          return { success: false, error: `Import insert error: ${chunkErr.message}` };
        }
        if (chunkData) {
          insertedRecords.push(...(chunkData as CartDueRecord[]));
        }
      }

      // Update duplicate records if chosen
      for (const item of recordsToUpdate) {
        const { error: updErr } = await supabase
          .from('cart_due_records')
          .update(item.data)
          .eq('id', item.id);
        if (updErr) {
          if (isMissingTableOrColumnError(updErr) && item.data.clinic_name) {
            setClinicColumnReady(false);
            return {
              success: false,
              error:
                'Database column cart_due_records.clinic_name is missing in Supabase. Run the updated Cart Due SQL Migration under Dues Dashboard → Settings & SQL before updating Clinic Name.',
            };
          }
          return { success: false, error: `Failed to update duplicate record: ${updErr.message}` };
        }
      }

      // Persist rejected rows into cart_due_import_errors
      let persistedErrors: CartDueImportError[] = [];
      if (batchMeta.invalidRows && batchMeta.invalidRows.length > 0) {
        const errRows = batchMeta.invalidRows.map(inv => ({
          id: crypto.randomUUID(),
          batch_id: batchId,
          row_index: inv.rowIndex,
          client_name: String(inv.raw['Client'] || inv.raw['client_name'] || '') || null,
          client_id: String(inv.raw['Client id'] || inv.raw['client_id'] || '') || null,
          raw_data: inv.raw,
          error_message: inv.error,
        }));

        const { data: errInsertData } = await supabase
          .from('cart_due_import_errors')
          .insert(errRows)
          .select();
        if (errInsertData) {
          persistedErrors = errInsertData as CartDueImportError[];
        }
      }

      setRawRecords(prev => {
        let updated = [...prev];
        recordsToUpdate.forEach(u => {
          updated = updated.map(r => (r.id === u.id ? { ...r, ...u.data } : r));
        });
        return [...insertedRecords, ...updated];
      });

      if (batchData) {
        setImportBatches(prev => [batchData!, ...prev]);
      }
      if (persistedErrors.length > 0) {
        setImportErrors(prev => [...persistedErrors, ...prev]);
      }

      return { success: true, batchId };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Import failed unexpectedly',
      };
    }
  };

  const recordImportErrors: CartDueContextType['recordImportErrors'] = async (batchId, errors) => {
    if (!batchId || errors.length === 0) return;
    const rows = errors.map(e => ({
      id: crypto.randomUUID(),
      batch_id: batchId,
      row_index: e.rowIndex,
      client_name: e.clientName || null,
      client_id: e.clientId || null,
      raw_data: e.raw,
      error_message: e.error,
    }));
    const { data } = await supabase.from('cart_due_import_errors').insert(rows).select();
    if (data && data.length > 0) {
      setImportErrors(prev => [...(data as CartDueImportError[]), ...prev]);
    }
  };

  const deleteBatch = async (batchId: string) => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const { error: recErr } = await supabase
      .from('cart_due_records')
      .delete()
      .eq('import_batch_id', batchId);
    if (recErr) return { success: false, error: recErr.message };

    const { error: batchErr } = await supabase
      .from('cart_due_import_batches')
      .delete()
      .eq('id', batchId);
    if (batchErr) return { success: false, error: batchErr.message };

    setRawRecords(prev => prev.filter(r => r.import_batch_id !== batchId));
    setImportBatches(prev => prev.filter(b => b.id !== batchId));
    setImportErrors(prev => prev.filter(e => e.batch_id !== batchId));
    return { success: true };
  };

  const deleteSelectedRecords = async (ids: string[]) => {
    if (ids.length === 0) return { success: true };
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const { error } = await supabase.from('cart_due_records').delete().in('id', ids);
    if (error) return { success: false, error: error.message };

    setRawRecords(prev => prev.filter(r => !ids.includes(r.id)));
    return { success: true };
  };

  // STRICTLY ISOLATED: Deletes ONLY Cart Due transactional data, leaving regular invoices, NGO, tasks 100% untouched
  const deleteAllCartDueData = async () => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const zeroUuid = '00000000-0000-0000-0000-000000000000';
    const tablesToClear = [
      'cart_due_followup_notes',
      'cart_due_reminders',
      'cart_due_followups',
      'cart_due_advance_allocations',
      'cart_due_payments',
      'cart_due_advance_credits',
      'cart_due_import_errors',
      'cart_due_records',
      'cart_due_import_batches',
    ] as const;

    for (const tbl of tablesToClear) {
      const { error } = await supabase.from(tbl).delete().neq('id', zeroUuid);
      if (error) {
        setSyncError(`Failed clearing ${tbl}: ${error.message}`);
        return { success: false, error: error.message };
      }
    }

    setRawRecords([]);
    setPayments([]);
    setAdvanceCredits([]);
    setAdvanceAllocations([]);
    setFollowups([]);
    setFollowupNotes([]);
    setReminders([]);
    setImportBatches([]);
    setImportErrors([]);
    return { success: true };
  };

  return (
    <CartDueContext.Provider
      value={{
        records,
        filteredRecords,
        payments: categorizedPayments,
        filteredPayments,
        advanceCredits,
        advanceAllocations,
        followups: categorizedFollowups,
        filteredFollowups,
        followupNotes,
        reminders,
        importBatches,
        importErrors,
        cartNgos,
        clinicMappings,
        clinicMappingsReady,
        clinicColumnReady,
        loading,
        syncError,
        isAuthenticatedSession,
        refreshData: fetchData,
        filters,
        setFilters,
        resetFilters,
        totalCartOutstanding,
        totalCartClients,
        totalCartRecords,
        todayFollowupsCount,
        overdueFollowupsCount,
        totalCollectionReceived,
        availableAdvanceCredit,
        totalCartNgoOutstanding,
        totalNormalClientOutstanding,
        totalUnclassifiedOutstanding,
        ngoClientCount,
        normalClientCount,
        unclassifiedClientCount,
        unfilteredCategoryTotals,
        clientSummaries,
        providerSummaries,
        clinicSummaries,
        cartNgoSummaries,
        dailyTrends,
        monthlyTrends,
        topClients,
        followupStatusDistribution,
        availableProviders,
        availableClinics,
        availableClients,
        fetchPaginatedCartDueRecords,
        allFollowups,
        todayFollowups,
        upcomingFollowups,
        overdueFollowups,
        completedFollowups,
        addCartDueRecord,
        updateCartDueRecord,
        deleteCartDueRecord,
        addClinicMapping,
        updateClinicMapping,
        toggleClinicMappingStatus,
        deleteClinicMapping,
        addCartNgo,
        updateCartNgo,
        toggleCartNgoStatus,
        deleteCartNgo,
        copyFromDuesNgoMaster,
        recordPayment,
        addAdvanceCredit,
        allocateAdvanceCredit,
        addFollowup,
        updateFollowup,
        completeFollowup,
        deleteFollowup,
        addFollowupNote,
        dismissReminder,
        commitImport,
        recordImportErrors,
        deleteBatch,
        deleteSelectedRecords,
        deleteAllCartDueData,
      }}
    >
      {children}
    </CartDueContext.Provider>
  );
};

export function useCartDue(): CartDueContextType {
  const context = useContext(CartDueContext);
  if (!context) {
    throw new Error('useCartDue must be used within a CartDueProvider');
  }
  return context;
}
