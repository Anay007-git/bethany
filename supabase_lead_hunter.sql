-- LEAD HUNTER: shared leads and the AI agent's hunts.
-- Run once in the Supabase SQL editor, after supabase_admin_auth_1_prepare.sql.
-- Safe to run again. Only people on the admin_users list can see or change leads.

DO $$
BEGIN
    IF to_regprocedure('public.is_admin()') IS NULL THEN
        RAISE EXCEPTION 'Run supabase_admin_auth_1_prepare.sql first.';
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS crm_leads (
    id UUID PRIMARY KEY,
    lead JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lead_hunts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    brief JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'limit', 'stopped', 'failed')),
    saved INTEGER NOT NULL DEFAULT 0,
    message TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
-- steps: what the admin sees. state: the agent's place in the hunt.
-- locked_until: one request at a time moves a hunt on. retry_at: waiting for the free limit to refill.
ALTER TABLE lead_hunts ADD COLUMN IF NOT EXISTS steps JSONB NOT NULL DEFAULT '[]';
ALTER TABLE lead_hunts ADD COLUMN IF NOT EXISTS state JSONB NOT NULL DEFAULT '{}';
ALTER TABLE lead_hunts ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT '2000-01-01';
ALTER TABLE lead_hunts ADD COLUMN IF NOT EXISTS retry_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT '2000-01-01';
-- One hunt at a time, so a double click cannot use the free allowance twice.
CREATE UNIQUE INDEX IF NOT EXISTS lead_hunts_one_running ON lead_hunts ((status)) WHERE status = 'running';

ALTER TABLE crm_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_hunts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON crm_leads, lead_hunts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON crm_leads TO authenticated;
GRANT ALL ON crm_leads, lead_hunts TO service_role;

DROP POLICY IF EXISTS "Admins manage crm_leads" ON crm_leads;
CREATE POLICY "Admins manage crm_leads" ON crm_leads
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
