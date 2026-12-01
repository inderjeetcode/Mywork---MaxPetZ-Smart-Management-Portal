import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import {
  ClientFollowUp,
  FollowUpNote,
  FollowUpReminder,
  PaymentTransaction,
  CartDueImportRow,
  PatientStatus,
  ClientCategory,
  Invoice,
} from '../types';
import { supabase } from '../lib/supabase';
import { useDues } from './DuesContext';
import { useAuth } from './AuthContext';

const LOCAL_FOLLOWUPS_KEY = 'maxpetz_local_followups_v2';
const LOCAL_NOTES_KEY = 'maxpetz_local_followup_notes_v2';
const LOCAL_REMINDERS_KEY = 'maxpetz_local_followup_reminders_v2';
const LOCAL_PAYMENTS_KEY = 'maxpetz_local_payment_transactions_v2';

export interface ClientSearchResult {
  clientId: string;
  clientName: string;
  category: ClientCategory;
  patientStatus: PatientStatus;
  clinicName: string;
  providerName: string;
  totalOutstanding: number;
  totalOriginalAmount: number;
  invoiceCount: number;
  invoices: Invoice[];
  mobile: string;
  email: string;
  extension: string;
  existingFollowUpId?: string;
}

interface FollowUpContextType {
  followups: ClientFollowUp[];
  followupNotes: FollowUpNote[];
  followupReminders: FollowUpReminder[];
  paymentTransactions: PaymentTransaction[];
  loading: boolean;

  // KPIs
  totalFollowUpClients: number;
  todayFollowUpsCount: number;
  upcomingFollowUpsCount: number;
  overdueFollowUpsCount: number;
  completedFollowUpsCount: number;
  totalOutstandingUnderFollowUp: number;
  totalCollectionReceived: number;
  activeRemindersCount: number;

  // Actions
  addFollowUp: (
    data: Omit<ClientFollowUp, 'id' | 'created_at' | 'updated_at'>,
    initialNote?: string
  ) => Promise<{ success: boolean; followUp?: ClientFollowUp; error?: string }>;
  updateFollowUp: (id: string, updates: Partial<ClientFollowUp>) => Promise<{ success: boolean; error?: string }>;
  deleteFollowUp: (id: string) => Promise<void>;
  updatePatientStatus: (clientId: string, status: PatientStatus) => Promise<void>;
  addFollowUpNote: (data: Omit<FollowUpNote, 'id' | 'created_at'>) => Promise<{ success: boolean; error?: string }>;
  addReminder: (data: Omit<FollowUpReminder, 'id' | 'created_at' | 'is_completed'>) => Promise<{ success: boolean; error?: string }>;
  toggleReminderComplete: (reminderId: string) => Promise<void>;
  recordPayment: (
    payment: Omit<PaymentTransaction, 'id' | 'created_at'>
  ) => Promise<{ success: boolean; transaction?: PaymentTransaction; error?: string }>;
  importCartDueRows: (
    rows: CartDueImportRow[],
    duplicateAction: 'skip' | 'update'
  ) => Promise<{ imported: number; updated: number; skipped: number }>;

  // Client Search & Profile Helper
  searchClients: (query: string) => ClientSearchResult[];
  getClientProfile: (clientId: string) => ClientSearchResult | null;
  getFollowUpById: (id: string) => ClientFollowUp | undefined;
  getNotesForFollowUp: (followupId: string) => FollowUpNote[];
  getRemindersForFollowUp: (followupId: string) => FollowUpReminder[];
  getPaymentsForClient: (clientId: string) => PaymentTransaction[];
}

const FollowUpContext = createContext<FollowUpContextType | undefined>(undefined);

export const FollowUpProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { invoices, updateInvoiceBalance, ngos } = useDues();
  const { user, profile } = useAuth();

  const [followups, setFollowups] = useState<ClientFollowUp[]>([]);
  const [followupNotes, setFollowupNotes] = useState<FollowUpNote[]>([]);
  const [followupReminders, setFollowupReminders] = useState<FollowUpReminder[]>([]);
  const [paymentTransactions, setPaymentTransactions] = useState<PaymentTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  // Active NGO map for real-time classification
  const activeNgoMap = useMemo(() => {
    const map = new Map<string, boolean>();
    ngos.forEach(n => {
      if (n.status === 'ACTIVE' && n.client_id) {
        map.set(n.client_id.trim().toUpperCase(), true);
      }
    });
    return map;
  }, [ngos]);

  // Load from Supabase with fallback to local storage
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      // 1. Follow-ups
      const { data: dbFollowups, error: fErr } = await supabase
        .from('client_followups')
        .select('*')
        .order('followup_date', { ascending: true });

      if (!fErr && dbFollowups) {
        setFollowups(dbFollowups);
        localStorage.setItem(LOCAL_FOLLOWUPS_KEY, JSON.stringify(dbFollowups));
      } else {
        const saved = localStorage.getItem(LOCAL_FOLLOWUPS_KEY);
        if (saved) {
          try { setFollowups(JSON.parse(saved)); } catch { setFollowups([]); }
        }
      }

      // 2. Notes
      const { data: dbNotes, error: nErr } = await supabase
        .from('followup_notes')
        .select('*')
        .order('created_at', { ascending: false });

      if (!nErr && dbNotes) {
        setFollowupNotes(dbNotes);
        localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(dbNotes));
      } else {
        const saved = localStorage.getItem(LOCAL_NOTES_KEY);
        if (saved) {
          try { setFollowupNotes(JSON.parse(saved)); } catch { setFollowupNotes([]); }
        }
      }

      // 3. Reminders
      const { data: dbReminders, error: rErr } = await supabase
        .from('followup_reminders')
        .select('*')
        .order('reminder_date', { ascending: true });

      if (!rErr && dbReminders) {
        setFollowupReminders(dbReminders);
        localStorage.setItem(LOCAL_REMINDERS_KEY, JSON.stringify(dbReminders));
      } else {
        const saved = localStorage.getItem(LOCAL_REMINDERS_KEY);
        if (saved) {
          try { setFollowupReminders(JSON.parse(saved)); } catch { setFollowupReminders([]); }
        }
      }

      // 4. Payments
      const { data: dbPayments, error: pErr } = await supabase
        .from('payment_transactions')
        .select('*')
        .order('payment_date', { ascending: false });

      if (!pErr && dbPayments) {
        setPaymentTransactions(dbPayments);
        localStorage.setItem(LOCAL_PAYMENTS_KEY, JSON.stringify(dbPayments));
      } else {
        const saved = localStorage.getItem(LOCAL_PAYMENTS_KEY);
        if (saved) {
          try { setPaymentTransactions(JSON.parse(saved)); } catch { setPaymentTransactions([]); }
        }
      }
    } catch (err) {
      console.warn('Error loading follow-up data from Supabase, used local storage fallback:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep follow-up client_category and outstanding_amount synchronized with live invoice updates
  useEffect(() => {
    if (invoices.length === 0 || followups.length === 0) return;

    let hasChanges = false;
    const updated = followups.map(fu => {
      const normId = fu.client_id.trim().toUpperCase();
      const isNgo = activeNgoMap.has(normId);
      const expectedCategory: ClientCategory = isNgo ? 'NGO' : 'NON_NGO';

      // Sum of remaining balance for this client
      const matchingInvoices = invoices.filter(
        i => i.client_id && i.client_id.trim().toUpperCase() === normId
      );

      const liveOutstanding = matchingInvoices.reduce(
        (sum, inv) => sum + (Number(inv.balance) || 0),
        0
      );

      if (fu.client_category !== expectedCategory || Math.abs(fu.outstanding_amount - liveOutstanding) > 0.01) {
        hasChanges = true;
        return {
          ...fu,
          client_category: expectedCategory,
          outstanding_amount: liveOutstanding,
        };
      }
      return fu;
    });

    if (hasChanges) {
      setFollowups(updated);
      localStorage.setItem(LOCAL_FOLLOWUPS_KEY, JSON.stringify(updated));
    }
  }, [invoices, activeNgoMap]);

  // Client Search helper
  const searchClients = useCallback(
    (query: string): ClientSearchResult[] => {
      const q = query.trim().toLowerCase();
      const clientMap = new Map<string, {
        clientId: string;
        clientName: string;
        clinics: Set<string>;
        providers: Set<string>;
        invoices: Invoice[];
        totalOutstanding: number;
        totalAmount: number;
      }>();

      // Aggregate from invoices
      invoices.forEach(inv => {
        const rawId = inv.client_id ? String(inv.client_id).trim() : '';
        const key = rawId ? rawId.toUpperCase() : `NAME_${inv.client_name.trim().toUpperCase()}`;

        if (!clientMap.has(key)) {
          clientMap.set(key, {
            clientId: rawId || 'UNKNOWN',
            clientName: inv.client_name,
            clinics: new Set<string>(),
            providers: new Set<string>(),
            invoices: [],
            totalOutstanding: 0,
            totalAmount: 0,
          });
        }

        const c = clientMap.get(key)!;
        c.invoices.push(inv);
        if (inv.clinic_name) c.clinics.add(inv.clinic_name);
        if (inv.user_name) c.providers.add(inv.user_name);
        c.totalOutstanding += Number(inv.balance) || 0;
        c.totalAmount += Number(inv.amount) || 0;
      });

      // Existing follow-up metadata index
      const followUpByClientId = new Map<string, ClientFollowUp>();
      followups.forEach(f => {
        followUpByClientId.set(f.client_id.trim().toUpperCase(), f);
      });

      const results: ClientSearchResult[] = [];

      clientMap.forEach((data, key) => {
        const existingFu = followUpByClientId.get(key);
        const normId = data.clientId.trim().toUpperCase();
        const isNgo = activeNgoMap.has(normId) || data.invoices.some(i => i.client_type === 'NGO');
        const category: ClientCategory = isNgo ? 'NGO' : 'NON_NGO';
        const patientStatus: PatientStatus = existingFu?.patient_status || 'Not Admitted';

        // Filter matching
        const matchesQuery =
          !q ||
          data.clientName.toLowerCase().includes(q) ||
          data.clientId.toLowerCase().includes(q) ||
          Array.from(data.clinics).some(c => c.toLowerCase().includes(q)) ||
          data.invoices.some(i => i.invoice_no.toLowerCase().includes(q)) ||
          (existingFu?.mobile && existingFu.mobile.includes(q));

        if (matchesQuery) {
          results.push({
            clientId: data.clientId,
            clientName: data.clientName,
            category,
            patientStatus,
            clinicName: Array.from(data.clinics)[0] || 'Unassigned Clinic',
            providerName: Array.from(data.providers)[0] || 'Unassigned Staff',
            totalOutstanding: data.totalOutstanding,
            totalOriginalAmount: data.totalAmount,
            invoiceCount: data.invoices.length,
            invoices: data.invoices,
            mobile: existingFu?.mobile || '',
            email: existingFu?.email || '',
            extension: existingFu?.extension || '',
            existingFollowUpId: existingFu?.id,
          });
        }
      });

      // Sort by total outstanding descending
      return results.sort((a, b) => b.totalOutstanding - a.totalOutstanding);
    },
    [invoices, followups, activeNgoMap]
  );

  const getClientProfile = useCallback(
    (clientId: string): ClientSearchResult | null => {
      const results = searchClients(clientId);
      const exact = results.find(
        r => r.clientId.trim().toUpperCase() === clientId.trim().toUpperCase()
      );
      return exact || results[0] || null;
    },
    [searchClients]
  );

  const getFollowUpById = useCallback(
    (id: string) => followups.find(f => f.id === id),
    [followups]
  );

  const getNotesForFollowUp = useCallback(
    (followupId: string) => followupNotes.filter(n => n.followup_id === followupId),
    [followupNotes]
  );

  const getRemindersForFollowUp = useCallback(
    (followupId: string) => followupReminders.filter(r => r.followup_id === followupId),
    [followupReminders]
  );

  const getPaymentsForClient = useCallback(
    (clientId: string) =>
      paymentTransactions.filter(
        p => p.client_id.trim().toUpperCase() === clientId.trim().toUpperCase()
      ),
    [paymentTransactions]
  );

  // KPIs
  const {
    totalFollowUpClients,
    todayFollowUpsCount,
    upcomingFollowUpsCount,
    overdueFollowUpsCount,
    completedFollowUpsCount,
    totalOutstandingUnderFollowUp,
    totalCollectionReceived,
    activeRemindersCount,
  } = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const clientSet = new Set<string>();
    let todayCount = 0;
    let upcomingCount = 0;
    let overdueCount = 0;
    let completedCount = 0;
    let totalOutstanding = 0;

    followups.forEach(fu => {
      if (fu.client_id) clientSet.add(fu.client_id.trim().toUpperCase());

      if (fu.status === 'completed') {
        completedCount++;
      } else {
        totalOutstanding += Number(fu.outstanding_amount) || 0;

        if (fu.followup_date < todayStr) {
          overdueCount++;
        } else if (fu.followup_date === todayStr) {
          todayCount++;
        } else {
          upcomingCount++;
        }
      }
    });

    const totalCollection = paymentTransactions.reduce(
      (sum, p) => sum + (Number(p.received_amount) || 0),
      0
    );

    const activeReminders = followupReminders.filter(
      r => !r.is_completed && r.reminder_date <= todayStr
    ).length;

    return {
      totalFollowUpClients: clientSet.size,
      todayFollowUpsCount: todayCount,
      upcomingFollowUpsCount: upcomingCount,
      overdueFollowUpsCount: overdueCount,
      completedFollowUpsCount: completedCount,
      totalOutstandingUnderFollowUp: totalOutstanding,
      totalCollectionReceived: totalCollection,
      activeRemindersCount: activeReminders,
    };
  }, [followups, paymentTransactions, followupReminders]);

  // Actions: Add Follow-Up
  const addFollowUp = async (
    data: Omit<ClientFollowUp, 'id' | 'created_at' | 'updated_at'>,
    initialNote?: string
  ) => {
    try {
      const cleanClientId = data.client_id ? data.client_id.trim() : '';
      if (!cleanClientId) {
        return { success: false, error: 'Client ID is mandatory.' };
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      const newRecord: ClientFollowUp = {
        ...data,
        id,
        client_id: cleanClientId,
        created_at: now,
        updated_at: now,
        created_by: user?.email || 'admin',
      };

      try {
        await supabase.from('client_followups').insert([newRecord]);
      } catch (err) {
        console.warn('Supabase client_followups insert fallback:', err);
      }

      setFollowups(prev => {
        const next = [newRecord, ...prev];
        localStorage.setItem(LOCAL_FOLLOWUPS_KEY, JSON.stringify(next));
        return next;
      });

      // If initial note provided, record it
      if (initialNote && initialNote.trim()) {
        await addFollowUpNote({
          followup_id: id,
          client_id: cleanClientId,
          contact_method: 'Phone Call',
          contact_result: 'Connected',
          note_text: initialNote.trim(),
          created_by: user?.email,
          created_by_name: profile?.full_name || user?.email?.split('@')[0],
        });
      }

      // If reminder scheduled
      if (data.has_reminder && data.reminder_date) {
        await addReminder({
          followup_id: id,
          client_id: cleanClientId,
          client_name: data.client_name,
          reminder_date: data.reminder_date,
          reminder_time: data.reminder_time || '10:00',
          title: `Follow-up reminder: ${data.client_name} (${data.reason})`,
        });
      }

      return { success: true, followUp: newRecord };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to create follow-up',
      };
    }
  };

  const updateFollowUp = async (id: string, updates: Partial<ClientFollowUp>) => {
    try {
      const target = followups.find(f => f.id === id);
      if (!target) return { success: false, error: 'Follow-up not found' };

      const updatedRecord: ClientFollowUp = {
        ...target,
        ...updates,
        updated_at: new Date().toISOString(),
      };

      try {
        await supabase.from('client_followups').update(updates).eq('id', id);
      } catch (err) {
        console.warn('Supabase client_followups update fallback:', err);
      }

      setFollowups(prev => {
        const next = prev.map(f => (f.id === id ? updatedRecord : f));
        localStorage.setItem(LOCAL_FOLLOWUPS_KEY, JSON.stringify(next));
        return next;
      });

      return { success: true };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to update follow-up',
      };
    }
  };

  const deleteFollowUp = async (id: string) => {
    try {
      await supabase.from('client_followups').delete().eq('id', id);
      await supabase.from('followup_notes').delete().eq('followup_id', id);
      await supabase.from('followup_reminders').delete().eq('followup_id', id);
    } catch {
      // fallback
    }

    setFollowups(prev => {
      const next = prev.filter(f => f.id !== id);
      localStorage.setItem(LOCAL_FOLLOWUPS_KEY, JSON.stringify(next));
      return next;
    });
  };

  // Dual Classification: Update Patient Status across all client records
  const updatePatientStatus = async (clientId: string, status: PatientStatus) => {
    const cleanId = clientId.trim().toUpperCase();

    try {
      await supabase
        .from('client_followups')
        .update({ patient_status: status, updated_at: new Date().toISOString() })
        .eq('client_id', clientId.trim());
    } catch (err) {
      console.warn('Supabase patient_status update fallback:', err);
    }

    setFollowups(prev => {
      const next = prev.map(f => {
        if (f.client_id.trim().toUpperCase() === cleanId) {
          return { ...f, patient_status: status, updated_at: new Date().toISOString() };
        }
        return f;
      });
      localStorage.setItem(LOCAL_FOLLOWUPS_KEY, JSON.stringify(next));
      return next;
    });
  };

  // Add Follow-up Note (never overwrites history)
  const addFollowUpNote = async (data: Omit<FollowUpNote, 'id' | 'created_at'>) => {
    try {
      const noteId = crypto.randomUUID();
      const now = new Date().toISOString();

      const newNote: FollowUpNote = {
        ...data,
        id: noteId,
        created_at: now,
        created_by: data.created_by || user?.email || 'admin',
        created_by_name: data.created_by_name || profile?.full_name || user?.email?.split('@')[0] || 'Staff',
      };

      try {
        await supabase.from('followup_notes').insert([newNote]);
      } catch (err) {
        console.warn('Supabase followup_notes insert fallback:', err);
      }

      setFollowupNotes(prev => {
        const next = [newNote, ...prev];
        localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(next));
        return next;
      });

      // Determine follow-up status update based on contact result
      let newStatus: ClientFollowUp['status'] | undefined;
      if (data.contact_result === 'Payment Promised') {
        newStatus = 'payment_promised';
      } else if (data.contact_result === 'Payment Received') {
        newStatus = 'completed';
      } else if (data.contact_result === 'Connected') {
        newStatus = 'connected';
      }

      const updates: Partial<ClientFollowUp> = {};
      if (newStatus) updates.status = newStatus;
      if (data.next_followup_date) updates.followup_date = data.next_followup_date;
      if (data.next_followup_time) updates.followup_time = data.next_followup_time;

      if (Object.keys(updates).length > 0) {
        await updateFollowUp(data.followup_id, updates);
      }

      // If next follow-up date specified, schedule automatic reminder
      if (data.next_followup_date) {
        const parentFu = followups.find(f => f.id === data.followup_id);
        if (parentFu) {
          await addReminder({
            followup_id: parentFu.id,
            client_id: parentFu.client_id,
            client_name: parentFu.client_name,
            reminder_date: data.next_followup_date,
            reminder_time: data.next_followup_time || '10:00',
            title: `Follow-up: ${parentFu.client_name} (${data.contact_result})`,
          });
        }
      }

      return { success: true };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to add note',
      };
    }
  };

  // Reminders
  const addReminder = async (
    data: Omit<FollowUpReminder, 'id' | 'created_at' | 'is_completed'>
  ) => {
    try {
      const reminderId = crypto.randomUUID();
      const newReminder: FollowUpReminder = {
        ...data,
        id: reminderId,
        is_completed: false,
        created_at: new Date().toISOString(),
      };

      try {
        await supabase.from('followup_reminders').insert([newReminder]);
      } catch (err) {
        console.warn('Supabase followup_reminders insert fallback:', err);
      }

      setFollowupReminders(prev => {
        const next = [...prev, newReminder];
        localStorage.setItem(LOCAL_REMINDERS_KEY, JSON.stringify(next));
        return next;
      });

      return { success: true };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to schedule reminder',
      };
    }
  };

  const toggleReminderComplete = async (reminderId: string) => {
    const target = followupReminders.find(r => r.id === reminderId);
    if (!target) return;

    const newCompleted = !target.is_completed;
    const now = newCompleted ? new Date().toISOString() : null;

    try {
      await supabase
        .from('followup_reminders')
        .update({ is_completed: newCompleted, completed_at: now })
        .eq('id', reminderId);
    } catch {
      // fallback
    }

    setFollowupReminders(prev => {
      const next = prev.map(r =>
        r.id === reminderId ? { ...r, is_completed: newCompleted, completed_at: now } : r
      );
      localStorage.setItem(LOCAL_REMINDERS_KEY, JSON.stringify(next));
      return next;
    });
  };

  // Payment Collection Module: Transaction-safe payment recording
  const recordPayment = async (
    paymentData: Omit<PaymentTransaction, 'id' | 'created_at'>
  ) => {
    try {
      const recAmt = Number(paymentData.received_amount) || 0;
      if (recAmt <= 0) {
        return { success: false, error: 'Payment amount must be greater than zero.' };
      }

      // Check remaining balance from invoice or client
      const targetInvoice = invoices.find(
        i => (paymentData.invoice_id && i.id === paymentData.invoice_id) || i.invoice_no === paymentData.invoice_no
      );

      if (targetInvoice) {
        const curBal = Number(targetInvoice.balance) || 0;
        if (recAmt > curBal + 0.01) {
          return {
            success: false,
            error: `Received amount (₹${recAmt}) cannot exceed invoice balance (₹${curBal}).`,
          };
        }
      }

      const txId = crypto.randomUUID();
      const now = new Date().toISOString();

      const newTx: PaymentTransaction = {
        ...paymentData,
        id: txId,
        received_amount: recAmt,
        created_at: now,
        created_by: user?.email || 'admin',
        created_by_name: profile?.full_name || user?.email?.split('@')[0] || 'Staff',
      };

      // 1. Insert into Supabase payment_transactions
      try {
        await supabase.from('payment_transactions').insert([newTx]);
      } catch (err) {
        console.warn('Supabase payment_transactions insert fallback:', err);
      }

      // 2. Update local state
      setPaymentTransactions(prev => {
        const next = [newTx, ...prev];
        localStorage.setItem(LOCAL_PAYMENTS_KEY, JSON.stringify(next));
        return next;
      });

      // 3. Update invoice balance in DuesContext & Supabase
      if (targetInvoice) {
        await updateInvoiceBalance(targetInvoice.id, recAmt);
      }

      // 4. Update corresponding client follow-up outstanding balance & status
      const cleanClientId = paymentData.client_id.trim().toUpperCase();
      const matchingFu = followups.find(
        f => f.client_id.trim().toUpperCase() === cleanClientId
      );

      if (matchingFu) {
        const newOutstanding = Math.max(0, (Number(matchingFu.outstanding_amount) || 0) - recAmt);
        const updates: Partial<ClientFollowUp> = {
          outstanding_amount: newOutstanding,
        };
        if (newOutstanding <= 0.01) {
          updates.status = 'completed';
        }

        await updateFollowUp(matchingFu.id, updates);

        // Append audit note to communication history
        await addFollowUpNote({
          followup_id: matchingFu.id,
          client_id: matchingFu.client_id,
          contact_method: 'In Person',
          contact_result: 'Payment Received',
          note_text: `Payment of ₹${recAmt.toLocaleString('en-IN')} received via ${paymentData.payment_mode}${
            paymentData.transaction_reference ? ` (Ref: ${paymentData.transaction_reference})` : ''
          }. Invoice #${paymentData.invoice_no}. Remaining due: ₹${newOutstanding.toLocaleString('en-IN')}.`,
        });
      }

      return { success: true, transaction: newTx };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Payment recording failed',
      };
    }
  };

  // Cart Due Auto Format Ingestion
  const importCartDueRows = async (
    rows: CartDueImportRow[],
    duplicateAction: 'skip' | 'update'
  ) => {
    let imported = 0;
    let updated = 0;
    let skipped = 0;

    const existingMap = new Map<string, ClientFollowUp>();
    followups.forEach(f => {
      existingMap.set(f.client_id.trim().toUpperCase(), f);
    });

    const newInserts: ClientFollowUp[] = [];

    for (const row of rows) {
      const rawId = row.client_id ? String(row.client_id).trim() : '';
      if (!rawId) {
        skipped++;
        continue;
      }

      const normKey = rawId.toUpperCase();
      const existing = existingMap.get(normKey);

      if (existing) {
        if (duplicateAction === 'skip') {
          skipped++;
        } else {
          // Update existing follow-up
          await updateFollowUp(existing.id, {
            provider_name: row.provider_name || existing.provider_name,
            extension: row.extension || existing.extension,
            followup_date: row.source_date || existing.followup_date,
          });
          updated++;
        }
      } else {
        // Create new follow-up
        const isNgo = activeNgoMap.has(normKey) || row.client_category === 'NGO';
        const newFu: ClientFollowUp = {
          id: crypto.randomUUID(),
          client_id: rawId,
          client_name: row.client_name,
          client_category: isNgo ? 'NGO' : 'NON_NGO',
          patient_status: 'Not Admitted',
          clinic_name: row.matched_clinic || 'MaxPetZ Clinic',
          provider_name: row.provider_name || 'Dr. Assigned',
          related_invoice_no: null,
          outstanding_amount: row.matched_outstanding || 0,
          followup_date: row.source_date || new Date().toISOString().split('T')[0],
          followup_time: '10:30',
          priority: 'Medium',
          reason: 'Outstanding Due',
          status: 'pending',
          extension: row.extension || null,
          created_by: user?.email || 'admin',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        newInserts.push(newFu);
        existingMap.set(normKey, newFu);
        imported++;
      }
    }

    if (newInserts.length > 0) {
      try {
        await supabase.from('client_followups').insert(newInserts);
      } catch (err) {
        console.warn('Supabase cart due bulk insert fallback:', err);
      }

      setFollowups(prev => {
        const next = [...newInserts, ...prev];
        localStorage.setItem(LOCAL_FOLLOWUPS_KEY, JSON.stringify(next));
        return next;
      });
    }

    return { imported, updated, skipped };
  };

  return (
    <FollowUpContext.Provider
      value={{
        followups,
        followupNotes,
        followupReminders,
        paymentTransactions,
        loading,
        totalFollowUpClients,
        todayFollowUpsCount,
        upcomingFollowUpsCount,
        overdueFollowUpsCount,
        completedFollowUpsCount,
        totalOutstandingUnderFollowUp,
        totalCollectionReceived,
        activeRemindersCount,
        addFollowUp,
        updateFollowUp,
        deleteFollowUp,
        updatePatientStatus,
        addFollowUpNote,
        addReminder,
        toggleReminderComplete,
        recordPayment,
        importCartDueRows,
        searchClients,
        getClientProfile,
        getFollowUpById,
        getNotesForFollowUp,
        getRemindersForFollowUp,
        getPaymentsForClient,
      }}
    >
      {children}
    </FollowUpContext.Provider>
  );
};

export function useFollowUp(): FollowUpContextType {
  const context = useContext(FollowUpContext);
  if (!context) {
    throw new Error('useFollowUp must be used within a FollowUpProvider');
  }
  return context;
}
