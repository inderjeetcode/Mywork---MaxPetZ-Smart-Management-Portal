/**
 * Complete, idempotent SQL migration script for MaxPetZ Smart Management Portal
 * Includes 13 tables: profiles, clinics, staff, import_batches, invoices,
 * import_errors, ngo_master, tasks, task_categories, task_subtasks,
 * daily_notes, task_history, user_preferences.
 * Ready to execute in the Supabase SQL Editor.
 */

const BASE_SUPABASE_MIGRATION_SQL = `-- ==============================================================================
-- MAXPETZ SMART MANAGEMENT PORTAL - COMPLETE DATABASE MIGRATION SCRIPT v2
-- Organization: MaxPetZ Hospitals Pvt. Ltd.
-- Safe, repeatable migration for PostgreSQL / Supabase
-- Includes: Client ID, NGO Master Management, 17-Column Billing Schema
-- ==============================================================================

-- 1. Enable UUID Extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 2. CREATE MASTER TABLES
-- ==============================================================================

-- Table 1: profiles (Linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'manager', 'staff')),
    clinic_id UUID,
    avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 2: clinics (Hospital Branches)
CREATE TABLE IF NOT EXISTS public.clinics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    code TEXT,
    city TEXT DEFAULT 'Delhi NCR',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 3: staff (Staff / Users associated with clinics)
CREATE TABLE IF NOT EXISTS public.staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT,
    clinic_id UUID REFERENCES public.clinics(id) ON DELETE SET NULL,
    designation TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 4: import_batches (Audit log for uploaded Excel/CSV files)
CREATE TABLE IF NOT EXISTS public.import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_name TEXT NOT NULL,
    file_size BIGINT NOT NULL DEFAULT 0,
    total_rows INT NOT NULL DEFAULT 0,
    imported_rows INT NOT NULL DEFAULT 0,
    skipped_rows INT NOT NULL DEFAULT 0,
    updated_rows INT NOT NULL DEFAULT 0,
    ngo_count INT NOT NULL DEFAULT 0,
    non_ngo_count INT NOT NULL DEFAULT 0,
    unclassified_count INT NOT NULL DEFAULT 0,
    uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    storage_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 5: ngo_master (Registered NGO Partner Clients)
CREATE TABLE IF NOT EXISTS public.ngo_master (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id TEXT NOT NULL UNIQUE, -- Preserves leading zeroes as TEXT
    ngo_name TEXT NOT NULL,
    contact_person TEXT,
    email TEXT,
    phone TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 6: invoices (Financial dues records with 17-column support)
CREATE TABLE IF NOT EXISTS public.invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date DATE NOT NULL,
    invoice_no TEXT NOT NULL,
    client_id TEXT, -- Stored as TEXT
    client_name TEXT NOT NULL DEFAULT 'Unknown Client',
    client_type TEXT NOT NULL DEFAULT 'UNCLASSIFIED' CHECK (client_type IN ('NGO', 'NON_NGO', 'UNCLASSIFIED')),
    ngo_name TEXT,
    invoice_type TEXT NOT NULL DEFAULT 'Standard',
    amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    return_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    sold_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'Unpaid',
    mode_of_payment TEXT DEFAULT 'Pending',
    user_name TEXT NOT NULL DEFAULT 'Unassigned',
    clinic_name TEXT NOT NULL,
    inv_year INT,
    inv_month TEXT,
    email TEXT,
    mobile TEXT,
    home TEXT,
    staff_id UUID REFERENCES public.staff(id) ON DELETE SET NULL,
    clinic_id UUID REFERENCES public.clinics(id) ON DELETE SET NULL,
    import_batch_id UUID REFERENCES public.import_batches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_invoice_clinic UNIQUE (invoice_no, clinic_name)
);

-- Safe migrations in case invoices already existed:
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS client_type TEXT DEFAULT 'UNCLASSIFIED';
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS ngo_name TEXT;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS return_amount NUMERIC(14, 2) DEFAULT 0.00;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS sold_amount NUMERIC(14, 2) DEFAULT 0.00;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS inv_year INT;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS inv_month TEXT;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS mobile TEXT;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS home TEXT;

-- Table 7: import_errors (Invalid row audit logs)
CREATE TABLE IF NOT EXISTS public.import_errors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID REFERENCES public.import_batches(id) ON DELETE CASCADE,
    row_index INT NOT NULL,
    invoice_no TEXT,
    raw_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 8: task_categories (Configurable categories for tasks)
CREATE TABLE IF NOT EXISTS public.task_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#3B82F6',
    icon TEXT DEFAULT 'CheckSquare',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 9: tasks (Personal daily office task management)
CREATE TABLE IF NOT EXISTS public.tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    task_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_time TIME,
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
    category TEXT NOT NULL DEFAULT 'Daily Reporting',
    category_id UUID REFERENCES public.task_categories(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'overdue')),
    completed_at TIMESTAMPTZ,
    notes TEXT,
    has_reminder BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 10: task_subtasks (Actionable checklist items inside a task)
CREATE TABLE IF NOT EXISTS public.task_subtasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    position INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 11: daily_notes (Personal daily scratchpad and operational notes)
CREATE TABLE IF NOT EXISTS public.daily_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    note_date DATE NOT NULL DEFAULT CURRENT_DATE,
    content TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_user_daily_note UNIQUE (user_id, note_date)
);

-- Table 12: task_history (Audit log of task status transitions)
CREATE TABLE IF NOT EXISTS public.task_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('created', 'completed', 'reopened', 'updated', 'carried_forward')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 13: user_preferences (Theme, layout, and defaults)
CREATE TABLE IF NOT EXISTS public.user_preferences (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('light', 'dark', 'system')),
    default_dashboard TEXT NOT NULL DEFAULT 'dues' CHECK (default_dashboard IN ('dues', 'tasks')),
    currency TEXT NOT NULL DEFAULT 'INR',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 3. INDEXES FOR HIGH-PERFORMANCE ANALYTICS
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_invoices_date ON public.invoices(date);
CREATE INDEX IF NOT EXISTS idx_invoices_clinic_name ON public.invoices(clinic_name);
CREATE INDEX IF NOT EXISTS idx_invoices_user_name ON public.invoices(user_name);
CREATE INDEX IF NOT EXISTS idx_invoices_balance ON public.invoices(balance);
CREATE INDEX IF NOT EXISTS idx_invoices_invoice_no ON public.invoices(invoice_no);
CREATE INDEX IF NOT EXISTS idx_invoices_client_id ON public.invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client_type ON public.invoices(client_type);
CREATE INDEX IF NOT EXISTS idx_ngo_master_client_id ON public.ngo_master(client_id);
CREATE INDEX IF NOT EXISTS idx_ngo_master_status ON public.ngo_master(status);

CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON public.tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_tasks_task_date ON public.tasks(task_date);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_task_history_task_id ON public.task_history(task_id);
CREATE INDEX IF NOT EXISTS idx_subtasks_task_id ON public.task_subtasks(task_id);

-- ==============================================================================
-- 4. AUTOMATIC updated_at TRIGGER FUNCTION
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_profiles_updated_at') THEN
        CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_invoices_updated_at') THEN
        CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_ngo_master_updated_at') THEN
        CREATE TRIGGER trg_ngo_master_updated_at BEFORE UPDATE ON public.ngo_master FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_tasks_updated_at') THEN
        CREATE TRIGGER trg_tasks_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_daily_notes_updated_at') THEN
        CREATE TRIGGER trg_daily_notes_updated_at BEFORE UPDATE ON public.daily_notes FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
END $$;

-- Automatic profile creation on new user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        'staff'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'on_auth_user_created') THEN
        CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
    END IF;
END $$;

-- ==============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ngo_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_subtasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can view all profiles, but edit only their own
DROP POLICY IF EXISTS "Profiles are readable by authenticated users" ON public.profiles;
CREATE POLICY "Profiles are readable by authenticated users" ON public.profiles FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);

-- Clinics & Staff: Readable and insertable by authenticated
DROP POLICY IF EXISTS "Clinics readable by authenticated" ON public.clinics;
CREATE POLICY "Clinics readable by authenticated" ON public.clinics FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Clinics insertable by authenticated" ON public.clinics;
CREATE POLICY "Clinics insertable by authenticated" ON public.clinics FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Staff readable by authenticated" ON public.staff;
CREATE POLICY "Staff readable by authenticated" ON public.staff FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Staff insertable by authenticated" ON public.staff;
CREATE POLICY "Staff insertable by authenticated" ON public.staff FOR INSERT TO authenticated WITH CHECK (true);

-- NGO Master: Accessible to all authenticated hospital staff
DROP POLICY IF EXISTS "NGO Master manageable by authenticated" ON public.ngo_master;
CREATE POLICY "NGO Master manageable by authenticated" ON public.ngo_master FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Invoices: All authenticated users can view; import/updates allowed
DROP POLICY IF EXISTS "Invoices manageable by authenticated" ON public.invoices;
CREATE POLICY "Invoices manageable by authenticated" ON public.invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Import batches and errors:
DROP POLICY IF EXISTS "Batches readable by authenticated" ON public.import_batches;
CREATE POLICY "Batches readable by authenticated" ON public.import_batches FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Import errors manageable" ON public.import_errors;
CREATE POLICY "Import errors manageable" ON public.import_errors FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Tasks: Strict user isolation! Users only access their own tasks
DROP POLICY IF EXISTS "Users own their tasks" ON public.tasks;
CREATE POLICY "Users own their tasks" ON public.tasks FOR ALL TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Task Subtasks: Cascades through task ownership
DROP POLICY IF EXISTS "Users own task subtasks" ON public.task_subtasks;
CREATE POLICY "Users own task subtasks" ON public.task_subtasks FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_subtasks.task_id AND t.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_subtasks.task_id AND t.user_id = auth.uid()));

-- Task Categories: Users own their custom categories or read global default ones
DROP POLICY IF EXISTS "Users view categories" ON public.task_categories;
CREATE POLICY "Users view categories" ON public.task_categories FOR SELECT TO authenticated
USING (user_id IS NULL OR user_id = auth.uid());

DROP POLICY IF EXISTS "Users manage own categories" ON public.task_categories;
CREATE POLICY "Users manage own categories" ON public.task_categories FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- Daily Notes: Strict user isolation!
DROP POLICY IF EXISTS "Users own daily notes" ON public.daily_notes;
CREATE POLICY "Users own daily notes" ON public.daily_notes FOR ALL TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Task History: Strict user isolation
DROP POLICY IF EXISTS "Users own task history" ON public.task_history;
CREATE POLICY "Users own task history" ON public.task_history FOR ALL TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- User Preferences: Strict user isolation
DROP POLICY IF EXISTS "Users own preferences" ON public.user_preferences;
CREATE POLICY "Users own preferences" ON public.user_preferences FOR ALL TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- ==============================================================================
-- 7. CART DUE DASHBOARD TABLES (COMPLETELY ISOLATED REVENUE & COLLECTIONS)
-- ==============================================================================
`;

export const CART_DUE_SQL_MIGRATION = `-- ==============================================================================
-- MAXPETZ CART DUE DASHBOARD - ISOLATED SUPABASE MIGRATION & TRANSACTION RPCS
-- Safe, repeatable, idempotent SQL migration for all 11 Cart Due tables + RPCs
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Table 14: cart_due_import_batches
CREATE TABLE IF NOT EXISTS public.cart_due_import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_name TEXT NOT NULL,
    file_size BIGINT NOT NULL DEFAULT 0,
    total_rows INT NOT NULL DEFAULT 0,
    imported_rows INT NOT NULL DEFAULT 0,
    skipped_rows INT NOT NULL DEFAULT 0,
    updated_rows INT NOT NULL DEFAULT 0,
    ngo_count INT NOT NULL DEFAULT 0,
    normal_count INT NOT NULL DEFAULT 0,
    unclassified_count INT NOT NULL DEFAULT 0,
    total_outstanding_imported NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 15: cart_due_records (Data source: cart due auto format.xlsx)
CREATE TABLE IF NOT EXISTS public.cart_due_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sr_no TEXT,
    client_id TEXT NOT NULL, -- Client ID stored strictly as TEXT preserving leading zeroes
    client_name TEXT NOT NULL,
    client_type TEXT NOT NULL DEFAULT 'NORMAL' CHECK (client_type IN ('NGO', 'NORMAL', 'UNCLASSIFIED')),
    ngo_name TEXT,
    provider_name TEXT NOT NULL,
    clinic_name TEXT,
    record_date DATE NOT NULL,
    original_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00, -- Mapped from Extension
    paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    remaining_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (status IN ('Unpaid', 'Partial', 'Paid')),
    import_batch_id UUID REFERENCES public.cart_due_import_batches(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 16: cart_due_import_errors
CREATE TABLE IF NOT EXISTS public.cart_due_import_errors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID REFERENCES public.cart_due_import_batches(id) ON DELETE CASCADE,
    row_index INT NOT NULL,
    client_name TEXT,
    client_id TEXT,
    raw_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 17: cart_due_payments (Independent Cart Payment Transactions)
CREATE TABLE IF NOT EXISTS public.cart_due_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    record_id TEXT NOT NULL, -- references cart_due_records UUID or 'advance-credit'
    client_id TEXT NOT NULL,
    client_name TEXT NOT NULL,
    amount NUMERIC(14, 2) NOT NULL,
    payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    payment_method TEXT NOT NULL DEFAULT 'Cash',
    reference_no TEXT,
    notes TEXT,
    is_advance_excess BOOLEAN NOT NULL DEFAULT FALSE,
    idempotency_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 18: cart_due_advance_credits (Available advance credit balances per client)
CREATE TABLE IF NOT EXISTS public.cart_due_advance_credits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id TEXT NOT NULL UNIQUE,
    client_name TEXT NOT NULL,
    total_credit NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    used_credit NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    available_credit NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 19: cart_due_advance_allocations (Audit trail of applied credits)
CREATE TABLE IF NOT EXISTS public.cart_due_advance_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    advance_credit_id UUID NOT NULL REFERENCES public.cart_due_advance_credits(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    record_id UUID NOT NULL REFERENCES public.cart_due_records(id) ON DELETE CASCADE,
    allocated_amount NUMERIC(14, 2) NOT NULL,
    allocated_date DATE NOT NULL DEFAULT CURRENT_DATE,
    notes TEXT,
    idempotency_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 20: cart_due_followups (Call Due Follow-up CRM)
CREATE TABLE IF NOT EXISTS public.cart_due_followups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    record_id UUID REFERENCES public.cart_due_records(id) ON DELETE SET NULL,
    client_id TEXT NOT NULL,
    client_name TEXT NOT NULL,
    provider_name TEXT,
    contact_person TEXT,
    phone TEXT,
    contact_method TEXT NOT NULL DEFAULT 'Phone Call',
    contact_result TEXT NOT NULL DEFAULT 'Promise to Pay',
    notes TEXT NOT NULL,
    followup_date DATE NOT NULL DEFAULT CURRENT_DATE,
    next_followup_date DATE,
    has_reminder BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Completed', 'Overdue')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 21: cart_due_followup_notes
CREATE TABLE IF NOT EXISTS public.cart_due_followup_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    followup_id UUID NOT NULL REFERENCES public.cart_due_followups(id) ON DELETE CASCADE,
    author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    note_text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 22: cart_due_reminders
CREATE TABLE IF NOT EXISTS public.cart_due_reminders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    followup_id UUID NOT NULL REFERENCES public.cart_due_followups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    reminder_time TIMESTAMPTZ NOT NULL,
    is_dismissed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 23: cart_due_ngo_master (Dedicated Cart Due NGO Master)
CREATE TABLE IF NOT EXISTS public.cart_due_ngo_master (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id TEXT NOT NULL UNIQUE, -- Client ID stored strictly as TEXT preserving leading zeroes
    ngo_name TEXT NOT NULL,
    contact_person TEXT,
    email TEXT,
    phone TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 24: cart_due_clinic_mappings (Verified Clinic Assignment Table)
CREATE TABLE IF NOT EXISTS public.cart_due_clinic_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mapping_scope TEXT NOT NULL CHECK (mapping_scope IN ('CLIENT_ID', 'PROVIDER', 'RECORD')),
    client_id TEXT,
    provider_name TEXT,
    record_id UUID REFERENCES public.cart_due_records(id) ON DELETE CASCADE,
    clinic_name TEXT NOT NULL,
    notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    verified_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe additive column migrations for existing Cart Due deployments
ALTER TABLE public.cart_due_import_batches ADD COLUMN IF NOT EXISTS ngo_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.cart_due_import_batches ADD COLUMN IF NOT EXISTS normal_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.cart_due_import_batches ADD COLUMN IF NOT EXISTS unclassified_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.cart_due_records ADD COLUMN IF NOT EXISTS client_type TEXT DEFAULT 'NORMAL';
ALTER TABLE public.cart_due_records ADD COLUMN IF NOT EXISTS ngo_name TEXT;
ALTER TABLE public.cart_due_records ADD COLUMN IF NOT EXISTS clinic_name TEXT;
ALTER TABLE public.cart_due_payments ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE public.cart_due_payments ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.cart_due_advance_allocations ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Safe financial CHECK constraints & unique idempotency indexes
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cart_due_records_amounts') THEN
        ALTER TABLE public.cart_due_records
            ADD CONSTRAINT chk_cart_due_records_amounts
            CHECK (original_amount >= 0 AND paid_amount >= 0 AND remaining_amount >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cart_due_payments_amount') THEN
        ALTER TABLE public.cart_due_payments
            ADD CONSTRAINT chk_cart_due_payments_amount
            CHECK (amount > 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cart_due_advances_amounts') THEN
        ALTER TABLE public.cart_due_advance_credits
            ADD CONSTRAINT chk_cart_due_advances_amounts
            CHECK (total_credit >= 0 AND used_credit >= 0 AND available_credit >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cart_due_allocations_amount') THEN
        ALTER TABLE public.cart_due_advance_allocations
            ADD CONSTRAINT chk_cart_due_allocations_amount
            CHECK (allocated_amount > 0);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cart_due_payments_idempotency
    ON public.cart_due_payments(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_cart_due_allocations_idempotency
    ON public.cart_due_advance_allocations(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Cart Due Indexes
CREATE INDEX IF NOT EXISTS idx_cart_due_records_client_id ON public.cart_due_records(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_records_client_type ON public.cart_due_records(client_type);
CREATE INDEX IF NOT EXISTS idx_cart_due_records_provider ON public.cart_due_records(provider_name);
CREATE INDEX IF NOT EXISTS idx_cart_due_records_date ON public.cart_due_records(record_date);
CREATE INDEX IF NOT EXISTS idx_cart_due_records_status ON public.cart_due_records(status);
CREATE INDEX IF NOT EXISTS idx_cart_due_records_remaining ON public.cart_due_records(remaining_amount);
CREATE INDEX IF NOT EXISTS idx_cart_due_records_batch ON public.cart_due_records(import_batch_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_records_clinic ON public.cart_due_records(clinic_name);
CREATE INDEX IF NOT EXISTS idx_cart_due_records_date_status ON public.cart_due_records(record_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_cart_due_import_errors_batch ON public.cart_due_import_errors(batch_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_payments_client ON public.cart_due_payments(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_payments_record ON public.cart_due_payments(record_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_payments_date ON public.cart_due_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_cart_due_advances_client ON public.cart_due_advance_credits(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_allocations_client ON public.cart_due_advance_allocations(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_followups_client ON public.cart_due_followups(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_followups_date ON public.cart_due_followups(followup_date);
CREATE INDEX IF NOT EXISTS idx_cart_due_followups_next_date ON public.cart_due_followups(next_followup_date);
CREATE INDEX IF NOT EXISTS idx_cart_due_followups_status ON public.cart_due_followups(status);
CREATE INDEX IF NOT EXISTS idx_cart_due_followup_notes_followup ON public.cart_due_followup_notes(followup_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_reminders_user ON public.cart_due_reminders(user_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_ngo_client_id ON public.cart_due_ngo_master(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_ngo_status ON public.cart_due_ngo_master(status);
CREATE INDEX IF NOT EXISTS idx_cart_due_clinic_map_scope ON public.cart_due_clinic_mappings(mapping_scope, is_active);
CREATE INDEX IF NOT EXISTS idx_cart_due_clinic_map_client ON public.cart_due_clinic_mappings(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_clinic_map_provider ON public.cart_due_clinic_mappings(provider_name);

-- Cart Due Triggers
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cart_due_records_updated_at') THEN
        CREATE TRIGGER trg_cart_due_records_updated_at BEFORE UPDATE ON public.cart_due_records FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cart_due_advances_updated_at') THEN
        CREATE TRIGGER trg_cart_due_advances_updated_at BEFORE UPDATE ON public.cart_due_advance_credits FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cart_due_followups_updated_at') THEN
        CREATE TRIGGER trg_cart_due_followups_updated_at BEFORE UPDATE ON public.cart_due_followups FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cart_due_ngo_master_updated_at') THEN
        CREATE TRIGGER trg_cart_due_ngo_master_updated_at BEFORE UPDATE ON public.cart_due_ngo_master FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cart_due_clinic_mappings_updated_at') THEN
        CREATE TRIGGER trg_cart_due_clinic_mappings_updated_at BEFORE UPDATE ON public.cart_due_clinic_mappings FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
END $$;

-- Cart Due RLS
ALTER TABLE public.cart_due_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_import_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_advance_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_advance_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_followup_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_ngo_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_due_clinic_mappings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cart Due batches manageable" ON public.cart_due_import_batches;
CREATE POLICY "Cart Due batches manageable" ON public.cart_due_import_batches FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due records manageable" ON public.cart_due_records;
CREATE POLICY "Cart Due records manageable" ON public.cart_due_records FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due errors manageable" ON public.cart_due_import_errors;
CREATE POLICY "Cart Due errors manageable" ON public.cart_due_import_errors FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due payments manageable" ON public.cart_due_payments;
CREATE POLICY "Cart Due payments manageable" ON public.cart_due_payments FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due advances manageable" ON public.cart_due_advance_credits;
CREATE POLICY "Cart Due advances manageable" ON public.cart_due_advance_credits FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due allocations manageable" ON public.cart_due_advance_allocations;
CREATE POLICY "Cart Due allocations manageable" ON public.cart_due_advance_allocations FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due followups manageable" ON public.cart_due_followups;
CREATE POLICY "Cart Due followups manageable" ON public.cart_due_followups FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due followup notes manageable" ON public.cart_due_followup_notes;
CREATE POLICY "Cart Due followup notes manageable" ON public.cart_due_followup_notes FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due reminders manageable" ON public.cart_due_reminders;
CREATE POLICY "Cart Due reminders manageable" ON public.cart_due_reminders FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Cart Due NGO Master manageable" ON public.cart_due_ngo_master;
CREATE POLICY "Cart Due NGO Master manageable" ON public.cart_due_ngo_master FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Cart Due clinic mappings manageable" ON public.cart_due_clinic_mappings;
CREATE POLICY "Cart Due clinic mappings manageable" ON public.cart_due_clinic_mappings FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ==============================================================================
-- 8. ATOMIC TRANSACTION-SAFE CART DUE FINANCIAL RPC FUNCTIONS
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.cart_due_record_payment(
    p_record_id UUID,
    p_amount NUMERIC,
    p_payment_method TEXT,
    p_reference_no TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_rec public.cart_due_records%ROWTYPE;
    v_existing_payment public.cart_due_payments%ROWTYPE;
    v_existing_adv public.cart_due_advance_credits%ROWTYPE;
    v_new_payment public.cart_due_payments%ROWTYPE;
    v_amount_to_due NUMERIC(14, 2);
    v_excess NUMERIC(14, 2);
    v_is_excess BOOLEAN;
    v_next_paid NUMERIC(14, 2);
    v_next_remaining NUMERIC(14, 2);
    v_next_status TEXT;
    v_clean_client_id TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'Payment amount must be greater than zero';
    END IF;

    IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
        SELECT * INTO v_existing_payment
        FROM public.cart_due_payments
        WHERE idempotency_key = trim(p_idempotency_key)
        LIMIT 1;

        IF FOUND THEN
            SELECT * INTO v_rec FROM public.cart_due_records WHERE id = p_record_id;
            SELECT * INTO v_existing_adv FROM public.cart_due_advance_credits WHERE client_id = trim(v_rec.client_id);
            RETURN jsonb_build_object(
                'duplicate', TRUE,
                'record', to_jsonb(v_rec),
                'payment', to_jsonb(v_existing_payment),
                'advance_credit', to_jsonb(v_existing_adv),
                'is_excess', v_existing_payment.is_advance_excess,
                'excess_amount', 0
            );
        END IF;
    END IF;

    SELECT * INTO v_rec
    FROM public.cart_due_records
    WHERE id = p_record_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Cart Due record not found';
    END IF;

    v_amount_to_due := LEAST(ROUND(p_amount::numeric, 2), v_rec.remaining_amount);
    v_excess := GREATEST(0, ROUND((p_amount - v_rec.remaining_amount)::numeric, 2));
    v_is_excess := v_excess > 0;
    v_next_paid := ROUND((v_rec.paid_amount + v_amount_to_due)::numeric, 2);
    v_next_remaining := ROUND(GREATEST(0, v_rec.remaining_amount - v_amount_to_due)::numeric, 2);
    v_next_status := CASE WHEN v_next_remaining = 0 THEN 'Paid' ELSE 'Partial' END;

    UPDATE public.cart_due_records
    SET paid_amount = v_next_paid,
        remaining_amount = v_next_remaining,
        status = v_next_status,
        updated_at = NOW()
    WHERE id = p_record_id
    RETURNING * INTO v_rec;

    INSERT INTO public.cart_due_payments (
        record_id, client_id, client_name, amount, payment_date,
        payment_method, reference_no, notes, is_advance_excess, idempotency_key, recorded_by
    )
    VALUES (
        p_record_id::text, v_rec.client_id, v_rec.client_name, ROUND(p_amount::numeric, 2), CURRENT_DATE,
        COALESCE(NULLIF(trim(p_payment_method), ''), 'Cash'), p_reference_no, p_notes, v_is_excess, NULLIF(trim(p_idempotency_key), ''), auth.uid()
    )
    RETURNING * INTO v_new_payment;

    IF v_is_excess THEN
        v_clean_client_id := trim(v_rec.client_id);
        INSERT INTO public.cart_due_advance_credits (
            client_id, client_name, total_credit, used_credit, available_credit
        )
        VALUES (
            v_clean_client_id, v_rec.client_name, v_excess, 0.00, v_excess
        )
        ON CONFLICT (client_id) DO UPDATE
        SET total_credit = ROUND((public.cart_due_advance_credits.total_credit + EXCLUDED.total_credit)::numeric, 2),
            available_credit = ROUND((public.cart_due_advance_credits.available_credit + EXCLUDED.available_credit)::numeric, 2),
            client_name = EXCLUDED.client_name,
            updated_at = NOW()
        RETURNING * INTO v_existing_adv;
    END IF;

    RETURN jsonb_build_object(
        'duplicate', FALSE,
        'record', to_jsonb(v_rec),
        'payment', to_jsonb(v_new_payment),
        'advance_credit', to_jsonb(v_existing_adv),
        'is_excess', v_is_excess,
        'excess_amount', v_excess
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.cart_due_add_advance_credit(
    p_client_id TEXT,
    p_client_name TEXT,
    p_amount NUMERIC,
    p_payment_method TEXT,
    p_notes TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_clean_client_id TEXT := trim(COALESCE(p_client_id, ''));
    v_clean_client_name TEXT := trim(COALESCE(p_client_name, ''));
    v_adv public.cart_due_advance_credits%ROWTYPE;
    v_existing_payment public.cart_due_payments%ROWTYPE;
    v_new_payment public.cart_due_payments%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF length(v_clean_client_id) = 0 OR length(v_clean_client_name) = 0 THEN
        RAISE EXCEPTION 'Client ID and Client Name are required';
    END IF;
    IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'Advance deposit amount must be greater than zero';
    END IF;

    IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
        SELECT * INTO v_existing_payment
        FROM public.cart_due_payments
        WHERE idempotency_key = trim(p_idempotency_key)
        LIMIT 1;
        IF FOUND THEN
            SELECT * INTO v_adv FROM public.cart_due_advance_credits WHERE client_id = v_clean_client_id;
            RETURN jsonb_build_object(
                'duplicate', TRUE,
                'advance_credit', to_jsonb(v_adv),
                'payment', to_jsonb(v_existing_payment)
            );
        END IF;
    END IF;

    INSERT INTO public.cart_due_advance_credits (
        client_id, client_name, total_credit, used_credit, available_credit
    )
    VALUES (
        v_clean_client_id, v_clean_client_name, ROUND(p_amount::numeric, 2), 0.00, ROUND(p_amount::numeric, 2)
    )
    ON CONFLICT (client_id) DO UPDATE
    SET total_credit = ROUND((public.cart_due_advance_credits.total_credit + EXCLUDED.total_credit)::numeric, 2),
        available_credit = ROUND((public.cart_due_advance_credits.available_credit + EXCLUDED.available_credit)::numeric, 2),
        client_name = EXCLUDED.client_name,
        updated_at = NOW()
    RETURNING * INTO v_adv;

    INSERT INTO public.cart_due_payments (
        record_id, client_id, client_name, amount, payment_date,
        payment_method, notes, is_advance_excess, idempotency_key, recorded_by
    )
    VALUES (
        'advance-credit', v_clean_client_id, v_clean_client_name, ROUND(p_amount::numeric, 2), CURRENT_DATE,
        COALESCE(NULLIF(trim(p_payment_method), ''), 'UPI'),
        COALESCE(NULLIF(trim(p_notes), ''), 'Direct Advance Credit Deposit'),
        TRUE,
        NULLIF(trim(p_idempotency_key), ''),
        auth.uid()
    )
    RETURNING * INTO v_new_payment;

    RETURN jsonb_build_object(
        'duplicate', FALSE,
        'advance_credit', to_jsonb(v_adv),
        'payment', to_jsonb(v_new_payment)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.cart_due_allocate_advance_credit(
    p_advance_credit_id UUID,
    p_record_id UUID,
    p_amount NUMERIC,
    p_notes TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_adv public.cart_due_advance_credits%ROWTYPE;
    v_rec public.cart_due_records%ROWTYPE;
    v_existing_alloc public.cart_due_advance_allocations%ROWTYPE;
    v_alloc public.cart_due_advance_allocations%ROWTYPE;
    v_pmt public.cart_due_payments%ROWTYPE;
    v_next_paid NUMERIC(14, 2);
    v_next_remaining NUMERIC(14, 2);
    v_next_status TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'Allocation amount must be greater than zero';
    END IF;

    IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
        SELECT * INTO v_existing_alloc
        FROM public.cart_due_advance_allocations
        WHERE idempotency_key = trim(p_idempotency_key)
        LIMIT 1;
        IF FOUND THEN
            SELECT * INTO v_adv FROM public.cart_due_advance_credits WHERE id = p_advance_credit_id;
            SELECT * INTO v_rec FROM public.cart_due_records WHERE id = p_record_id;
            RETURN jsonb_build_object(
                'duplicate', TRUE,
                'advance_credit', to_jsonb(v_adv),
                'record', to_jsonb(v_rec),
                'allocation', to_jsonb(v_existing_alloc)
            );
        END IF;
    END IF;

    SELECT * INTO v_adv FROM public.cart_due_advance_credits WHERE id = p_advance_credit_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Advance credit account not found';
    END IF;

    SELECT * INTO v_rec FROM public.cart_due_records WHERE id = p_record_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Cart Due record not found';
    END IF;

    IF p_amount > v_adv.available_credit THEN
        RAISE EXCEPTION 'Requested amount exceeds available advance credit';
    END IF;
    IF p_amount > v_rec.remaining_amount THEN
        RAISE EXCEPTION 'Allocation exceeds the record remaining balance';
    END IF;

    UPDATE public.cart_due_advance_credits
    SET used_credit = ROUND((used_credit + p_amount)::numeric, 2),
        available_credit = ROUND((available_credit - p_amount)::numeric, 2),
        updated_at = NOW()
    WHERE id = p_advance_credit_id
    RETURNING * INTO v_adv;

    v_next_paid := ROUND((v_rec.paid_amount + p_amount)::numeric, 2);
    v_next_remaining := ROUND(GREATEST(0, v_rec.remaining_amount - p_amount)::numeric, 2);
    v_next_status := CASE WHEN v_next_remaining = 0 THEN 'Paid' ELSE 'Partial' END;

    UPDATE public.cart_due_records
    SET paid_amount = v_next_paid,
        remaining_amount = v_next_remaining,
        status = v_next_status,
        updated_at = NOW()
    WHERE id = p_record_id
    RETURNING * INTO v_rec;

    INSERT INTO public.cart_due_advance_allocations (
        advance_credit_id, client_id, record_id, allocated_amount, allocated_date, notes, idempotency_key
    )
    VALUES (
        p_advance_credit_id, v_adv.client_id, p_record_id, ROUND(p_amount::numeric, 2), CURRENT_DATE,
        COALESCE(NULLIF(trim(p_notes), ''), 'Allocated from advance credit to record ' || COALESCE(v_rec.sr_no, v_rec.id::text)),
        NULLIF(trim(p_idempotency_key), '')
    )
    RETURNING * INTO v_alloc;

    INSERT INTO public.cart_due_payments (
        record_id, client_id, client_name, amount, payment_date,
        payment_method, notes, is_advance_excess, idempotency_key, recorded_by
    )
    VALUES (
        p_record_id::text, v_rec.client_id, v_rec.client_name, ROUND(p_amount::numeric, 2), CURRENT_DATE,
        'Advance Credit',
        'Allocated from Advance Credit Account #' || substr(v_adv.id::text, 1, 8),
        FALSE,
        CASE WHEN p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN 'alloc:' || trim(p_idempotency_key) ELSE NULL END,
        auth.uid()
    )
    RETURNING * INTO v_pmt;

    RETURN jsonb_build_object(
        'duplicate', FALSE,
        'advance_credit', to_jsonb(v_adv),
        'record', to_jsonb(v_rec),
        'allocation', to_jsonb(v_alloc),
        'payment', to_jsonb(v_pmt)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cart_due_record_payment(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cart_due_add_advance_credit(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cart_due_allocate_advance_credit(UUID, UUID, NUMERIC, TEXT, TEXT) TO authenticated;
`;

export const GLOBAL_ADVANCE_SQL_MIGRATION = `-- ==============================================================================
-- MAXPETZ GLOBAL CLIENT ADVANCE LEDGER - SHARED ATOMIC ALLOCATION SYSTEM
-- Safe, idempotent migration linking Invoice Dues & Cart Due via Client ID
-- ONLY the central advance ledger is shared; Invoice Dues & Cart Due stay separate
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Safe additive advance tracking columns on existing independent module tables
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS advance_allocated NUMERIC(14, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.cart_due_records ADD COLUMN IF NOT EXISTS advance_allocated NUMERIC(14, 2) NOT NULL DEFAULT 0.00;

-- Table 25: Central Client Advance Transactions Ledger
CREATE TABLE IF NOT EXISTS public.client_advance_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id TEXT NOT NULL, -- Stored strictly as TEXT preserving leading zeroes
    client_name TEXT NOT NULL,
    amount_received NUMERIC(14, 2) NOT NULL CHECK (amount_received > 0),
    allocated_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (allocated_amount >= 0),
    available_amount NUMERIC(14, 2) NOT NULL CHECK (available_amount >= 0),
    advance_date DATE NOT NULL DEFAULT CURRENT_DATE,
    payment_mode TEXT NOT NULL DEFAULT 'UPI',
    reference_no TEXT,
    notes TEXT,
    source_module TEXT NOT NULL DEFAULT 'MANUAL'
        CHECK (source_module IN ('INVOICE_DUES', 'CART_DUE', 'MANUAL', 'LEGACY_MIGRATION', 'PAYMENT_EXCESS')),
    source_import_batch_id UUID,
    source_record_id TEXT,
    idempotency_key TEXT,
    dedupe_fingerprint TEXT,
    review_status TEXT NOT NULL DEFAULT 'CLEAR'
        CHECK (review_status IN ('CLEAR', 'NEEDS_REVIEW', 'APPROVED', 'REJECTED')),
    review_reason TEXT,
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_client_adv_conservation CHECK (round(allocated_amount + available_amount, 2) = round(amount_received, 2))
);

-- Table 26: Global Advance Allocations (Tracks Invoice Dues + Cart Due reductions separately)
CREATE TABLE IF NOT EXISTS public.client_advance_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    advance_transaction_id UUID NOT NULL REFERENCES public.client_advance_transactions(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    target_module TEXT NOT NULL CHECK (target_module IN ('INVOICE_DUES', 'CART_DUE')),
    target_record_id UUID NOT NULL,
    target_record_ref TEXT,
    target_record_date DATE,
    original_outstanding NUMERIC(14, 2),
    allocated_amount NUMERIC(14, 2) NOT NULL CHECK (allocated_amount > 0),
    remaining_outstanding NUMERIC(14, 2),
    allocation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVERSED')),
    reversed_at TIMESTAMPTZ,
    reversed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reversal_reason TEXT,
    notes TEXT,
    idempotency_key TEXT,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe additive columns if client_advance_allocations already exists
ALTER TABLE public.client_advance_allocations ADD COLUMN IF NOT EXISTS original_outstanding NUMERIC(14, 2);
ALTER TABLE public.client_advance_allocations ADD COLUMN IF NOT EXISTS remaining_outstanding NUMERIC(14, 2);
ALTER TABLE public.client_advance_allocations ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE public.client_advance_allocations ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ;
ALTER TABLE public.client_advance_allocations ADD COLUMN IF NOT EXISTS reversed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.client_advance_allocations ADD COLUMN IF NOT EXISTS reversal_reason TEXT;

-- Table 27: Immutable Audit Trail for Global Advances
CREATE TABLE IF NOT EXISTS public.client_advance_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    advance_transaction_id UUID REFERENCES public.client_advance_transactions(id) ON DELETE CASCADE,
    client_id TEXT,
    event_type TEXT NOT NULL CHECK (
        event_type IN (
            'ADVANCE_RECEIVED',
            'ALLOCATED',
            'FLAGGED_FOR_REVIEW',
            'REVIEW_RESOLVED',
            'DUPLICATE_BLOCKED',
            'LEGACY_MIGRATED',
            'ALLOCATION_REVERSED'
        )
    ),
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes & Unique Idempotency / Deduplication Guards
CREATE INDEX IF NOT EXISTS idx_client_adv_txn_client_norm ON public.client_advance_transactions (upper(btrim(client_id)));
CREATE INDEX IF NOT EXISTS idx_client_adv_txn_avail ON public.client_advance_transactions (available_amount) WHERE available_amount > 0;
CREATE INDEX IF NOT EXISTS idx_client_adv_txn_review ON public.client_advance_transactions (review_status);
CREATE INDEX IF NOT EXISTS idx_client_adv_txn_date ON public.client_advance_transactions (advance_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_adv_txn_idempotency
    ON public.client_advance_transactions(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_client_adv_txn_dedupe_fp
    ON public.client_advance_transactions(dedupe_fingerprint) WHERE dedupe_fingerprint IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_client_adv_alloc_txn ON public.client_advance_allocations(advance_transaction_id);
CREATE INDEX IF NOT EXISTS idx_client_adv_alloc_client_norm ON public.client_advance_allocations (upper(btrim(client_id)));
CREATE INDEX IF NOT EXISTS idx_client_adv_alloc_target ON public.client_advance_allocations(target_module, target_record_id);
CREATE INDEX IF NOT EXISTS idx_client_adv_alloc_status ON public.client_advance_allocations(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_client_adv_alloc_idempotency
    ON public.client_advance_allocations(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_client_adv_audit_txn ON public.client_advance_audit_logs(advance_transaction_id);
CREATE INDEX IF NOT EXISTS idx_client_adv_audit_created ON public.client_advance_audit_logs(created_at DESC);

-- Composite indexes on invoices and cart_due_records for oldest-first lookup
CREATE INDEX IF NOT EXISTS idx_invoices_client_norm_open
    ON public.invoices (upper(btrim(client_id)), date ASC, id ASC) WHERE balance > 0;
CREATE INDEX IF NOT EXISTS idx_cart_due_client_norm_open
    ON public.cart_due_records (upper(btrim(client_id)), record_date ASC, id ASC) WHERE remaining_amount > 0;

-- Updated_at Trigger
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_client_adv_txn_updated_at') THEN
        CREATE TRIGGER trg_client_adv_txn_updated_at
        BEFORE UPDATE ON public.client_advance_transactions
        FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
END $$;

-- Row Level Security (Authenticated users only)
ALTER TABLE public.client_advance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_advance_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_advance_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Global advance txns manageable by authenticated" ON public.client_advance_transactions;
CREATE POLICY "Global advance txns manageable by authenticated"
    ON public.client_advance_transactions FOR ALL TO authenticated
    USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Global advance allocations manageable by authenticated" ON public.client_advance_allocations;
CREATE POLICY "Global advance allocations manageable by authenticated"
    ON public.client_advance_allocations FOR ALL TO authenticated
    USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Global advance audit logs readable/insertable by authenticated" ON public.client_advance_audit_logs;
CREATE POLICY "Global advance audit logs readable/insertable by authenticated"
    ON public.client_advance_audit_logs FOR ALL TO authenticated
    USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- ==============================================================================
-- CLIENT ID NORMALIZATION & AMBIGUITY DETECTION HELPERS
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.preserve_client_id(p_val TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT regexp_replace(btrim(COALESCE(p_val, '')), '\s+', ' ', 'g');
$$;

CREATE OR REPLACE FUNCTION public.normalize_client_id(p_val TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT upper(public.preserve_client_id(p_val));
$$;

CREATE OR REPLACE FUNCTION public.is_valid_client_id(p_val TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT length(public.normalize_client_id(p_val)) > 0
       AND public.normalize_client_id(p_val) NOT IN ('N/A', 'NA', 'NONE', 'NULL', '-', '--', '0', 'UNKNOWN', 'UNASSIGNED');
$$;

CREATE OR REPLACE FUNCTION public.normalize_owner_base_name(p_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_cleaned TEXT;
BEGIN
    v_cleaned := lower(regexp_replace(
        regexp_replace(
            regexp_replace(
                regexp_replace(COALESCE(p_name, ''), '\s*\([^)]*\)\s*', ' ', 'g'),
                '\s*-\s*pet\b.*$', ' ', 'gi'
            ),
            '[^a-zA-Z0-9\s]', ' ', 'g'
        ),
        '\s+', ' ', 'g'
    ));
    v_cleaned := regexp_replace(btrim(v_cleaned), '^(mr|mrs|ms|miss|dr|shri|smt)\s+', '', 'gi');
    v_cleaned := btrim(v_cleaned);
    IF v_cleaned IN ('', 'unknown client', 'unknown') THEN
        RETURN '';
    END IF;
    RETURN v_cleaned;
END;
$$;

CREATE OR REPLACE FUNCTION public.detect_client_id_ambiguity(
    p_client_id TEXT,
    p_incoming_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean_id TEXT := public.preserve_client_id(p_client_id);
    v_norm_id TEXT := public.normalize_client_id(p_client_id);
    v_names TEXT[] := ARRAY[]::TEXT[];
    v_resolved_name TEXT := NULLIF(btrim(COALESCE(p_incoming_name, '')), '');
    v_distinct_count INT := 0;
BEGIN
    IF NOT public.is_valid_client_id(v_clean_id) THEN
        RETURN jsonb_build_object(
            'review_required', TRUE,
            'review_reason', 'MISSING_OR_INVALID_CLIENT_ID',
            'conflicting_names', '[]'::jsonb,
            'resolved_name', COALESCE(v_resolved_name, 'Unknown Client')
        );
    END IF;

    WITH all_names AS (
        SELECT btrim(client_name) AS raw_name, public.normalize_owner_base_name(client_name) AS base_name
        FROM public.invoices
        WHERE public.normalize_client_id(client_id) = v_norm_id
          AND length(public.normalize_owner_base_name(client_name)) > 0
        UNION ALL
        SELECT btrim(client_name) AS raw_name, public.normalize_owner_base_name(client_name) AS base_name
        FROM public.cart_due_records
        WHERE public.normalize_client_id(client_id) = v_norm_id
          AND length(public.normalize_owner_base_name(client_name)) > 0
        UNION ALL
        SELECT btrim(p_incoming_name) AS raw_name, public.normalize_owner_base_name(p_incoming_name) AS base_name
        WHERE length(public.normalize_owner_base_name(p_incoming_name)) > 0
    ),
    dedup AS (
        SELECT DISTINCT ON (base_name) base_name, raw_name
        FROM all_names
        ORDER BY base_name, length(raw_name) DESC
    )
    SELECT COALESCE(array_agg(raw_name ORDER BY raw_name), ARRAY[]::TEXT[]), COUNT(*)
    INTO v_names, v_distinct_count
    FROM dedup;

    IF v_resolved_name IS NULL AND array_length(v_names, 1) > 0 THEN
        v_resolved_name := v_names[1];
    END IF;

    IF v_distinct_count > 1 THEN
        RETURN jsonb_build_object(
            'review_required', TRUE,
            'review_reason', 'AMBIGUOUS_CLIENT_ID',
            'conflicting_names', to_jsonb(v_names),
            'resolved_name', COALESCE(v_resolved_name, 'Ambiguous Client')
        );
    END IF;

    RETURN jsonb_build_object(
        'review_required', FALSE,
        'review_reason', NULL,
        'conflicting_names', '[]'::jsonb,
        'resolved_name', COALESCE(v_resolved_name, 'Client ' || v_clean_id)
    );
END;
$$;

-- ==============================================================================
-- GLOBAL ALLOCATION PREVIEW RPC (NO MUTATION)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.global_preview_client_advance(
    p_client_id TEXT,
    p_advance_amount NUMERIC,
    p_incoming_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean_id TEXT := public.preserve_client_id(p_client_id);
    v_norm_id TEXT := public.normalize_client_id(p_client_id);
    v_adv_amt NUMERIC(14, 2) := ROUND(GREATEST(0, COALESCE(p_advance_amount, 0))::numeric, 2);
    v_id_check JSONB;
    v_review_req BOOLEAN;
    v_inv_out NUMERIC(14, 2) := 0;
    v_cart_out NUMERIC(14, 2) := 0;
    v_comb_out NUMERIC(14, 2) := 0;
    v_rem_adv NUMERIC(14, 2);
    v_prop_inv NUMERIC(14, 2) := 0;
    v_prop_cart NUMERIC(14, 2) := 0;
    v_lines JSONB := '[]'::jsonb;
    v_row RECORD;
    v_apply NUMERIC(14, 2);
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    v_id_check := public.detect_client_id_ambiguity(v_clean_id, p_incoming_name);
    v_review_req := (v_id_check->>'review_required')::BOOLEAN;

    IF NOT v_review_req THEN
        SELECT COALESCE(SUM(GREATEST(0, balance)), 0)::numeric(14,2)
        INTO v_inv_out
        FROM public.invoices
        WHERE public.normalize_client_id(client_id) = v_norm_id AND balance > 0;

        SELECT COALESCE(SUM(GREATEST(0, remaining_amount)), 0)::numeric(14,2)
        INTO v_cart_out
        FROM public.cart_due_records
        WHERE public.normalize_client_id(client_id) = v_norm_id AND remaining_amount > 0;

        v_comb_out := ROUND((v_inv_out + v_cart_out)::numeric, 2);
        v_rem_adv := v_adv_amt;

        FOR v_row IN (
            WITH combined_due AS (
                SELECT
                    id AS record_id,
                    client_id::text AS client_id,
                    date AS record_date,
                    invoice_no::text AS ref_no,
                    COALESCE(NULLIF(btrim(clinic_name), ''), NULLIF(btrim(user_name), ''), 'Hospital Clinic')::text AS clinic_or_provider,
                    balance::numeric(14,2) AS current_due,
                    'INVOICE_DUES'::text AS target_module
                FROM public.invoices
                WHERE public.normalize_client_id(client_id) = v_norm_id
                  AND balance > 0

                UNION ALL

                SELECT
                    id AS record_id,
                    client_id::text AS client_id,
                    record_date,
                    COALESCE('Cart #' || sr_no, 'Cart ' || substr(id::text, 1, 8))::text AS ref_no,
                    COALESCE(NULLIF(btrim(provider_name), ''), NULLIF(btrim(clinic_name), ''), 'Provider')::text AS clinic_or_provider,
                    remaining_amount::numeric(14,2) AS current_due,
                    'CART_DUE'::text AS target_module
                FROM public.cart_due_records
                WHERE public.normalize_client_id(client_id) = v_norm_id
                  AND remaining_amount > 0
            )
            SELECT *
            FROM combined_due
            ORDER BY
                record_date ASC,
                target_module ASC,
                record_id ASC
        )
        LOOP
            EXIT WHEN v_rem_adv <= 0;
            v_apply := ROUND(LEAST(v_rem_adv, v_row.current_due)::numeric, 2);
            IF v_apply > 0 THEN
                v_lines := v_lines || jsonb_build_object(
                    'module', v_row.target_module,
                    'recordId', v_row.record_id,
                    'refNo', v_row.ref_no,
                    'recordDate', v_row.record_date,
                    'clinicOrProvider', v_row.clinic_or_provider,
                    'beforeOutstanding', v_row.current_due,
                    'proposedAllocation', v_apply,
                    'afterOutstanding', ROUND(GREATEST(0, v_row.current_due - v_apply)::numeric, 2)
                );
                IF v_row.target_module = 'INVOICE_DUES' THEN
                    v_prop_inv := ROUND((v_prop_inv + v_apply)::numeric, 2);
                ELSE
                    v_prop_cart := ROUND((v_prop_cart + v_apply)::numeric, 2);
                END IF;
                v_rem_adv := ROUND(GREATEST(0, v_rem_adv - v_apply)::numeric, 2);
            END IF;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'clientId', v_clean_id,
        'normalizedClientId', v_norm_id,
        'clientName', v_id_check->>'resolved_name',
        'invoiceOutstanding', v_inv_out,
        'cartDueOutstanding', v_cart_out,
        'combinedOutstanding', v_comb_out,
        'advanceAmount', v_adv_amt,
        'proposedInvoiceAllocation', v_prop_inv,
        'proposedCartDueAllocation', v_prop_cart,
        'totalProposedAllocation', ROUND((v_prop_inv + v_prop_cart)::numeric, 2),
        'remainingInvoiceOutstanding', ROUND(GREATEST(0, v_inv_out - v_prop_inv)::numeric, 2),
        'remainingCartDueOutstanding', ROUND(GREATEST(0, v_cart_out - v_prop_cart)::numeric, 2),
        'remainingCombinedOutstanding', ROUND(GREATEST(0, v_comb_out - v_prop_inv - v_prop_cart)::numeric, 2),
        'excessAvailableAdvanceCredit', CASE WHEN v_review_req THEN v_adv_amt ELSE ROUND(GREATEST(0, v_adv_amt - v_prop_inv - v_prop_cart)::numeric, 2) END,
        'proposedLines', v_lines,
        'reviewRequired', v_review_req,
        'reviewReason', v_id_check->>'review_reason',
        'conflictingNames', v_id_check->'conflicting_names'
    );
END;
$$;

-- ==============================================================================
-- INTERNAL HELPER: LOCKED OLDEST-FIRST OR TARGETED MANUAL ALLOCATION ENGINE
-- ==============================================================================

DROP FUNCTION IF EXISTS public._internal_allocate_client_advance(UUID, TEXT, NUMERIC, DATE, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public._internal_allocate_client_advance(
    p_txn_id UUID,
    p_client_id TEXT,
    p_budget NUMERIC,
    p_alloc_date DATE,
    p_notes TEXT DEFAULT NULL,
    p_idempotency_prefix TEXT DEFAULT NULL,
    p_target_allocations JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_norm_id TEXT := public.normalize_client_id(p_client_id);
    v_rem NUMERIC(14, 2) := ROUND(GREATEST(0, COALESCE(p_budget, 0))::numeric, 2);
    v_total_alloc NUMERIC(14, 2) := 0;
    v_inv_alloc NUMERIC(14, 2) := 0;
    v_cart_alloc NUMERIC(14, 2) := 0;
    v_row RECORD;
    v_item JSONB;
    v_req_mod TEXT;
    v_req_id UUID;
    v_req_amt NUMERIC(14, 2);
    v_cur_due NUMERIC(14, 2);
    v_rec_date DATE;
    v_ref_no TEXT;
    v_apply NUMERIC(14, 2);
    v_next_bal NUMERIC(14, 2);
    v_alloc_rec public.client_advance_allocations%ROWTYPE;
    v_allocs JSONB := '[]'::jsonb;
    v_inv_ids UUID[] := ARRAY[]::UUID[];
    v_cart_ids UUID[] := ARRAY[]::UUID[];
BEGIN
    IF v_rem <= 0 OR NOT public.is_valid_client_id(p_client_id) THEN
        RETURN jsonb_build_object(
            'allocated_total', 0,
            'invoice_allocated', 0,
            'cart_allocated', 0,
            'allocations', '[]'::jsonb
        );
    END IF;

    -- Lock candidate invoice & cart due rows FOR UPDATE before iterating
    PERFORM 1 FROM public.invoices WHERE public.normalize_client_id(client_id) = v_norm_id AND balance > 0 FOR UPDATE;
    PERFORM 1 FROM public.cart_due_records WHERE public.normalize_client_id(client_id) = v_norm_id AND remaining_amount > 0 FOR UPDATE;

    -- Mode A: Targeted manual record selection [{ module, record_id, amount }]
    IF p_target_allocations IS NOT NULL AND jsonb_typeof(p_target_allocations) = 'array' AND jsonb_array_length(p_target_allocations) > 0 THEN
        FOR v_item IN SELECT * FROM jsonb_array_elements(p_target_allocations)
        LOOP
            EXIT WHEN v_rem <= 0;
            v_req_mod := upper(btrim(COALESCE(v_item->>'module', '')));
            v_req_id := NULLIF(btrim(COALESCE(v_item->>'record_id', '')), '')::uuid;
            v_req_amt := ROUND(GREATEST(0, COALESCE((v_item->>'amount')::numeric, 0))::numeric, 2);
            CONTINUE WHEN v_req_amt <= 0 OR v_req_id IS NULL;

            IF v_req_mod = 'INVOICE_DUES' THEN
                SELECT balance::numeric(14,2), date, invoice_no
                INTO v_cur_due, v_rec_date, v_ref_no
                FROM public.invoices
                WHERE id = v_req_id
                  AND public.normalize_client_id(client_id) = v_norm_id
                  AND balance > 0
                FOR UPDATE;

                IF NOT FOUND THEN
                    RAISE EXCEPTION 'Target Invoice record % not found or has zero balance for client %', v_req_id, p_client_id;
                END IF;

                IF v_req_amt > v_cur_due THEN
                    RAISE EXCEPTION 'Requested allocation (%) exceeds invoice % remaining balance (%)', v_req_amt, v_ref_no, v_cur_due;
                END IF;
                IF v_req_amt > v_rem THEN
                    RAISE EXCEPTION 'Requested manual allocation (%) exceeds available advance budget (%)', v_req_amt, v_rem;
                END IF;

                v_apply := v_req_amt;
                v_next_bal := ROUND(GREATEST(0, v_cur_due - v_apply)::numeric, 2);
                UPDATE public.invoices
                SET balance = v_next_bal,
                    advance_allocated = ROUND((COALESCE(advance_allocated, 0) + v_apply)::numeric, 2),
                    status = CASE WHEN v_next_bal = 0 THEN 'Paid' ELSE 'Partial' END,
                    updated_at = NOW()
                WHERE id = v_req_id;

                v_inv_alloc := ROUND((v_inv_alloc + v_apply)::numeric, 2);
                v_inv_ids := array_append(v_inv_ids, v_req_id);
            ELSIF v_req_mod = 'CART_DUE' THEN
                SELECT remaining_amount::numeric(14,2), record_date, COALESCE('Cart #' || sr_no, 'Cart ' || substr(id::text, 1, 8))
                INTO v_cur_due, v_rec_date, v_ref_no
                FROM public.cart_due_records
                WHERE id = v_req_id
                  AND public.normalize_client_id(client_id) = v_norm_id
                  AND remaining_amount > 0
                FOR UPDATE;

                IF NOT FOUND THEN
                    RAISE EXCEPTION 'Target Cart Due record % not found or has zero remaining due for client %', v_req_id, p_client_id;
                END IF;

                IF v_req_amt > v_cur_due THEN
                    RAISE EXCEPTION 'Requested allocation (%) exceeds Cart Due % remaining balance (%)', v_req_amt, v_ref_no, v_cur_due;
                END IF;
                IF v_req_amt > v_rem THEN
                    RAISE EXCEPTION 'Requested manual allocation (%) exceeds available advance budget (%)', v_req_amt, v_rem;
                END IF;

                v_apply := v_req_amt;
                v_next_bal := ROUND(GREATEST(0, v_cur_due - v_apply)::numeric, 2);
                UPDATE public.cart_due_records
                SET paid_amount = ROUND((paid_amount + v_apply)::numeric, 2),
                    remaining_amount = v_next_bal,
                    advance_allocated = ROUND((COALESCE(advance_allocated, 0) + v_apply)::numeric, 2),
                    status = CASE WHEN v_next_bal = 0 THEN 'Paid' ELSE 'Partial' END,
                    updated_at = NOW()
                WHERE id = v_req_id;

                v_cart_alloc := ROUND((v_cart_alloc + v_apply)::numeric, 2);
                v_cart_ids := array_append(v_cart_ids, v_req_id);
            ELSE
                RAISE EXCEPTION 'Unsupported target module in manual allocation: %', v_req_mod;
            END IF;

            INSERT INTO public.client_advance_allocations (
                advance_transaction_id, client_id, target_module, target_record_id,
                target_record_ref, target_record_date, original_outstanding,
                allocated_amount, remaining_outstanding, allocation_date, status,
                notes, idempotency_key, created_by
            )
            VALUES (
                p_txn_id,
                public.preserve_client_id(p_client_id),
                v_req_mod,
                v_req_id,
                v_ref_no,
                v_rec_date,
                v_cur_due,
                v_apply,
                v_next_bal,
                COALESCE(p_alloc_date, CURRENT_DATE),
                'ACTIVE',
                COALESCE(NULLIF(btrim(p_notes), ''), 'Manual targeted global advance allocation'),
                CASE WHEN p_idempotency_prefix IS NOT NULL THEN p_idempotency_prefix || ':' || v_req_mod || ':' || v_req_id::text ELSE NULL END,
                auth.uid()
            )
            RETURNING * INTO v_alloc_rec;

            v_allocs := v_allocs || to_jsonb(v_alloc_rec);
            v_total_alloc := ROUND((v_total_alloc + v_apply)::numeric, 2);
            v_rem := ROUND(GREATEST(0, v_rem - v_apply)::numeric, 2);
        END LOOP;

        RETURN jsonb_build_object(
            'allocated_total', v_total_alloc,
            'invoice_allocated', v_inv_alloc,
            'cart_allocated', v_cart_alloc,
            'allocations', v_allocs,
            'updated_invoice_ids', to_jsonb(v_inv_ids),
            'updated_cart_ids', to_jsonb(v_cart_ids)
        );
    END IF;

    -- Mode B: Automatic oldest-first across BOTH modules (wrapped in CTE for PostgreSQL UNION ORDER BY compliance)
    FOR v_row IN (
        WITH combined_due AS (
            SELECT
                id AS record_id,
                client_id::text AS client_id,
                date AS record_date,
                invoice_no::text AS ref_no,
                balance::numeric(14,2) AS current_due,
                'INVOICE_DUES'::text AS target_module
            FROM public.invoices
            WHERE public.normalize_client_id(client_id) = v_norm_id
              AND balance > 0

            UNION ALL

            SELECT
                id AS record_id,
                client_id::text AS client_id,
                record_date,
                COALESCE('Cart #' || sr_no, 'Cart ' || substr(id::text, 1, 8))::text AS ref_no,
                remaining_amount::numeric(14,2) AS current_due,
                'CART_DUE'::text AS target_module
            FROM public.cart_due_records
            WHERE public.normalize_client_id(client_id) = v_norm_id
              AND remaining_amount > 0
        )
        SELECT *
        FROM combined_due
        ORDER BY
            record_date ASC,
            target_module ASC,
            record_id ASC
    )
    LOOP
        EXIT WHEN v_rem <= 0;
        v_apply := ROUND(LEAST(v_rem, v_row.current_due)::numeric, 2);
        CONTINUE WHEN v_apply <= 0;

        IF v_row.target_module = 'INVOICE_DUES' THEN
            v_next_bal := ROUND(GREATEST(0, v_row.current_due - v_apply)::numeric, 2);
            UPDATE public.invoices
            SET balance = v_next_bal,
                advance_allocated = ROUND((COALESCE(advance_allocated, 0) + v_apply)::numeric, 2),
                status = CASE WHEN v_next_bal = 0 THEN 'Paid' ELSE 'Partial' END,
                updated_at = NOW()
            WHERE id = v_row.record_id;

            v_inv_alloc := ROUND((v_inv_alloc + v_apply)::numeric, 2);
            v_inv_ids := array_append(v_inv_ids, v_row.record_id);
        ELSE
            v_next_bal := ROUND(GREATEST(0, v_row.current_due - v_apply)::numeric, 2);
            UPDATE public.cart_due_records
            SET paid_amount = ROUND((paid_amount + v_apply)::numeric, 2),
                remaining_amount = v_next_bal,
                advance_allocated = ROUND((COALESCE(advance_allocated, 0) + v_apply)::numeric, 2),
                status = CASE WHEN v_next_bal = 0 THEN 'Paid' ELSE 'Partial' END,
                updated_at = NOW()
            WHERE id = v_row.record_id;

            v_cart_alloc := ROUND((v_cart_alloc + v_apply)::numeric, 2);
            v_cart_ids := array_append(v_cart_ids, v_row.record_id);
        END IF;

        INSERT INTO public.client_advance_allocations (
            advance_transaction_id, client_id, target_module, target_record_id,
            target_record_ref, target_record_date, original_outstanding,
            allocated_amount, remaining_outstanding, allocation_date, status,
            notes, idempotency_key, created_by
        )
        VALUES (
            p_txn_id,
            public.preserve_client_id(p_client_id),
            v_row.target_module,
            v_row.record_id,
            v_row.ref_no,
            v_row.record_date,
            v_row.current_due,
            v_apply,
            v_next_bal,
            COALESCE(p_alloc_date, CURRENT_DATE),
            'ACTIVE',
            COALESCE(NULLIF(btrim(p_notes), ''), 'Global oldest-first advance allocation'),
            CASE WHEN p_idempotency_prefix IS NOT NULL THEN p_idempotency_prefix || ':' || v_row.target_module || ':' || v_row.record_id::text ELSE NULL END,
            auth.uid()
        )
        RETURNING * INTO v_alloc_rec;

        v_allocs := v_allocs || to_jsonb(v_alloc_rec);
        v_total_alloc := ROUND((v_total_alloc + v_apply)::numeric, 2);
        v_rem := ROUND(GREATEST(0, v_rem - v_apply)::numeric, 2);
    END LOOP;

    RETURN jsonb_build_object(
        'allocated_total', v_total_alloc,
        'invoice_allocated', v_inv_alloc,
        'cart_allocated', v_cart_alloc,
        'allocations', v_allocs,
        'updated_invoice_ids', to_jsonb(v_inv_ids),
        'updated_cart_ids', to_jsonb(v_cart_ids)
    );
END;
$$;

-- ==============================================================================
-- ATOMIC GLOBAL RECEIVE & ALLOCATE RPC
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.global_receive_and_allocate_advance(
    p_client_id TEXT,
    p_client_name TEXT,
    p_amount NUMERIC,
    p_advance_date DATE DEFAULT CURRENT_DATE,
    p_payment_mode TEXT DEFAULT 'UPI',
    p_reference_no TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_source_module TEXT DEFAULT 'MANUAL',
    p_source_batch_id UUID DEFAULT NULL,
    p_source_record_id TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL,
    p_auto_allocate BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean_id TEXT := public.preserve_client_id(p_client_id);
    v_norm_id TEXT := public.normalize_client_id(p_client_id);
    v_amt NUMERIC(14, 2) := ROUND(COALESCE(p_amount, 0)::numeric, 2);
    v_adv_date DATE := COALESCE(p_advance_date, CURRENT_DATE);
    v_clean_ref TEXT := NULLIF(btrim(COALESCE(p_reference_no, '')), '');
    v_idem TEXT := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
    v_fp TEXT := NULL;
    v_existing public.client_advance_transactions%ROWTYPE;
    v_id_check JSONB;
    v_review_req BOOLEAN;
    v_txn public.client_advance_transactions%ROWTYPE;
    v_alloc_result JSONB := jsonb_build_object('allocated_total', 0, 'invoice_allocated', 0, 'cart_allocated', 0, 'allocations', '[]'::jsonb);
    v_alloc_total NUMERIC(14, 2) := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF v_amt <= 0 THEN
        RAISE EXCEPTION 'Advance amount must be greater than zero';
    END IF;

    -- Acquire deterministic per-client advisory transaction lock
    PERFORM pg_advisory_xact_lock(hashtext('adv_' || COALESCE(NULLIF(v_norm_id, ''), '__NO_ID__')));

    -- 1. Idempotency check
    IF v_idem IS NOT NULL THEN
        SELECT * INTO v_existing FROM public.client_advance_transactions WHERE idempotency_key = v_idem LIMIT 1;
        IF FOUND THEN
            INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
            VALUES (v_existing.id, v_existing.client_id, 'DUPLICATE_BLOCKED', jsonb_build_object('reason', 'IDEMPOTENCY_KEY', 'idempotency_key', v_idem), auth.uid());
            RETURN jsonb_build_object(
                'duplicate', TRUE,
                'duplicate_reason', 'Duplicate submission blocked by idempotency key',
                'review_required', v_existing.review_status = 'NEEDS_REVIEW',
                'transaction', to_jsonb(v_existing),
                'allocations', '[]'::jsonb
            );
        END IF;
    END IF;

    -- 2. Verified Reference duplicate check (never false-blocks distinct advances of same amount without identical reference)
    IF v_clean_ref IS NOT NULL THEN
        v_fp := COALESCE(NULLIF(v_norm_id, ''), 'NO_ID') || '|REF:' || upper(v_clean_ref) || '|' || v_adv_date::text || '|' || to_char(v_amt, 'FM999999999990.00');
        SELECT * INTO v_existing FROM public.client_advance_transactions WHERE dedupe_fingerprint = v_fp LIMIT 1;
        IF FOUND THEN
            INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
            VALUES (v_existing.id, v_existing.client_id, 'DUPLICATE_BLOCKED', jsonb_build_object('reason', 'DUPLICATE_REFERENCE', 'reference_no', v_clean_ref), auth.uid());
            RETURN jsonb_build_object(
                'duplicate', TRUE,
                'duplicate_reason', 'Duplicate advance reference ' || v_clean_ref || ' already recorded for this client',
                'review_required', v_existing.review_status = 'NEEDS_REVIEW',
                'transaction', to_jsonb(v_existing),
                'allocations', '[]'::jsonb
            );
        END IF;
    END IF;

    -- 3. Client ID validation & Ambiguity detection
    v_id_check := public.detect_client_id_ambiguity(v_clean_id, p_client_name);
    v_review_req := (v_id_check->>'review_required')::BOOLEAN;

    INSERT INTO public.client_advance_transactions (
        client_id, client_name, amount_received, allocated_amount, available_amount,
        advance_date, payment_mode, reference_no, notes, source_module,
        source_import_batch_id, source_record_id, idempotency_key, dedupe_fingerprint,
        review_status, review_reason, created_by
    )
    VALUES (
        v_clean_id,
        v_id_check->>'resolved_name',
        v_amt,
        0.00,
        v_amt,
        v_adv_date,
        COALESCE(NULLIF(btrim(p_payment_mode), ''), 'UPI'),
        v_clean_ref,
        NULLIF(btrim(COALESCE(p_notes, '')), ''),
        COALESCE(NULLIF(btrim(p_source_module), ''), 'MANUAL'),
        p_source_batch_id,
        p_source_record_id,
        v_idem,
        v_fp,
        CASE WHEN v_review_req THEN 'NEEDS_REVIEW' ELSE 'CLEAR' END,
        CASE
            WHEN v_id_check->>'review_reason' = 'MISSING_OR_INVALID_CLIENT_ID' THEN 'Missing or invalid Client ID'
            WHEN v_id_check->>'review_reason' = 'AMBIGUOUS_CLIENT_ID' THEN 'Ambiguous Client ID conflicting names: ' || (v_id_check->>'conflicting_names')
            ELSE NULL
        END,
        auth.uid()
    )
    RETURNING * INTO v_txn;

    IF v_review_req THEN
        INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
        VALUES (v_txn.id, v_clean_id, 'FLAGGED_FOR_REVIEW', v_id_check, auth.uid());

        RETURN jsonb_build_object(
            'duplicate', FALSE,
            'review_required', TRUE,
            'review_reason', v_id_check->>'review_reason',
            'transaction', to_jsonb(v_txn),
            'allocations', '[]'::jsonb
        );
    END IF;

    -- 4. Auto-allocate oldest first across BOTH modules if enabled
    IF COALESCE(p_auto_allocate, TRUE) THEN
        v_alloc_result := public._internal_allocate_client_advance(
            v_txn.id,
            v_clean_id,
            v_amt,
            v_adv_date,
            p_notes,
            v_idem
        );
        v_alloc_total := COALESCE((v_alloc_result->>'allocated_total')::NUMERIC(14,2), 0);

        IF v_alloc_total > 0 THEN
            UPDATE public.client_advance_transactions
            SET allocated_amount = v_alloc_total,
                available_amount = ROUND((amount_received - v_alloc_total)::numeric, 2),
                updated_at = NOW()
            WHERE id = v_txn.id
            RETURNING * INTO v_txn;
        END IF;
    END IF;

    INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
    VALUES (
        v_txn.id,
        v_clean_id,
        CASE WHEN v_alloc_total > 0 THEN 'ALLOCATED' ELSE 'ADVANCE_RECEIVED' END,
        jsonb_build_object(
            'amount_received', v_amt,
            'allocated_total', v_alloc_total,
            'invoice_allocated', v_alloc_result->'invoice_allocated',
            'cart_allocated', v_alloc_result->'cart_allocated',
            'available_amount', v_txn.available_amount,
            'source_module', v_txn.source_module
        ),
        auth.uid()
    );

    RETURN jsonb_build_object(
        'duplicate', FALSE,
        'review_required', FALSE,
        'transaction', to_jsonb(v_txn),
        'allocations', v_alloc_result->'allocations',
        'invoice_allocated', v_alloc_result->'invoice_allocated',
        'cart_allocated', v_alloc_result->'cart_allocated'
    );
END;
$$;

-- ==============================================================================
-- ATOMIC ALLOCATE EXISTING AVAILABLE ADVANCE CREDIT (FOR FUTURE OR REMAINING DUES)
-- ==============================================================================

DROP FUNCTION IF EXISTS public.global_allocate_existing_advance(UUID, NUMERIC, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.global_allocate_existing_advance(
    p_transaction_id UUID,
    p_max_amount NUMERIC DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_target_allocations JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_txn public.client_advance_transactions%ROWTYPE;
    v_budget NUMERIC(14, 2);
    v_alloc_result JSONB;
    v_alloc_now NUMERIC(14, 2);
    v_idem TEXT := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT * INTO v_txn FROM public.client_advance_transactions WHERE id = p_transaction_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Advance transaction not found';
    END IF;

    IF v_txn.review_status IN ('NEEDS_REVIEW', 'REJECTED') THEN
        RAISE EXCEPTION 'Advance transaction requires manual review resolution before allocation';
    END IF;
    IF v_txn.available_amount <= 0 THEN
        RAISE EXCEPTION 'No available advance credit remaining on this transaction';
    END IF;

    IF v_idem IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.client_advance_allocations
        WHERE advance_transaction_id = p_transaction_id
          AND idempotency_key LIKE v_idem || ':%'
    ) THEN
        RETURN jsonb_build_object(
            'duplicate', TRUE,
            'transaction', to_jsonb(v_txn),
            'allocated_total', 0,
            'allocations', '[]'::jsonb
        );
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('adv_' || public.normalize_client_id(v_txn.client_id)));

    v_budget := CASE
        WHEN p_max_amount IS NOT NULL AND p_max_amount > 0 THEN ROUND(LEAST(v_txn.available_amount, p_max_amount)::numeric, 2)
        ELSE v_txn.available_amount
    END;

    v_alloc_result := public._internal_allocate_client_advance(
        v_txn.id,
        v_txn.client_id,
        v_budget,
        CURRENT_DATE,
        p_notes,
        v_idem,
        p_target_allocations
    );

    v_alloc_now := COALESCE((v_alloc_result->>'allocated_total')::NUMERIC(14,2), 0);

    IF v_alloc_now > 0 THEN
        UPDATE public.client_advance_transactions
        SET allocated_amount = ROUND((allocated_amount + v_alloc_now)::numeric, 2),
            available_amount = ROUND((amount_received - (allocated_amount + v_alloc_now))::numeric, 2),
            updated_at = NOW()
        WHERE id = v_txn.id
        RETURNING * INTO v_txn;

        INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
        VALUES (
            v_txn.id,
            v_txn.client_id,
            'ALLOCATED',
            jsonb_build_object(
                'allocated_now', v_alloc_now,
                'invoice_allocated', v_alloc_result->'invoice_allocated',
                'cart_allocated', v_alloc_result->'cart_allocated',
                'remaining_available', v_txn.available_amount,
                'mode', CASE WHEN p_target_allocations IS NOT NULL AND jsonb_array_length(p_target_allocations) > 0 THEN 'MANUAL' ELSE 'AUTO_OLDEST_FIRST' END
            ),
            auth.uid()
        );
    END IF;

    RETURN jsonb_build_object(
        'transaction', to_jsonb(v_txn),
        'allocated_total', v_alloc_now,
        'allocations', v_alloc_result->'allocations'
    );
END;
$$;

-- ==============================================================================
-- ATOMIC REVERSAL OF AN ACTIVE GLOBAL ADVANCE ALLOCATION
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.global_reverse_advance_allocation(
    p_allocation_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_alloc public.client_advance_allocations%ROWTYPE;
    v_txn public.client_advance_transactions%ROWTYPE;
    v_inv public.invoices%ROWTYPE;
    v_cart public.cart_due_records%ROWTYPE;
    v_prev_bal NUMERIC(14, 2);
    v_next_bal NUMERIC(14, 2);
    v_next_paid NUMERIC(14, 2);
    v_clean_reason TEXT := COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'Manual reversal by authorized user');
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT * INTO v_alloc
    FROM public.client_advance_allocations
    WHERE id = p_allocation_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Allocation record not found';
    END IF;

    IF COALESCE(v_alloc.status, 'ACTIVE') = 'REVERSED' THEN
        RAISE EXCEPTION 'Allocation has already been reversed';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('adv_' || public.normalize_client_id(v_alloc.client_id)));

    SELECT * INTO v_txn
    FROM public.client_advance_transactions
    WHERE id = v_alloc.advance_transaction_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Parent advance transaction not found';
    END IF;

    IF v_alloc.target_module = 'INVOICE_DUES' THEN
        SELECT * INTO v_inv FROM public.invoices WHERE id = v_alloc.target_record_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Target invoice % no longer exists', v_alloc.target_record_id;
        END IF;

        v_prev_bal := COALESCE(v_inv.balance, 0)::numeric(14,2);
        v_next_bal := ROUND((v_prev_bal + v_alloc.allocated_amount)::numeric, 2);

        UPDATE public.invoices
        SET balance = v_next_bal,
            advance_allocated = ROUND(GREATEST(0, COALESCE(advance_allocated, 0) - v_alloc.allocated_amount)::numeric, 2),
            status = CASE
                WHEN v_next_bal = 0 THEN 'Paid'
                WHEN v_next_bal >= COALESCE(amount, v_next_bal) THEN 'Unpaid'
                ELSE 'Partial'
            END,
            updated_at = NOW()
        WHERE id = v_inv.id;
    ELSE
        SELECT * INTO v_cart FROM public.cart_due_records WHERE id = v_alloc.target_record_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Target Cart Due record % no longer exists', v_alloc.target_record_id;
        END IF;

        v_prev_bal := COALESCE(v_cart.remaining_amount, 0)::numeric(14,2);
        v_next_bal := ROUND((v_prev_bal + v_alloc.allocated_amount)::numeric, 2);
        v_next_paid := ROUND(GREATEST(0, COALESCE(v_cart.paid_amount, 0) - v_alloc.allocated_amount)::numeric, 2);

        UPDATE public.cart_due_records
        SET paid_amount = v_next_paid,
            remaining_amount = v_next_bal,
            advance_allocated = ROUND(GREATEST(0, COALESCE(advance_allocated, 0) - v_alloc.allocated_amount)::numeric, 2),
            status = CASE
                WHEN v_next_bal = 0 THEN 'Paid'
                WHEN v_next_paid = 0 THEN 'Unpaid'
                ELSE 'Partial'
            END,
            updated_at = NOW()
        WHERE id = v_cart.id;
    END IF;

    UPDATE public.client_advance_allocations
    SET status = 'REVERSED',
        reversed_at = NOW(),
        reversed_by = auth.uid(),
        reversal_reason = v_clean_reason
    WHERE id = v_alloc.id
    RETURNING * INTO v_alloc;

    UPDATE public.client_advance_transactions
    SET allocated_amount = ROUND(GREATEST(0, allocated_amount - v_alloc.allocated_amount)::numeric, 2),
        available_amount = ROUND((amount_received - GREATEST(0, allocated_amount - v_alloc.allocated_amount))::numeric, 2),
        updated_at = NOW()
    WHERE id = v_txn.id
    RETURNING * INTO v_txn;

    INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
    VALUES (
        v_txn.id,
        v_alloc.client_id,
        'ALLOCATION_REVERSED',
        jsonb_build_object(
            'allocation_id', v_alloc.id,
            'target_module', v_alloc.target_module,
            'target_record_id', v_alloc.target_record_id,
            'target_record_ref', v_alloc.target_record_ref,
            'reversed_amount', v_alloc.allocated_amount,
            'before_record_balance', v_prev_bal,
            'after_record_balance', v_next_bal,
            'after_available_credit', v_txn.available_amount,
            'reason', v_clean_reason
        ),
        auth.uid()
    );

    RETURN jsonb_build_object(
        'allocation', to_jsonb(v_alloc),
        'transaction', to_jsonb(v_txn)
    );
END;
$$;

-- ==============================================================================
-- RESOLVE FLAGGED CLIENT ID / AMBIGUITY MANUAL REVIEW RPC
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.global_resolve_advance_review(
    p_transaction_id UUID,
    p_resolved_client_id TEXT,
    p_action TEXT, -- 'APPROVE' | 'REJECT'
    p_auto_allocate BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_txn public.client_advance_transactions%ROWTYPE;
    v_clean_id TEXT := public.preserve_client_id(p_resolved_client_id);
    v_alloc_result JSONB := jsonb_build_object('allocated_total', 0, 'allocations', '[]'::jsonb);
    v_alloc_now NUMERIC(14, 2) := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT * INTO v_txn FROM public.client_advance_transactions WHERE id = p_transaction_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Advance transaction not found';
    END IF;
    IF v_txn.review_status <> 'NEEDS_REVIEW' THEN
        RAISE EXCEPTION 'Only NEEDS_REVIEW transactions can be resolved here';
    END IF;

    IF upper(btrim(p_action)) = 'REJECT' THEN
        UPDATE public.client_advance_transactions
        SET review_status = 'REJECTED',
            reviewed_by = auth.uid(),
            reviewed_at = NOW(),
            updated_at = NOW()
        WHERE id = p_transaction_id
        RETURNING * INTO v_txn;

        INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
        VALUES (v_txn.id, v_txn.client_id, 'REVIEW_RESOLVED', jsonb_build_object('action', 'REJECTED'), auth.uid());

        RETURN jsonb_build_object('transaction', to_jsonb(v_txn), 'allocations', '[]'::jsonb);
    END IF;

    IF NOT public.is_valid_client_id(v_clean_id) THEN
        RAISE EXCEPTION 'A valid Client ID is required to approve this advance';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('adv_' || public.normalize_client_id(v_clean_id)));

    UPDATE public.client_advance_transactions
    SET client_id = v_clean_id,
        review_status = 'APPROVED',
        reviewed_by = auth.uid(),
        reviewed_at = NOW(),
        updated_at = NOW()
    WHERE id = p_transaction_id
    RETURNING * INTO v_txn;

    IF COALESCE(p_auto_allocate, TRUE) AND v_txn.available_amount > 0 THEN
        v_alloc_result := public._internal_allocate_client_advance(
            v_txn.id,
            v_clean_id,
            v_txn.available_amount,
            CURRENT_DATE,
            'Allocated after manual Client ID review verification',
            'review:' || v_txn.id::text
        );
        v_alloc_now := COALESCE((v_alloc_result->>'allocated_total')::NUMERIC(14,2), 0);
        IF v_alloc_now > 0 THEN
            UPDATE public.client_advance_transactions
            SET allocated_amount = ROUND((allocated_amount + v_alloc_now)::numeric, 2),
                available_amount = ROUND((amount_received - (allocated_amount + v_alloc_now))::numeric, 2),
                updated_at = NOW()
            WHERE id = v_txn.id
            RETURNING * INTO v_txn;
        END IF;
    END IF;

    INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
    VALUES (
        v_txn.id,
        v_clean_id,
        'REVIEW_RESOLVED',
        jsonb_build_object('action', 'APPROVED', 'resolved_client_id', v_clean_id, 'allocated_now', v_alloc_now),
        auth.uid()
    );

    RETURN jsonb_build_object(
        'transaction', to_jsonb(v_txn),
        'allocations', v_alloc_result->'allocations'
    );
END;
$$;

-- ==============================================================================
-- LEGACY CART DUE ADVANCE RECONCILIATION (SAFE ONE-TIME BRIDGE WITHOUT DOUBLE COUNT)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.reconcile_legacy_advances_to_central_ledger()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_leg RECORD;
    v_idem TEXT;
    v_txn_id UUID;
    v_migrated INT := 0;
    v_skipped INT := 0;
    v_total_amt NUMERIC(14, 2) := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    FOR v_leg IN (
        SELECT * FROM public.cart_due_advance_credits WHERE available_credit > 0 ORDER BY created_at ASC
    )
    LOOP
        v_idem := 'legacy_cart_adv:' || v_leg.id::text;
        IF EXISTS (SELECT 1 FROM public.client_advance_transactions WHERE idempotency_key = v_idem) THEN
            v_skipped := v_skipped + 1;
            CONTINUE;
        END IF;

        INSERT INTO public.client_advance_transactions (
            client_id, client_name, amount_received, allocated_amount, available_amount,
            advance_date, payment_mode, notes, source_module, source_record_id,
            idempotency_key, review_status, created_by
        )
        VALUES (
            public.preserve_client_id(v_leg.client_id),
            v_leg.client_name,
            ROUND(v_leg.available_credit::numeric, 2),
            0.00,
            ROUND(v_leg.available_credit::numeric, 2),
            v_leg.created_at::date,
            'Legacy Credit',
            'Reconciled unused balance from legacy Cart Due Advance Credits without re-counting prior allocations',
            'LEGACY_MIGRATION',
            v_leg.id::text,
            v_idem,
            CASE WHEN public.is_valid_client_id(v_leg.client_id) THEN 'CLEAR' ELSE 'NEEDS_REVIEW' END,
            auth.uid()
        )
        RETURNING id INTO v_txn_id;

        -- Zero legacy available pool after safe migration so balances are never double-counted
        UPDATE public.cart_due_advance_credits
        SET used_credit = total_credit,
            available_credit = 0.00,
            updated_at = NOW()
        WHERE id = v_leg.id;

        INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
        VALUES (
            v_txn_id,
            v_leg.client_id,
            'LEGACY_MIGRATED',
            jsonb_build_object('legacy_credit_id', v_leg.id, 'migrated_available_credit', v_leg.available_credit),
            auth.uid()
        );

        v_migrated := v_migrated + 1;
        v_total_amt := ROUND((v_total_amt + v_leg.available_credit)::numeric, 2);
    END LOOP;

    RETURN jsonb_build_object(
        'migrated_count', v_migrated,
        'skipped_count', v_skipped,
        'migrated_amount', v_total_amt
    );
END;
$$;

-- ==============================================================================
-- UPGRADED CART DUE PAYMENT RPC: ROUTES EXCESS TO CENTRAL GLOBAL ADVANCE LEDGER
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.cart_due_record_payment(
    p_record_id UUID,
    p_amount NUMERIC,
    p_payment_method TEXT,
    p_reference_no TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rec public.cart_due_records%ROWTYPE;
    v_existing_payment public.cart_due_payments%ROWTYPE;
    v_new_payment public.cart_due_payments%ROWTYPE;
    v_amount_to_due NUMERIC(14, 2);
    v_excess NUMERIC(14, 2);
    v_is_excess BOOLEAN;
    v_next_paid NUMERIC(14, 2);
    v_next_remaining NUMERIC(14, 2);
    v_next_status TEXT;
    v_clean_client_id TEXT;
    v_global_res JSONB := NULL;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'Payment amount must be greater than zero';
    END IF;

    IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
        SELECT * INTO v_existing_payment
        FROM public.cart_due_payments
        WHERE idempotency_key = trim(p_idempotency_key)
        LIMIT 1;

        IF FOUND THEN
            SELECT * INTO v_rec FROM public.cart_due_records WHERE id = p_record_id;
            RETURN jsonb_build_object(
                'duplicate', TRUE,
                'record', to_jsonb(v_rec),
                'payment', to_jsonb(v_existing_payment),
                'advance_credit', NULL,
                'is_excess', v_existing_payment.is_advance_excess,
                'excess_amount', 0
            );
        END IF;
    END IF;

    SELECT * INTO v_rec
    FROM public.cart_due_records
    WHERE id = p_record_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Cart Due record not found';
    END IF;

    v_clean_client_id := public.preserve_client_id(v_rec.client_id);
    IF public.is_valid_client_id(v_clean_client_id) THEN
        PERFORM pg_advisory_xact_lock(hashtext('adv_' || public.normalize_client_id(v_clean_client_id)));
    END IF;

    v_amount_to_due := LEAST(ROUND(p_amount::numeric, 2), v_rec.remaining_amount);
    v_excess := GREATEST(0, ROUND((p_amount - v_rec.remaining_amount)::numeric, 2));
    v_is_excess := v_excess > 0;
    v_next_paid := ROUND((v_rec.paid_amount + v_amount_to_due)::numeric, 2);
    v_next_remaining := ROUND(GREATEST(0, v_rec.remaining_amount - v_amount_to_due)::numeric, 2);
    v_next_status := CASE WHEN v_next_remaining = 0 THEN 'Paid' ELSE 'Partial' END;

    UPDATE public.cart_due_records
    SET paid_amount = v_next_paid,
        remaining_amount = v_next_remaining,
        status = v_next_status,
        updated_at = NOW()
    WHERE id = p_record_id
    RETURNING * INTO v_rec;

    INSERT INTO public.cart_due_payments (
        record_id, client_id, client_name, amount, payment_date,
        payment_method, reference_no, notes, is_advance_excess, idempotency_key, recorded_by
    )
    VALUES (
        p_record_id::text, v_rec.client_id, v_rec.client_name, ROUND(p_amount::numeric, 2), CURRENT_DATE,
        COALESCE(NULLIF(trim(p_payment_method), ''), 'Cash'), p_reference_no, p_notes, v_is_excess, NULLIF(trim(p_idempotency_key), ''), auth.uid()
    )
    RETURNING * INTO v_new_payment;

    IF v_is_excess THEN
        -- Route excess into the unified Global Client Advance Ledger and allocate oldest-first across Invoice Dues & Cart Due
        v_global_res := public.global_receive_and_allocate_advance(
            v_clean_client_id,
            v_rec.client_name,
            v_excess,
            CURRENT_DATE,
            COALESCE(NULLIF(trim(p_payment_method), ''), 'UPI'),
            CASE WHEN p_reference_no IS NOT NULL AND length(trim(p_reference_no)) > 0 THEN trim(p_reference_no) || '-EXCESS' ELSE NULL END,
            COALESCE(NULLIF(trim(p_notes), ''), 'Excess payment from Cart Due record #' || COALESCE(v_rec.sr_no, v_rec.id::text)),
            'PAYMENT_EXCESS',
            NULL,
            p_record_id::text,
            CASE WHEN p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN 'excess:' || trim(p_idempotency_key) ELSE NULL END,
            TRUE
        );
    END IF;

    RETURN jsonb_build_object(
        'duplicate', FALSE,
        'record', to_jsonb(v_rec),
        'payment', to_jsonb(v_new_payment),
        'advance_credit', NULL,
        'global_advance', v_global_res,
        'is_excess', v_is_excess,
        'excess_amount', v_excess
    );
END;
$$;

-- ==============================================================================
-- SAFE RECOVERY RPC: REPROCESS EXISTING UNALLOCATED CLEAR/APPROVED ADVANCES
-- Never creates duplicate advance transactions; runs missing allocation step only
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.global_reprocess_unallocated_advances()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_txn public.client_advance_transactions%ROWTYPE;
    v_alloc_result JSONB;
    v_alloc_now NUMERIC(14, 2);
    v_processed INT := 0;
    v_total_allocated NUMERIC(14, 2) := 0;
    v_details JSONB := '[]'::jsonb;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    FOR v_txn IN (
        SELECT t.*
        FROM public.client_advance_transactions t
        WHERE t.review_status IN ('CLEAR', 'APPROVED')
          AND t.available_amount > 0
          AND public.is_valid_client_id(t.client_id)
        ORDER BY t.advance_date ASC, t.created_at ASC
    )
    LOOP
        PERFORM pg_advisory_xact_lock(hashtext('adv_' || public.normalize_client_id(v_txn.client_id)));

        -- Re-read locked row
        SELECT * INTO v_txn FROM public.client_advance_transactions WHERE id = v_txn.id FOR UPDATE;
        CONTINUE WHEN NOT FOUND OR v_txn.available_amount <= 0;

        v_alloc_result := public._internal_allocate_client_advance(
            v_txn.id,
            v_txn.client_id,
            v_txn.available_amount,
            CURRENT_DATE,
            'Reprocessed unallocated advance oldest-first across Invoice Dues & Cart Due',
            'reprocess:' || v_txn.id::text || ':' || to_char(NOW(), 'YYYYMMDDHH24MISSMS'),
            NULL
        );

        v_alloc_now := COALESCE((v_alloc_result->>'allocated_total')::NUMERIC(14,2), 0);

        IF v_alloc_now > 0 THEN
            UPDATE public.client_advance_transactions
            SET allocated_amount = ROUND((allocated_amount + v_alloc_now)::numeric, 2),
                available_amount = ROUND((amount_received - (allocated_amount + v_alloc_now))::numeric, 2),
                updated_at = NOW()
            WHERE id = v_txn.id
            RETURNING * INTO v_txn;

            INSERT INTO public.client_advance_audit_logs (advance_transaction_id, client_id, event_type, details, actor_id)
            VALUES (
                v_txn.id,
                v_txn.client_id,
                'ALLOCATED',
                jsonb_build_object(
                    'reprocessed', TRUE,
                    'allocated_now', v_alloc_now,
                    'invoice_allocated', v_alloc_result->'invoice_allocated',
                    'cart_allocated', v_alloc_result->'cart_allocated',
                    'remaining_available', v_txn.available_amount
                ),
                auth.uid()
            );

            v_processed := v_processed + 1;
            v_total_allocated := ROUND((v_total_allocated + v_alloc_now)::numeric, 2);
            v_details := v_details || jsonb_build_object(
                'transaction_id', v_txn.id,
                'client_id', v_txn.client_id,
                'allocated_now', v_alloc_now,
                'invoice_allocated', v_alloc_result->'invoice_allocated',
                'cart_allocated', v_alloc_result->'cart_allocated',
                'remaining_available', v_txn.available_amount
            );
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'processed_count', v_processed,
        'total_allocated', v_total_allocated,
        'details', v_details
    );
END;
$$;

-- Restrict PUBLIC execute and grant only to authenticated users
REVOKE ALL ON FUNCTION public.detect_client_id_ambiguity(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.global_preview_client_advance(TEXT, NUMERIC, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._internal_allocate_client_advance(UUID, TEXT, NUMERIC, DATE, TEXT, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.global_receive_and_allocate_advance(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.global_allocate_existing_advance(UUID, NUMERIC, TEXT, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.global_reverse_advance_allocation(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.global_resolve_advance_review(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.global_reprocess_unallocated_advances() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reconcile_legacy_advances_to_central_ledger() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cart_due_record_payment(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.detect_client_id_ambiguity(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.global_preview_client_advance(TEXT, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.global_receive_and_allocate_advance(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.global_allocate_existing_advance(UUID, NUMERIC, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.global_reverse_advance_allocation(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.global_resolve_advance_review(UUID, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.global_reprocess_unallocated_advances() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_legacy_advances_to_central_ledger() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cart_due_record_payment(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT) TO authenticated;
`;

export const SUPABASE_MIGRATION_SQL =
  BASE_SUPABASE_MIGRATION_SQL + '\n' + CART_DUE_SQL_MIGRATION + '\n' + GLOBAL_ADVANCE_SQL_MIGRATION;

