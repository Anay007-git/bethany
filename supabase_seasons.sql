-- SEASONS AND PRICES
-- Lets you choose peak and normal dates in the admin area. Run once in the Supabase
-- SQL Editor, after supabase_admin_auth_1_prepare.sql. Safe to run twice.

DO $$
BEGIN
    IF to_regclass('public.season_periods') IS NULL THEN
        CREATE TABLE public.season_periods (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            kind TEXT NOT NULL CHECK (kind IN ('peak', 'normal')),
            name TEXT NOT NULL DEFAULT '' CHECK (length(name) <= 80),
            starts_on DATE NOT NULL,
            ends_on DATE NOT NULL,
            every_year BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
            CHECK (ends_on >= starts_on)
        );
        -- Start with the dates the website already uses, so no price changes today
        INSERT INTO public.season_periods (kind, name, starts_on, ends_on, every_year)
        VALUES ('peak', 'Main season', '2026-09-16', '2027-06-14', TRUE);
    END IF;
END $$;

ALTER TABLE public.season_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.season_periods FROM anon, authenticated;
GRANT SELECT ON public.season_periods TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.season_periods TO authenticated;
GRANT ALL ON public.season_periods TO service_role;

DROP POLICY IF EXISTS "Public read seasons" ON public.season_periods;
CREATE POLICY "Public read seasons" ON public.season_periods FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins manage seasons" ON public.season_periods;
CREATE POLICY "Admins manage seasons" ON public.season_periods FOR ALL TO authenticated
    USING (public.is_admin()) WITH CHECK (public.is_admin());

NOTIFY pgrst, 'reload schema';
