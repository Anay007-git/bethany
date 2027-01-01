-- ADMIN SIGN-IN, STEP 1 OF 2: PREPARE
-- Safe to run at any time and safe to run twice. It only adds things, so the
-- website and app that are live today keep working. See ADMIN_LOGIN_SETUP.md.

-- 1. WHO IS AN ADMIN ---------------------------------------------------------
-- Having a Supabase Auth account is not enough: the account must be listed here.
CREATE TABLE IF NOT EXISTS admin_users (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
-- No policies on purpose: the list can only be changed from the Supabase dashboard.
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin_users FROM anon, authenticated;

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid());
$$;

-- 2. WHAT ADMINS MAY DO ------------------------------------------------------
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['guests', 'bookings', 'payments', 'invoices', 'coupons', 'rooms', 'ota_blocked_dates'] LOOP
        IF to_regclass('public.' || t) IS NULL THEN
            RAISE NOTICE 'Table % does not exist, skipped', t;
            CONTINUE;
        END IF;
        EXECUTE format('DROP POLICY IF EXISTS "Admins manage %s" ON public.%I', t, t);
        EXECUTE format(
            'CREATE POLICY "Admins manage %s" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
            t, t);
    END LOOP;
END $$;

DROP POLICY IF EXISTS "Admins manage site files" ON storage.objects;
CREATE POLICY "Admins manage site files" ON storage.objects
    FOR ALL TO authenticated
    USING (bucket_id IN ('invoices', 'calendars', 'room-images') AND public.is_admin())
    WITH CHECK (bucket_id IN ('invoices', 'calendars', 'room-images') AND public.is_admin());

-- 3. WHAT GUESTS MAY DO ------------------------------------------------------
-- Guests stop reading tables directly. Each function returns only what its
-- screen needs.

-- Dates that are taken. No names, no contact details, no booking ids (an id
-- opens a bill).
CREATE OR REPLACE FUNCTION get_availability()
RETURNS TABLE (check_in DATE, check_out DATE, room_ids JSONB, status TEXT, is_subscription BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT b.check_in, b.check_out, b.room_ids, b.status, FALSE
    FROM bookings b
    WHERE b.status IN ('confirmed', 'booked', 'pending')
    UNION ALL
    SELECT s.check_in, s.check_out,
           jsonb_build_array(jsonb_build_object('id', s.room_id, 'name', s.room_id)),
           'confirmed', TRUE
    FROM subscription_bookings s
    WHERE s.status = 'confirmed';
$$;

-- A booking with its guest and invoices. The id is random and unguessable, and
-- is what the bill link carries.
CREATE OR REPLACE FUNCTION get_bill(p_booking_id UUID)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT to_jsonb(b) || jsonb_build_object(
        'guests', (SELECT jsonb_build_object('full_name', g.full_name, 'email', g.email, 'phone', g.phone)
                   FROM guests g WHERE g.id = b.guest_id),
        'invoices', COALESCE((SELECT jsonb_agg(to_jsonb(i)) FROM invoices i WHERE i.booking_id = b.id), '[]'::jsonb)
    )
    FROM bookings b
    WHERE b.id = p_booking_id;
$$;

-- Internal: ids of bookings whose guest has exactly this phone number.
CREATE OR REPLACE FUNCTION booking_ids_for_phone(p_phone TEXT)
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT b.id
    FROM bookings b JOIN guests g ON g.id = b.guest_id
    WHERE length(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g')) >= 10
      AND right(regexp_replace(g.phone, '\D', '', 'g'), 10)
        = right(regexp_replace(p_phone, '\D', '', 'g'), 10);
$$;

-- "Find my bill". Needs the full number; email and phone are not returned.
CREATE OR REPLACE FUNCTION find_bookings_by_phone(p_phone TEXT)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT COALESCE(jsonb_agg(x.j), '[]'::jsonb)
    FROM (
        SELECT jsonb_build_object(
            'id', b.id, 'created_at', b.created_at, 'check_in', b.check_in, 'check_out', b.check_out,
            'room_ids', b.room_ids, 'guests_count', b.guests_count, 'total_price', b.total_price,
            'status', b.status,
            'guests', jsonb_build_object('full_name', g.full_name),
            'invoices', COALESCE((SELECT jsonb_agg(to_jsonb(i)) FROM invoices i WHERE i.booking_id = b.id), '[]'::jsonb)
        ) AS j
        FROM bookings b JOIN guests g ON g.id = b.guest_id
        WHERE b.id IN (SELECT booking_ids_for_phone(p_phone))
        ORDER BY b.created_at DESC
        LIMIT 50
    ) x;
$$;

CREATE OR REPLACE FUNCTION is_returning_guest(p_phone TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM bookings
        WHERE id IN (SELECT booking_ids_for_phone(p_phone))
          AND lower(status) IN ('confirmed', 'booked', 'checked_out', 'completed')
    );
$$;

-- Checks one code at a time, so the full list of codes stays private.
CREATE OR REPLACE FUNCTION validate_coupon(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    c coupons%ROWTYPE;
BEGIN
    SELECT * INTO c FROM coupons WHERE code = upper(trim(p_code)) AND is_active LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid coupon code');
    ELSIF c.expiry_date IS NOT NULL AND c.expiry_date < now() THEN
        RETURN jsonb_build_object('success', false, 'error', 'Coupon has expired');
    ELSIF c.usage_limit IS NOT NULL AND COALESCE(c.usage_count, 0) >= c.usage_limit THEN
        RETURN jsonb_build_object('success', false, 'error', 'Coupon usage limit reached');
    END IF;
    RETURN jsonb_build_object('success', true, 'coupon', jsonb_build_object(
        'id', c.id, 'code', c.code, 'discount_type', c.discount_type, 'discount_value', c.discount_value));
END $$;

-- A guest's booking always starts as 'pending'. Only the payment check on the
-- server, or an admin, can confirm it.
CREATE OR REPLACE FUNCTION create_guest_booking(p JSONB)
RETURNS JSONB
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_in DATE := (p->>'check_in')::DATE;
    v_out DATE := (p->>'check_out')::DATE;
    v_rooms JSONB := p->'room_ids';
    v_taken TEXT;
    v_guest guests%ROWTYPE;
    v_booking bookings%ROWTYPE;
BEGIN
    IF COALESCE(trim(p->>'name'), '') = '' OR COALESCE(trim(p->>'phone'), '') = '' OR COALESCE(trim(p->>'email'), '') = '' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Name, phone and email are required.');
    END IF;
    IF v_in IS NULL OR v_out IS NULL OR v_out <= v_in THEN
        RETURN jsonb_build_object('success', false, 'error', 'Please choose valid check-in and check-out dates.');
    END IF;
    IF v_rooms IS NULL OR jsonb_typeof(v_rooms) <> 'array' OR jsonb_array_length(v_rooms) = 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Please choose a room.');
    END IF;
    IF COALESCE((p->>'total_price')::NUMERIC, 0) <= 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'The booking total is not valid.');
    END IF;

    SELECT r->>'name' INTO v_taken
    FROM jsonb_array_elements(v_rooms) r
    JOIN subscription_bookings s ON s.room_id = r->>'id'
    WHERE s.status = 'confirmed' AND s.check_in < v_out AND s.check_out > v_in
    LIMIT 1;
    IF v_taken IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'error',
            format('Room "%s" is already reserved by a subscription member during the selected dates.', v_taken));
    END IF;

    INSERT INTO guests (full_name, email, phone)
    VALUES (trim(p->>'name'), lower(trim(p->>'email')), trim(p->>'phone'))
    RETURNING * INTO v_guest;

    INSERT INTO bookings (guest_id, room_ids, check_in, check_out, guests_count, total_price,
                          meal_preferences, special_requests, status, source)
    VALUES (v_guest.id, v_rooms, v_in, v_out, GREATEST(1, COALESCE((p->>'guests_count')::INT, 1)),
            (p->>'total_price')::NUMERIC, p->>'meal_preferences', p->>'special_requests', 'pending',
            CASE WHEN p->>'source' = 'mobile_app' THEN 'mobile_app' ELSE 'website' END)
    RETURNING * INTO v_booking;

    IF jsonb_typeof(p->'invoice_items') = 'array' AND jsonb_array_length(p->'invoice_items') > 0 THEN
        INSERT INTO invoices (booking_id, invoice_number, items, total_amount, status)
        VALUES (v_booking.id, 'INV-' || right((extract(epoch FROM clock_timestamp()) * 1000)::BIGINT::TEXT, 6),
                p->'invoice_items', v_booking.total_price, 'issued');
    END IF;

    RETURN jsonb_build_object('success', true,
        'booking', to_jsonb(v_booking) || jsonb_build_object('guests', jsonb_build_object(
            'full_name', v_guest.full_name, 'email', v_guest.email, 'phone', v_guest.phone)),
        'guest', to_jsonb(v_guest));
END $$;

-- 4. WHO MAY CALL THEM -------------------------------------------------------
REVOKE ALL ON FUNCTION booking_ids_for_phone(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION is_admin(), get_availability(), get_bill(UUID), find_bookings_by_phone(TEXT),
    is_returning_guest(TEXT), validate_coupon(TEXT), create_guest_booking(JSONB) TO anon, authenticated;

-- 5. KEEP MEMBER BOOKINGS SAFE -----------------------------------------------
-- This existing function checks the bookings table for clashes. Once that table
-- is private it would see no rows and allow double bookings, so it has to run
-- with the owner's rights.
DO $$
BEGIN
    IF to_regprocedure('public.book_subscription_stay_atomic(uuid,uuid,text,date,date,integer,jsonb,text)') IS NOT NULL THEN
        ALTER FUNCTION public.book_subscription_stay_atomic(uuid, uuid, text, date, date, integer, jsonb, text)
            SECURITY DEFINER SET search_path = public, extensions;
    END IF;
END $$;
