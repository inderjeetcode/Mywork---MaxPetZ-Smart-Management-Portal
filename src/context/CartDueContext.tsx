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
  NGO,
} from '../types';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { subDays, startOfMonth, endOfMonth, subMonths, isWithinInterval, parseISO, startOfDay } from 'date-fns';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

interface CartDueContextType {
  records: CartDueRecord[];
  filteredRecords: CartDueRecord[];
  payments: CartDuePayment[];
  advanceCredits: CartDueAdvanceCredit[];
  advanceAllocations: CartDueAdvanceAllocation[];
  followups: CartDueFollowup[];
  followupNotes: CartDueFollowupNote[];
  reminders: CartDueReminder[];
  importBatches: CartDueImportBatch[];
  importErrors: CartDueImportError[];
  cartNgos: CartDueNGO[];
  loading: boolean;
  syncError: string | null;
  isAuthenticatedSession: boolean;
  refreshData: () => Promise<void>;
  filters: CartDueFilterState;
  setFilters: React.Dispatch<React.SetStateAction<CartDueFilterState>>;
  resetFilters: () => void;

  // 7 Primary Cart Due KPIs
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
  clientSummaries: CartDueClientSummary[];
  providerSummaries: CartDueProviderSummary[];
  cartNgoSummaries: CartDueNgoAnalyticsSummary[];
  dailyTrends: { date: string; amount: number; count: number }[];
  monthlyTrends: { month: string; amount: number; count: number }[];
  topClients: CartDueClientSummary[];
  followupStatusDistribution: { status: string; count: number; color: string }[];
  availableProviders: string[];
  availableClients: { id: string; name: string }[];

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
    record_date: string;
    original_amount: number;
    sr_no?: string;
    notes?: string;
  }) => Promise<{ success: boolean; record?: CartDueRecord; error?: string }>;
  updateCartDueRecord: (
    id: string,
    updates: Partial<Pick<CartDueRecord, 'client_id' | 'client_name' | 'provider_name' | 'record_date' | 'original_amount' | 'sr_no' | 'notes'>>
  ) => Promise<{ success: boolean; error?: string }>;
  deleteCartDueRecord: (id: string) => Promise<{ success: boolean; error?: string }>;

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
  ) => Promise<{ success: boolean; error?: string }>;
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

  // Load all 10 Cart Due tables directly from Supabase (no localStorage primary DB)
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

  // Dynamic automatic classification view on top of DB records
  const records = useMemo<CartDueRecord[]>(() => {
    return rawRecords.map(r => {
      const rawId = (r.client_id || '').trim();
      if (!rawId) {
        return { ...r, client_type: 'UNCLASSIFIED', ngo_name: null };
      }
      const matchedNgo = activeCartNgoMap.get(rawId.toUpperCase());
      if (matchedNgo) {
        return { ...r, client_type: 'NGO', ngo_name: matchedNgo.ngo_name };
      }
      return { ...r, client_type: 'NORMAL', ngo_name: null };
    });
  }, [rawRecords, activeCartNgoMap]);

  const availableProviders = useMemo(() => {
    return Array.from(new Set(records.map(r => r.provider_name).filter(Boolean))).sort();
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

  const filteredRecords = useMemo(() => {
    const today = new Date();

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

      if (filters.statuses.length > 0 && !filters.statuses.includes(rec.status)) {
        return false;
      }

      if (filters.datePreset !== 'all' && rec.record_date) {
        try {
          const recDate = parseISO(rec.record_date);
          if (filters.datePreset === 'today') {
            const todayStr = today.toISOString().split('T')[0];
            if (rec.record_date !== todayStr) return false;
          } else if (filters.datePreset === 'yesterday') {
            const ydayStr = subDays(today, 1).toISOString().split('T')[0];
            if (rec.record_date !== ydayStr) return false;
          } else if (filters.datePreset === 'last_7_days') {
            const start = subDays(today, 7);
            if (!isWithinInterval(recDate, { start, end: today })) return false;
          } else if (filters.datePreset === 'last_30_days') {
            const start = subDays(today, 30);
            if (!isWithinInterval(recDate, { start, end: today })) return false;
          } else if (filters.datePreset === 'this_month') {
            const start = startOfMonth(today);
            const end = endOfMonth(today);
            if (!isWithinInterval(recDate, { start, end })) return false;
          } else if (filters.datePreset === 'last_month') {
            const lastM = subMonths(today, 1);
            const start = startOfMonth(lastM);
            const end = endOfMonth(lastM);
            if (!isWithinInterval(recDate, { start, end })) return false;
          } else if (filters.datePreset === 'custom') {
            if (filters.startDate && rec.record_date < filters.startDate) return false;
            if (filters.endDate && rec.record_date > filters.endDate) return false;
          }
        } catch {
          // ignore invalid date
        }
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

  const { allFollowups, todayFollowups, upcomingFollowups, overdueFollowups, completedFollowups } =
    useMemo(() => {
      const todayDate = startOfDay(new Date());

      const todayList: CartDueFollowup[] = [];
      const upcomingList: CartDueFollowup[] = [];
      const overdueList: CartDueFollowup[] = [];
      const completedList: CartDueFollowup[] = [];

      categorizedFollowups.forEach(f => {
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
        allFollowups: categorizedFollowups,
        todayFollowups: todayList,
        upcomingFollowups: upcomingList,
        overdueFollowups: overdueList,
        completedFollowups: completedList,
      };
    }, [categorizedFollowups]);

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

    records.forEach(r => {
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
        if (remaining > 0) unclassifiedClients.add(normId || `anon_${r.id}`);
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
  }, [records]);

  const totalCartClients = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => {
      if (r.remaining_amount > 0 && r.client_id) {
        set.add(r.client_id.trim().toUpperCase());
      }
    });
    return set.size;
  }, [records]);

  const totalCartRecords = records.length;
  const todayFollowupsCount = todayFollowups.length;
  const overdueFollowupsCount = overdueFollowups.length;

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

  // Prevent double-counting: exclude internal 'Advance Credit' allocations since cash was already counted upon receipt/deposit
  const totalCollectionReceived = useMemo(() => {
    return round2(
      payments
        .filter(p => p.payment_method !== 'Advance Credit')
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    );
  }, [payments]);

  const availableAdvanceCredit = useMemo(() => {
    return round2(advanceCredits.reduce((sum, a) => sum + (Number(a.available_credit) || 0), 0));
  }, [advanceCredits]);

  const clientSummaries = useMemo<CartDueClientSummary[]>(() => {
    const map = new Map<
      string,
      {
        client_id_display: string;
        client_name: string;
        client_type: CartDueClientCategory;
        ngo_name?: string | null;
        total_original_due: number;
        total_paid: number;
        remaining_due: number;
        record_count: number;
        open_records_count: number;
        providers: Set<string>;
        last_record_date: string;
      }
    >();

    records.forEach(r => {
      const cleanId = (r.client_id || '').trim();
      const key = cleanId ? cleanId.toUpperCase() : `UNCLASSIFIED:${r.client_name.trim().toUpperCase()}`;

      if (!map.has(key)) {
        map.set(key, {
          client_id_display: cleanId,
          client_name: r.client_name,
          client_type: r.client_type || 'NORMAL',
          ngo_name: r.ngo_name,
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
      c.total_original_due += Number(r.original_amount) || 0;
      c.total_paid += Number(r.paid_amount) || 0;
      c.remaining_due += Number(r.remaining_amount) || 0;
      c.record_count += 1;
      if (r.remaining_amount > 0) c.open_records_count += 1;
      if (r.provider_name) c.providers.add(r.provider_name);
      if (r.record_date > c.last_record_date) c.last_record_date = r.record_date;
    });

    const creditMap = new Map<string, number>();
    advanceCredits.forEach(a => {
      creditMap.set(a.client_id.trim().toUpperCase(), Number(a.available_credit) || 0);
    });

    const followupStatusMap = new Map<string, { status: 'Overdue' | 'Today' | 'Upcoming' | 'None'; lastDate?: string }>();
    followups.forEach(f => {
      const key = f.client_id.trim().toUpperCase();
      const current = followupStatusMap.get(key);
      const isOverdue = overdueFollowups.some(o => o.id === f.id);
      const isToday = todayFollowups.some(t => t.id === f.id);
      const isUpcoming = upcomingFollowups.some(u => u.id === f.id);

      let status: 'Overdue' | 'Today' | 'Upcoming' | 'None' = 'None';
      if (isOverdue) status = 'Overdue';
      else if (isToday) status = 'Today';
      else if (isUpcoming) status = 'Upcoming';

      if (!current || status === 'Overdue') {
        followupStatusMap.set(key, { status, lastDate: f.followup_date });
      }
    });

    const result: CartDueClientSummary[] = [];
    map.forEach((data, key) => {
      const followupInfo = followupStatusMap.get(key);
      result.push({
        client_id: data.client_id_display,
        client_name: data.client_name,
        client_type: data.client_type,
        ngo_name: data.ngo_name,
        total_original_due: round2(data.total_original_due),
        total_paid: round2(data.total_paid),
        remaining_due: round2(data.remaining_due),
        available_advance_credit: creditMap.get(key) || 0,
        record_count: data.record_count,
        open_records_count: data.open_records_count,
        providers: Array.from(data.providers),
        last_record_date: data.last_record_date,
        last_followup_date: followupInfo?.lastDate,
        followup_status: followupInfo?.status || 'None',
      });
    });

    return result.sort((a, b) => b.remaining_due - a.remaining_due);
  }, [records, advanceCredits, followups, overdueFollowups, todayFollowups, upcomingFollowups]);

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
        clients: Set<string>;
      }
    >();

    records.forEach(r => {
      const p = r.provider_name || 'General Provider';
      if (!map.has(p)) {
        map.set(p, {
          total_records: 0,
          total_original_amount: 0,
          total_paid: 0,
          total_outstanding: 0,
          ngo_outstanding: 0,
          normal_outstanding: 0,
          clients: new Set<string>(),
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
      } else {
        item.normal_outstanding += rem;
      }
      if (r.client_id) item.clients.add(r.client_id);
    });

    const result: CartDueProviderSummary[] = [];
    map.forEach((data, provider_name) => {
      const collection_rate =
        data.total_original_amount > 0 ? (data.total_paid / data.total_original_amount) * 100 : 0;

      result.push({
        provider_name,
        total_records: data.total_records,
        total_original_amount: round2(data.total_original_amount),
        total_paid: round2(data.total_paid),
        total_outstanding: round2(data.total_outstanding),
        ngo_outstanding: round2(data.ngo_outstanding),
        normal_outstanding: round2(data.normal_outstanding),
        unique_clients: data.clients.size,
        collection_rate: Math.round(collection_rate * 10) / 10,
      });
    });

    return result.sort((a, b) => b.total_outstanding - a.total_outstanding);
  }, [records]);

  const cartNgoSummaries = useMemo<CartDueNgoAnalyticsSummary[]>(() => {
    return cartNgos.map(ngo => {
      const normId = ngo.client_id.trim().toUpperCase();
      const matchedRecords = records.filter(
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
  }, [cartNgos, records]);

  const dailyTrends = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    records.forEach(r => {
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
  }, [records]);

  const monthlyTrends = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    records.forEach(r => {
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
  }, [records]);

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
  // CART DUE RECORD CRUD ACTIONS
  // ==========================================

  const addCartDueRecord: CartDueContextType['addCartDueRecord'] = async params => {
    const { error: authErr } = await requireAuthSession();
    if (authErr) return { success: false, error: authErr };

    const cleanClientId = (params.client_id || '').trim();
    const cleanClientName = (params.client_name || '').trim();
    const cleanProvider = (params.provider_name || '').trim();
    const origAmount = round2(params.original_amount);

    if (!cleanClientName || !cleanProvider || !params.record_date) {
      return { success: false, error: 'Client Name, Provider Name, and Record Date are required.' };
    }
    if (isNaN(origAmount) || origAmount < 0) {
      return { success: false, error: 'Original amount cannot be negative.' };
    }

    const cls = classifyClientId(cleanClientId);
    const payload = {
      id: crypto.randomUUID(),
      sr_no: params.sr_no?.trim() || null,
      client_id: cleanClientId,
      client_name: cleanClientName,
      client_type: cls.client_type,
      ngo_name: cls.ngo_name,
      provider_name: cleanProvider,
      record_date: params.record_date,
      original_amount: origAmount,
      paid_amount: 0,
      remaining_amount: origAmount,
      status: (origAmount === 0 ? 'Paid' : 'Unpaid') as CartDueRecordStatus,
      notes: params.notes?.trim() || null,
    };

    const { data, error } = await supabase
      .from('cart_due_records')
      .insert([payload])
      .select()
      .single();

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
    if (!target) return { success: false, error: 'Cart Due record not found.' };

    const nextClientId = updates.client_id !== undefined ? updates.client_id.trim() : target.client_id;
    const nextOriginal =
      updates.original_amount !== undefined ? round2(updates.original_amount) : target.original_amount;
    if (nextOriginal < target.paid_amount) {
      return {
        success: false,
        error: `Original amount cannot be less than already paid amount (₹${target.paid_amount}).`,
      };
    }

    const nextRemaining = round2(Math.max(0, nextOriginal - target.paid_amount));
    const nextStatus: CartDueRecordStatus =
      nextRemaining === 0 ? 'Paid' : target.paid_amount > 0 ? 'Partial' : 'Unpaid';
    const cls = classifyClientId(nextClientId);

    const dbPatch = {
      sr_no: updates.sr_no !== undefined ? updates.sr_no : target.sr_no,
      client_id: nextClientId,
      client_name: updates.client_name !== undefined ? updates.client_name.trim() : target.client_name,
      client_type: cls.client_type,
      ngo_name: cls.ngo_name,
      provider_name: updates.provider_name !== undefined ? updates.provider_name.trim() : target.provider_name,
      record_date: updates.record_date !== undefined ? updates.record_date : target.record_date,
      original_amount: nextOriginal,
      remaining_amount: nextRemaining,
      status: nextStatus,
      notes: updates.notes !== undefined ? updates.notes : target.notes,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('cart_due_records')
      .update(dbPatch)
      .eq('id', id)
      .select()
      .single();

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

    setRawRecords(prev => prev.map(r => (r.id === id ? saved : r)));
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

    const newPaymentPayload = {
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
    };

    const { data: payData, error: payErr } = await supabase
      .from('cart_due_payments')
      .insert([newPaymentPayload])
      .select()
      .single();

    if (payErr || !payData) {
      await fetchData();
      return { success: false, error: payErr?.message || 'Failed to record payment transaction.' };
    }

    if (isExcess && excessAmount > 0) {
      const cleanClientId = target.client_id.trim();
      const { data: existingAdv } = await supabase
        .from('cart_due_advance_credits')
        .select('*')
        .eq('client_id', cleanClientId)
        .maybeSingle();

      if (existingAdv) {
        const { data: advUpd, error: advErr } = await supabase
          .from('cart_due_advance_credits')
          .update({
            total_credit: round2(Number(existingAdv.total_credit) + excessAmount),
            available_credit: round2(Number(existingAdv.available_credit) + excessAmount),
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingAdv.id)
          .select()
          .single();

        if (advErr) {
          return { success: false, error: advErr.message };
        }
        if (advUpd) {
          setAdvanceCredits(prev =>
            prev.map(a => (a.id === advUpd.id ? (advUpd as CartDueAdvanceCredit) : a))
          );
        }
      } else {
        const { data: advIns, error: advErr } = await supabase
          .from('cart_due_advance_credits')
          .insert([
            {
              id: crypto.randomUUID(),
              client_id: cleanClientId,
              client_name: target.client_name,
              total_credit: excessAmount,
              used_credit: 0,
              available_credit: excessAmount,
            },
          ])
          .select()
          .single();

        if (advErr) {
          return { success: false, error: advErr.message };
        }
        if (advIns) {
          setAdvanceCredits(prev => [advIns as CartDueAdvanceCredit, ...prev]);
        }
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

    const { data: pmtData, error: pmtErr } = await supabase
      .from('cart_due_payments')
      .insert([
        {
          id: crypto.randomUUID(),
          record_id: 'advance-credit',
          client_id: cleanId,
          client_name: cleanName,
          amount: depositAmount,
          payment_date: new Date().toISOString().split('T')[0],
          payment_method: paymentMethod,
          notes: notes || 'Direct Advance Credit Deposit',
          is_advance_excess: true,
        },
      ])
      .select()
      .single();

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

    const pmtPayload = {
      id: crypto.randomUUID(),
      record_id: targetRec.id,
      client_id: targetRec.client_id,
      client_name: targetRec.client_name,
      amount: allocAmount,
      payment_date: new Date().toISOString().split('T')[0],
      payment_method: 'Advance Credit' as CartDuePaymentMethod,
      notes: `Allocated from Advance Credit Account #${adv.id.substring(0, 8)}`,
      is_advance_excess: false,
    };

    const { data: pmtData, error: pmtErr } = await supabase
      .from('cart_due_payments')
      .insert([pmtPayload])
      .select()
      .single();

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

      // Insert records in chunks of 200
      const insertedRecords: CartDueRecord[] = [];
      for (let i = 0; i < preparedInserts.length; i += 200) {
        const chunk = preparedInserts.slice(i, i + 200);
        const { data: chunkData, error: chunkErr } = await supabase
          .from('cart_due_records')
          .insert(chunk)
          .select();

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

      return { success: true };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Import failed unexpectedly',
      };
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
        advanceCredits,
        advanceAllocations,
        followups: categorizedFollowups,
        followupNotes,
        reminders,
        importBatches,
        importErrors,
        cartNgos,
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
        clientSummaries,
        providerSummaries,
        cartNgoSummaries,
        dailyTrends,
        monthlyTrends,
        topClients,
        followupStatusDistribution,
        availableProviders,
        availableClients,
        allFollowups,
        todayFollowups,
        upcomingFollowups,
        overdueFollowups,
        completedFollowups,
        addCartDueRecord,
        updateCartDueRecord,
        deleteCartDueRecord,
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
