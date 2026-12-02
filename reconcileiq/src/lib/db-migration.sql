-- ReconcileIQ Full Database Schema with RLS
-- Run this in Supabase SQL Editor

-- 1. USERS TABLE (distributors only)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  gstin TEXT NOT NULL UNIQUE,
  phone TEXT,
  whatsapp_number TEXT,
  subscription_status TEXT DEFAULT 'trial',
  subscription_plan TEXT DEFAULT 'starter',
  razorpay_customer_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. INVOICES TABLE
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  status TEXT DEFAULT 'pending', -- pending, parsed, matched, mismatched, error
  vendor_name TEXT,
  vendor_gstin TEXT,
  invoice_number TEXT,
  invoice_date DATE,
  taxable_amount DECIMAL(12,2),
  cgst DECIMAL(12,2),
  sgst DECIMAL(12,2),
  igst DECIMAL(12,2),
  total_amount DECIMAL(12,2),
  hsn_code TEXT,
  period TEXT, -- Format: MMYYYY e.g., "112024"
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. GSTR-2A / GSTR-2B RECORDS TABLE
CREATE TABLE IF NOT EXISTS gstr2a_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period TEXT NOT NULL, -- Format: MMYYYY
  supplier_gstin TEXT NOT NULL,
  supplier_name TEXT,
  invoice_number TEXT NOT NULL,
  invoice_date DATE,
  taxable_value DECIMAL(12,2),
  cgst DECIMAL(12,2),
  sgst DECIMAL(12,2),
  igst DECIMAL(12,2),
  total_value DECIMAL(12,2),
  filing_status TEXT, -- filed, unfiled, pending
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. RECONCILIATION RESULTS TABLE
CREATE TABLE IF NOT EXISTS reconciliation_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  gstr2a_id UUID REFERENCES gstr2a_records(id) ON DELETE SET NULL,
  status TEXT NOT NULL, -- matched, mismatched, missing_in_gstr, duplicate
  itc_eligible DECIMAL(12,2) DEFAULT 0,
  itc_blocked DECIMAL(12,2) DEFAULT 0,
  mismatch_fields JSONB,
  confidence_score INTEGER DEFAULT 0,
  whatsapp_sent BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. NOTIFICATIONS LOG TABLE
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reconciliation_id UUID REFERENCES reconciliation_results(id) ON DELETE CASCADE,
  phone_number TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT DEFAULT 'pending', -- pending, sent, failed
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. SUBSCRIPTIONS TABLE
CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  razorpay_subscription_id TEXT UNIQUE,
  plan TEXT NOT NULL, -- starter, pro, enterprise
  amount INTEGER NOT NULL,
  status TEXT DEFAULT 'active', -- active, paused, cancelled
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- ROW LEVEL SECURITY POLICIES
-- ============================================

-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE gstr2a_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE reconciliation_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

-- ============================================
-- USERS TABLE POLICIES
-- ============================================

-- Allow authenticated user to insert their own profile during registration
DROP POLICY IF EXISTS "allow registration insert" ON users;
CREATE POLICY "allow registration insert" ON users 
  FOR INSERT WITH CHECK (auth.uid() = id);

-- Users can only read/update their own profile
DROP POLICY IF EXISTS "users own data" ON users;
CREATE POLICY "users own data" ON users 
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "users update own" ON users;
CREATE POLICY "users update own" ON users 
  FOR UPDATE USING (auth.uid() = id);

-- ============================================
-- INVOICES TABLE POLICIES
-- ============================================

DROP POLICY IF EXISTS "users own invoices" ON invoices;
CREATE POLICY "users own invoices" ON invoices 
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users insert own invoices" ON invoices;
CREATE POLICY "users insert own invoices" ON invoices 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users update own invoices" ON invoices;
CREATE POLICY "users update own invoices" ON invoices 
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users delete own invoices" ON invoices;
CREATE POLICY "users delete own invoices" ON invoices 
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================
-- GSTR2A RECORDS POLICIES
-- ============================================

DROP POLICY IF EXISTS "users own gstr2a" ON gstr2a_records;
CREATE POLICY "users own gstr2a" ON gstr2a_records 
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users insert gstr2a" ON gstr2a_records;
CREATE POLICY "users insert gstr2a" ON gstr2a_records 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users update gstr2a" ON gstr2a_records;
CREATE POLICY "users update gstr2a" ON gstr2a_records 
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users delete gstr2a" ON gstr2a_records;
CREATE POLICY "users delete gstr2a" ON gstr2a_records 
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================
-- RECONCILIATION RESULTS POLICIES
-- ============================================

DROP POLICY IF EXISTS "users own results" ON reconciliation_results;
CREATE POLICY "users own results" ON reconciliation_results 
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users insert results" ON reconciliation_results;
CREATE POLICY "users insert results" ON reconciliation_results 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users update results" ON reconciliation_results;
CREATE POLICY "users update results" ON reconciliation_results 
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users delete results" ON reconciliation_results;
CREATE POLICY "users delete results" ON reconciliation_results 
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================
-- NOTIFICATIONS POLICIES
-- ============================================

DROP POLICY IF EXISTS "users own notifications" ON notifications;
CREATE POLICY "users own notifications" ON notifications 
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users insert notifications" ON notifications;
CREATE POLICY "users insert notifications" ON notifications 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ============================================
-- SUBSCRIPTIONS POLICIES
-- ============================================

DROP POLICY IF EXISTS "users own subscriptions" ON subscriptions;
CREATE POLICY "users own subscriptions" ON subscriptions 
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users insert subscriptions" ON subscriptions;
CREATE POLICY "users insert subscriptions" ON subscriptions 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users update subscriptions" ON subscriptions;
CREATE POLICY "users update subscriptions" ON subscriptions 
  FOR UPDATE USING (auth.uid() = user_id);

-- ============================================
-- INDEXES FOR PERFORMANCE
-- ============================================

CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_period ON invoices(period);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_gstr2a_user_period ON gstr2a_records(user_id, period);
CREATE INDEX IF NOT EXISTS idx_results_user_status ON reconciliation_results(user_id, status);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);

-- ============================================
-- STORAGE BUCKET FOR INVOICES
-- ============================================

-- Run this separately in Supabase:
-- 1. Go to Storage in Supabase console
-- 2. Create new bucket named "invoices"
-- 3. Set RLS policy to allow authenticated users

-- ============================================
-- MIGRATION: ADD MISSING COLUMNS
-- ============================================

-- Add columns to subscriptions table if they don't exist
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS amount INTEGER DEFAULT 0;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS razorpay_subscription_id TEXT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMPTZ;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Add columns to users table if they don't exist
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_plan TEXT DEFAULT 'starter';
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_status TEXT DEFAULT 'trial';

-- Add columns to gstr2a_records table if they don't exist
ALTER TABLE gstr2a_records ADD COLUMN IF NOT EXISTS itc_availability TEXT;
ALTER TABLE gstr2a_records ADD COLUMN IF NOT EXISTS document_type TEXT DEFAULT 'invoice';
ALTER TABLE gstr2a_records ADD COLUMN IF NOT EXISTS source_sheet TEXT;
ALTER TABLE gstr2a_records ADD COLUMN IF NOT EXISTS cess DECIMAL(12,2) DEFAULT 0;

