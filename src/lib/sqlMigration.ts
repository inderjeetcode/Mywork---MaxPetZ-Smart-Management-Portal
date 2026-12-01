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
-- Safe, repeatable, idempotent SQL migration for all 10 Cart Due tables + RPCs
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

-- Safe additive column migrations for existing Cart Due deployments
ALTER TABLE public.cart_due_import_batches ADD COLUMN IF NOT EXISTS ngo_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.cart_due_import_batches ADD COLUMN IF NOT EXISTS normal_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.cart_due_import_batches ADD COLUMN IF NOT EXISTS unclassified_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.cart_due_records ADD COLUMN IF NOT EXISTS client_type TEXT DEFAULT 'NORMAL';
ALTER TABLE public.cart_due_records ADD COLUMN IF NOT EXISTS ngo_name TEXT;
ALTER TABLE public.cart_due_payments ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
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
CREATE INDEX IF NOT EXISTS idx_cart_due_import_errors_batch ON public.cart_due_import_errors(batch_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_payments_client ON public.cart_due_payments(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_payments_date ON public.cart_due_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_cart_due_advances_client ON public.cart_due_advance_credits(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_allocations_client ON public.cart_due_advance_allocations(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_followups_client ON public.cart_due_followups(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_followups_next_date ON public.cart_due_followups(next_followup_date);
CREATE INDEX IF NOT EXISTS idx_cart_due_followup_notes_followup ON public.cart_due_followup_notes(followup_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_reminders_user ON public.cart_due_reminders(user_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_ngo_client_id ON public.cart_due_ngo_master(client_id);
CREATE INDEX IF NOT EXISTS idx_cart_due_ngo_status ON public.cart_due_ngo_master(status);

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
        payment_method, reference_no, notes, is_advance_excess, idempotency_key
    )
    VALUES (
        p_record_id::text, v_rec.client_id, v_rec.client_name, ROUND(p_amount::numeric, 2), CURRENT_DATE,
        COALESCE(NULLIF(trim(p_payment_method), ''), 'Cash'), p_reference_no, p_notes, v_is_excess, NULLIF(trim(p_idempotency_key), '')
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
        payment_method, notes, is_advance_excess, idempotency_key
    )
    VALUES (
        'advance-credit', v_clean_client_id, v_clean_client_name, ROUND(p_amount::numeric, 2), CURRENT_DATE,
        COALESCE(NULLIF(trim(p_payment_method), ''), 'UPI'),
        COALESCE(NULLIF(trim(p_notes), ''), 'Direct Advance Credit Deposit'),
        TRUE,
        NULLIF(trim(p_idempotency_key), '')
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
        payment_method, notes, is_advance_excess, idempotency_key
    )
    VALUES (
        p_record_id::text, v_rec.client_id, v_rec.client_name, ROUND(p_amount::numeric, 2), CURRENT_DATE,
        'Advance Credit',
        'Allocated from Advance Credit Account #' || substr(v_adv.id::text, 1, 8),
        FALSE,
        CASE WHEN p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN 'alloc:' || trim(p_idempotency_key) ELSE NULL END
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

export const SUPABASE_MIGRATION_SQL = BASE_SUPABASE_MIGRATION_SQL + '\n' + CART_DUE_SQL_MIGRATION;


