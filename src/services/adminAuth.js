import { supabase } from './supabase';

/**
 * Admin sign-in. Supabase checks the password and limits repeated attempts; the
 * database decides who is an admin (see supabase_admin_auth_1_prepare.sql).
 * Nothing here is a security boundary: hiding the dashboard is only a courtesy,
 * and every read and write is checked again by the database.
 */
const SETUP_MESSAGE = 'Sign-in could not be checked. If this is a new setup, follow ADMIN_LOGIN_SETUP.md.';

export async function hasAdminSession() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;
    const { data, error } = await supabase.rpc('is_admin');
    if (error) throw new Error(SETUP_MESSAGE);
    return data === true;
}

export async function signInAdmin(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
        if (error.status === 429) throw new Error('Too many attempts. Please wait a few minutes and try again.');
        if (error.status === 400) throw new Error('Email or password is incorrect.');
        throw new Error('Could not reach the sign-in service. Please try again.');
    }
    try {
        if (await hasAdminSession()) return;
    } catch (err) {
        await signOutAdmin();
        throw err;
    }
    await signOutAdmin();
    throw new Error('This account does not have admin access.');
}

export const signOutAdmin = () => supabase.auth.signOut({ scope: 'local' });

/** Calls back when the session ends, including in another tab. */
export function onSignedOut(callback) {
    const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') callback();
    });
    return () => data.subscription.unsubscribe();
}
