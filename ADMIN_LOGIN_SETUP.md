# Turning on the secure admin login

The old login was checked in the browser, and the database let anyone read guest
records. The new one uses Supabase accounts, and the database itself refuses
anyone who is not on the admin list.

**Guest data is not protected until step 6 has run.** Follow the order: each step
keeps the live site working.

1. **Create the admin account.** Supabase dashboard > Authentication > Users >
   Add user. Use a new, strong password, not the old one.
2. **Run `supabase_admin_auth_1_prepare.sql`** in the Supabase SQL editor. It only
   adds things. Then add the account to the admin list:

   ```sql
   INSERT INTO admin_users (user_id)
   SELECT id FROM auth.users WHERE email = 'your-admin-email';
   ```

3. **Set the server variables** in Vercel > Project > Settings > Environment
   Variables. All names are in `.env.example`. Check these in particular, because
   the code used to fall back to values stored in the repository:
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: without them the site
     cannot load rooms.
   - `SUPABASE_SERVICE_ROLE_KEY`: without it, paid bookings are not confirmed and
     calendars are not updated. Supabase > Project Settings > API keys.
   - `SMTP_PASS` or `RESEND_API_KEY`: without one, no emails are sent.
4. **Deploy the website**, then sign in at `/admin` and make one test booking.
5. **Release the updated mobile app.** Staff sign in there with the same email and
   password. Older versions of the app cannot take bookings after step 6.
6. **Run `supabase_admin_auth_2_lockdown.sql`.** Then check that `/admin` still
   shows reservations and that the booking form still shows taken dates.

## Replace the exposed passwords

These were in the public repository and remain in its history, so replace each one
at its provider: the Supabase database password, the PhonePe client secret, the
SMTP password, the Resend API key and the Mailtrap login.

## Adding or removing an admin

Create the user as in step 1 and run the `INSERT` from step 2. To remove someone:

```sql
DELETE FROM admin_users
WHERE user_id = (SELECT id FROM auth.users WHERE email = 'their-email');
```

## Not covered yet

The `subscription_*` tables used by the mobile app's membership feature are still
open to anyone. Members sign in with an emailed code that the app stores itself,
so locking those tables needs that sign-in to be rebuilt first.
