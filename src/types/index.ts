export type Priority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'completed' | 'overdue';
export type RiskLevel = 'high' | 'medium' | 'low';
export type ClientType = 'NGO' | 'NON_NGO' | 'UNCLASSIFIED';
export type NgoStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export interface Invoice {
  id: string;
  date: string; // YYYY-MM-DD
  invoice_no: string;
  client_id?: string | null; // Stored as TEXT to preserve leading zeroes
  client_name: string;
  client_type: ClientType;
  ngo_name?: string | null;
  invoice_type: string;
  amount: number; // Invoice Amount
  balance: number; // Balance (As of now)
  return_amount?: number; // Return
  sold_amount?: number; // Sold
  status: string;
  mode_of_payment: string;
  user_name: string;
  clinic_name: string;
  inv_year?: number | null;
  inv_month?: string | null;
  email?: string | null;
  mobile?: string | null;
  home?: string | null;
  staff_id?: string | null;
  clinic_id?: string | null;
  import_batch_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface NGO {
  id: string;
  client_id: string; // UNIQUE text identifier
  ngo_name: string;
  contact_person?: string;
  email?: string;
  phone?: string;
  notes?: string;
  status: NgoStatus;
  created_at?: string;
  updated_at?: string;
}

export interface NGOAnalyticsSummary {
  id: string;
  ngo_name: string;
  client_id: string;
  total_outstanding: number;
  total_amount: number;
  invoice_count: number;
  outstanding_invoice_count: number;
  avg_outstanding: number;
  clinics: string[];
  status: NgoStatus;
}

export interface ImportBatch {
  id: string;
  file_name: string;
  file_size: number;
  total_rows: number;
  imported_rows: number;
  skipped_rows: number;
  updated_rows: number;
  ngo_count?: number;
  non_ngo_count?: number;
  unclassified_count?: number;
  uploaded_by?: string | null;
  storage_path?: string | null;
  created_at: string;
}

export interface ImportError {
  id: string;
  batch_id: string;
  row_index: number;
  invoice_no?: string;
  raw_data: Record<string, unknown>;
  error_message: string;
  created_at: string;
}

export interface ClinicAnalyticsSummary {
  clinic_name: string;
  total_outstanding: number;
  total_amount: number;
  invoice_count: number;
  outstanding_invoice_count: number;
  avg_outstanding: number;
  percentage_contribution: number;
  unique_clients: number;
  highest_invoice: number;
  risk_level: RiskLevel;
}

export interface StaffPerformanceSummary {
  staff_name: string;
  total_outstanding: number;
  total_amount: number;
  invoice_count: number;
  outstanding_invoice_count: number;
  avg_outstanding: number;
  clinics: string[];
  percentage_contribution: number;
}

export interface Subtask {
  id: string;
  task_id: string;
  title: string;
  is_completed: boolean;
  position: number;
  created_at?: string;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description?: string;
  task_date: string; // YYYY-MM-DD
  due_time?: string; // HH:mm
  priority: Priority;
  category: string;
  status: TaskStatus;
  completed_at?: string | null;
  notes?: string;
  has_reminder?: boolean;
  subtasks?: Subtask[];
  created_at?: string;
  updated_at?: string;
}

export interface TaskHistory {
  id: string;
  task_id: string;
  user_id: string;
  action: 'created' | 'completed' | 'reopened' | 'updated' | 'carried_forward';
  notes?: string;
  created_at: string;
}

export interface DailyNote {
  id: string;
  user_id: string;
  note_date: string; // YYYY-MM-DD
  content: string;
  created_at?: string;
  updated_at?: string;
}

export interface FilterState {
  search: string;
  clientIdSearch?: string;
  clientType: 'all' | 'ngo' | 'non_ngo' | 'unclassified';
  datePreset: 'all' | 'today' | 'yesterday' | 'last_7_days' | 'last_30_days' | 'this_month' | 'last_month' | 'financial_year' | 'custom';
  startDate?: string;
  endDate?: string;
  clinics: string[];
  staff: string[];
  statuses: string[];
  invoiceTypes: string[];
  paymentModes: string[];
  minBalance?: number;
  maxBalance?: number;
}

export interface DuplicateInvoiceResolution {
  invoice: Omit<Invoice, 'id'>;
  existingId: string;
  currentBalance: number;
  newBalance: number;
  action: 'skip' | 'update';
}

// ==========================================
// CART DUE TYPES & DATA MODELS
// ==========================================

export type CartDueRecordStatus = 'Unpaid' | 'Partial' | 'Paid';
export type CartDueFollowupStatus = 'Pending' | 'Completed' | 'Overdue';
export type CartDueClientCategory = 'NGO' | 'NORMAL' | 'UNCLASSIFIED';
export type CartDueContactMethod = 'Phone Call' | 'WhatsApp' | 'Email' | 'In-Person' | 'SMS';
export type CartDueContactResult =
  | 'Promise to Pay'
  | 'Disputed Amount'
  | 'Call Not Answered'
  | 'Follow Up Later'
  | 'Paid Confirmed'
  | 'Wrong Contact'
  | 'Other';

export type CartDuePaymentMethod =
  | 'Cash'
  | 'UPI'
  | 'Credit Card'
  | 'Debit Card'
  | 'NetBanking'
  | 'Advance Credit'
  | 'Cheque'
  | 'Other';

export interface CartDueNGO {
  id: string;
  client_id: string; // TEXT preserving leading zeros, exact normalized match
  ngo_name: string;
  contact_person?: string;
  email?: string;
  phone?: string;
  notes?: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at?: string;
}

export interface CartDueNgoAnalyticsSummary {
  id: string;
  ngo_name: string;
  client_id: string;
  total_outstanding: number;
  total_original_amount: number;
  total_paid: number;
  record_count: number;
  open_record_count: number;
  providers: string[];
  status: 'ACTIVE' | 'INACTIVE';
}

export type CartDueClinicMappingScope = 'CLIENT_ID' | 'PROVIDER' | 'RECORD';
export type CartDueClinicSource = 'RECORD' | 'CLIENT_MAP' | 'PROVIDER_MAP' | 'UNASSIGNED';

export interface CartDueClinicMapping {
  id: string;
  mapping_scope: CartDueClinicMappingScope;
  client_id?: string | null;
  provider_name?: string | null;
  record_id?: string | null;
  clinic_name: string;
  notes?: string | null;
  is_active: boolean;
  verified_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface CartDueRecord {
  id: string;
  sr_no?: number | string | null;
  client_id: string; // TEXT preserving leading zeros
  client_name: string;
  client_type?: CartDueClientCategory;
  ngo_name?: string | null;
  provider_name: string;
  clinic_name?: string | null; // Verified clinic if present in Excel or edited
  resolved_clinic_name?: string; // Resolved via record -> client map -> provider map -> 'Unassigned Clinic'
  clinic_source?: CartDueClinicSource;
  record_date: string; // YYYY-MM-DD
  original_amount: number; // Mapped from Extension
  paid_amount: number;
  remaining_amount: number;
  status: CartDueRecordStatus;
  import_batch_id?: string | null;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CartDuePayment {
  id: string;
  record_id: string;
  client_id: string;
  client_name: string;
  client_type?: CartDueClientCategory;
  amount: number;
  payment_date: string; // YYYY-MM-DD
  payment_method: CartDuePaymentMethod;
  reference_no?: string;
  notes?: string;
  is_advance_excess?: boolean;
  idempotency_key?: string;
  recorded_by?: string | null; // Staff/operator user ID who logged payment, separate from medical provider_name
  created_at: string;
}

export interface CartDueAdvanceCredit {
  id: string;
  client_id: string;
  client_name: string;
  client_type?: CartDueClientCategory;
  total_credit: number;
  used_credit: number;
  available_credit: number;
  created_at: string;
  updated_at: string;
}

export interface CartDueAdvanceAllocation {
  id: string;
  advance_credit_id: string;
  client_id: string;
  record_id: string;
  allocated_amount: number;
  allocated_date: string;
  notes?: string;
  idempotency_key?: string;
  created_at?: string;
}

export interface CartDueFollowup {
  id: string;
  record_id?: string | null;
  client_id: string;
  client_name: string;
  client_type?: CartDueClientCategory;
  provider_name?: string;
  contact_person?: string;
  phone?: string;
  contact_method: CartDueContactMethod;
  contact_result: CartDueContactResult;
  notes: string;
  followup_date: string; // YYYY-MM-DD
  next_followup_date?: string | null; // YYYY-MM-DD
  has_reminder: boolean;
  status: CartDueFollowupStatus;
  created_at: string;
  updated_at?: string;
}

export interface CartDueFollowupNote {
  id: string;
  followup_id: string;
  author_id?: string | null;
  note_text: string;
  created_at: string;
}

export interface CartDueReminder {
  id: string;
  followup_id: string;
  user_id: string;
  reminder_time: string;
  is_dismissed: boolean;
  created_at: string;
}

export interface CartDueImportBatch {
  id: string;
  file_name: string;
  file_size: number;
  total_rows: number;
  imported_rows: number;
  skipped_rows: number;
  updated_rows: number;
  total_outstanding_imported: number;
  ngo_count?: number;
  normal_count?: number;
  unclassified_count?: number;
  uploaded_by?: string | null;
  created_at: string;
}

export interface CartDueImportError {
  id: string;
  batch_id: string;
  row_index: number;
  client_name?: string;
  client_id?: string;
  raw_data: Record<string, unknown>;
  error_message: string;
  created_at: string;
}

export interface CartDueFilterState {
  search: string;
  clientIdSearch?: string;
  providerSearch?: string;
  clientType: 'all' | 'ngo' | 'normal' | 'unclassified';
  datePreset: 'all' | 'today' | 'yesterday' | 'last_7_days' | 'last_30_days' | 'this_month' | 'last_month' | 'custom';
  startDate?: string;
  endDate?: string;
  providers: string[];
  clinics: string[];
  statuses: CartDueRecordStatus[];
  minAmount?: number;
  maxAmount?: number;
}

export interface CartDueDuplicateResolution {
  record: Omit<CartDueRecord, 'id'>;
  existingId: string;
  currentRemaining: number;
  newAmount: number;
  action: 'skip' | 'update';
}

export interface CartDueClientSummary {
  client_key: string; // normalized client_id OR 'UNCLASSIFIED_REC:<record_id>' when client_id missing
  client_id: string;
  client_name: string;
  client_type: CartDueClientCategory;
  ngo_name?: string | null;
  clinic_name: string;
  clinics?: string[];
  clinic_source: CartDueClinicSource;
  total_original_due: number;
  total_paid: number;
  total_collections_received: number;
  remaining_due: number;
  available_advance_credit: number;
  record_count: number;
  open_records_count: number;
  providers: string[];
  last_record_date: string;
  last_followup_date?: string;
  next_followup_date?: string;
  followup_status?: 'Overdue' | 'Today' | 'Upcoming' | 'None';
  client_status: 'Cleared' | 'Overdue Follow-up' | 'Partial Payment' | 'Active Due';
}

export interface CartDueProviderSummary {
  provider_name: string;
  total_records: number;
  total_original_amount: number;
  total_paid: number;
  total_outstanding: number;
  total_collections_received: number;
  avg_outstanding_per_client: number;
  ngo_outstanding: number;
  normal_outstanding: number;
  unclassified_outstanding: number;
  unique_clients: number;
  collection_rate: number; // percentage
  followups_completed: number;
  followups_pending: number;
  followups_overdue: number;
  associated_clinics: string[];
}

export interface CartDueClinicAnalyticsSummary {
  clinic_name: string;
  is_unassigned: boolean;
  total_records: number;
  open_records_count: number;
  total_original_amount: number;
  total_paid: number;
  total_outstanding: number;
  total_collections_received: number;
  total_clients: number;
  avg_outstanding: number;
  percentage_contribution: number;
  ngo_outstanding: number;
  normal_outstanding: number;
  unclassified_outstanding: number;
  unique_providers: number;
}

// ==========================================
// GLOBAL CLIENT ADVANCE LEDGER TYPES
// ==========================================

export type GlobalAdvanceTargetModule = 'INVOICE_DUES' | 'CART_DUE';

export type GlobalAdvanceSourceModule =
  | 'INVOICE_DUES'
  | 'CART_DUE'
  | 'MANUAL'
  | 'LEGACY_MIGRATION'
  | 'PAYMENT_EXCESS';

export type GlobalAdvanceReviewStatus = 'CLEAR' | 'NEEDS_REVIEW' | 'APPROVED' | 'REJECTED';

export type GlobalAdvanceAuditEventType =
  | 'ADVANCE_RECEIVED'
  | 'ALLOCATED'
  | 'FLAGGED_FOR_REVIEW'
  | 'REVIEW_RESOLVED'
  | 'DUPLICATE_BLOCKED'
  | 'LEGACY_MIGRATED'
  | 'ALLOCATION_REVERSED';

export interface ClientAdvanceTransaction {
  id: string;
  client_id: string;
  client_name: string;
  amount_received: number;
  allocated_amount: number;
  available_amount: number;
  advance_date: string; // YYYY-MM-DD
  payment_mode: string;
  reference_no?: string | null;
  notes?: string | null;
  source_module: GlobalAdvanceSourceModule;
  source_import_batch_id?: string | null;
  source_record_id?: string | null;
  idempotency_key?: string | null;
  dedupe_fingerprint?: string | null;
  review_status: GlobalAdvanceReviewStatus;
  review_reason?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type AdvanceAllocationStatus = 'ACTIVE' | 'REVERSED';

export type AdvanceTransactionLifecycleStatus =
  | 'Fully Allocated'
  | 'Partially Allocated'
  | 'Credit Available'
  | 'Pending Allocation'
  | 'Reversed';

export interface ClientAdvanceAllocation {
  id: string;
  advance_transaction_id: string;
  client_id: string;
  target_module: GlobalAdvanceTargetModule;
  target_record_id: string;
  target_record_ref?: string | null;
  target_record_date?: string | null;
  original_outstanding?: number | null;
  allocated_amount: number;
  remaining_outstanding?: number | null;
  allocation_date: string; // YYYY-MM-DD
  status?: AdvanceAllocationStatus;
  reversed_at?: string | null;
  reversed_by?: string | null;
  reversal_reason?: string | null;
  notes?: string | null;
  idempotency_key?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface ManualTargetAllocationInput {
  module: GlobalAdvanceTargetModule;
  recordId: string;
  amount: number;
}

export interface ClientFinancialOverview {
  clientId: string;
  normalizedClientId: string;
  totalInvoiceBilled: number;
  totalCartDueBilled: number;
  totalCombinedBilled: number;
  totalAdvanceReceived: number;
  totalAdvanceAllocatedToInvoiceDues: number;
  totalAdvanceAllocatedToCartDue: number;
  availableAdvanceCredit: number;
  invoiceDuesOutstanding: number;
  cartDueOutstanding: number;
  combinedOutstanding: number;
  totalActualCollections: number;
  directNonAdvanceCollections: number;
  flaggedNeedsReviewAmount: number;
}

export interface ClientAdvanceHistoryRow {
  transaction: ClientAdvanceTransaction;
  invoiceDeducted: number;
  cartDeducted: number;
  totalDeducted: number;
  remainingAdvance: number;
  status: AdvanceTransactionLifecycleStatus;
  allocations: ClientAdvanceAllocation[];
}

export interface ClientAdvanceAuditLog {
  id: string;
  advance_transaction_id?: string | null;
  client_id?: string | null;
  event_type: GlobalAdvanceAuditEventType;
  details: Record<string, unknown>;
  actor_id?: string | null;
  created_at: string;
}

export interface GlobalAdvanceCandidateRecord {
  module: GlobalAdvanceTargetModule;
  id: string;
  recordDate: string; // YYYY-MM-DD
  refNo: string;
  clientId: string;
  clientName: string;
  clinicOrProvider: string;
  currentOutstanding: number;
}

export interface GlobalAdvanceProposedLine {
  module: GlobalAdvanceTargetModule;
  recordId: string;
  refNo: string;
  recordDate: string;
  clinicOrProvider: string;
  beforeOutstanding: number;
  proposedAllocation: number;
  afterOutstanding: number;
}

export interface GlobalAdvanceAllocationPreview {
  clientId: string;
  normalizedClientId: string;
  clientName: string;
  invoiceOutstanding: number;
  cartDueOutstanding: number;
  combinedOutstanding: number;
  advanceAmount: number;
  proposedInvoiceAllocation: number;
  proposedCartDueAllocation: number;
  totalProposedAllocation: number;
  remainingInvoiceOutstanding: number;
  remainingCartDueOutstanding: number;
  remainingCombinedOutstanding: number;
  excessAvailableAdvanceCredit: number;
  proposedLines: GlobalAdvanceProposedLine[];
  reviewRequired: boolean;
  reviewReason?: 'MISSING_OR_INVALID_CLIENT_ID' | 'AMBIGUOUS_CLIENT_ID' | null;
  conflictingNames?: string[];
  duplicateDetected?: boolean;
  duplicateReason?: string | null;
}

export interface GlobalAdvanceClientSummary {
  normalizedClientId: string;
  clientIdDisplay: string;
  clientName: string;
  invoiceOutstanding: number;
  cartDueOutstanding: number;
  combinedOutstanding: number;
  totalAdvanceReceived: number;
  allocatedToInvoices: number;
  allocatedToCartDue: number;
  availableAdvanceCredit: number;
  needsReviewCount: number;
}

export interface StagedImportAdvanceRow {
  rowIndex: number;
  sourceModule: 'INVOICE_DUES' | 'CART_DUE';
  clientId: string;
  clientName: string;
  advanceAmount: number;
  advanceDate: string;
  paymentMode: string;
  referenceNo: string;
  notes: string;
  idempotencyKey: string;
}

