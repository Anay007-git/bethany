-- ADMIN SIGN-IN, STEP 2 OF 2: LOCK DOWN
-- This is what actually protects guest data. Run it only after the steps in
-- ADMIN_LOGIN_SETUP.md: the new website is live, you have signed in to /admin,
-- and the updated mobile app is released. Older app versions cannot take
-- bookings once this has run.

-- Refuse to run if nobody would be able to get in afterwards.
DO $$
BEGIN
    IF to_regprocedure('public.is_admin()') IS NULL THEN
        RAISE EXCEPTION 'Run supabase_admin_auth_1_prepare.sql first.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.admin_users) THEN
        RAISE EXCEPTION 'Add at least one admin to admin_users first.';
    END IF;
END $$;

-- Remove every rule on these tables except the admin one, whatever it is called.
DO $$
DECLARE
    p RECORD;
    t TEXT;
BEGIN
    FOR p IN
        SELECT tablename, policyname FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('guests', 'bookings', 'payments', 'invoices', 'coupons', 'rooms', 'ota_blocked_dates')
          AND policyname <> 'Admins manage ' || tablename
    LOOP
        RAISE NOTICE 'Removing "%" from %', p.policyname, p.tablename;
        EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
    END LOOP;

    FOREACH t IN ARRAY ARRAY['guests', 'bookings', 'payments', 'invoices', 'coupons', 'rooms', 'ota_blocked_dates'] LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        END IF;
    END LOOP;
END $$;

-- Rooms and blocked dates are shown on the public website: read only.
CREATE POLICY "Public read rooms" ON public.rooms FOR SELECT USING (true);
CREATE POLICY "Public read blocked dates" ON public.ota_blocked_dates FOR SELECT USING (true);

-- Files: public links to calendars, invoices and room photos keep working,
-- because those buckets are public. Only admins can list, add or change files.
DO $$
DECLARE
    p RECORD;
BEGIN
    FOR p IN
        SELECT policyname FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname <> 'Admins manage site files'
          AND (COALESCE(qual, '') || ' ' || COALESCE(with_check, '')) ~ '''(invoices|calendars|room-images)'''
    LOOP
        RAISE NOTICE 'Removing "%" from storage', p.policyname;
        EXECUTE format('DROP POLICY %I ON storage.objects', p.policyname);
    END LOOP;
END $$;
