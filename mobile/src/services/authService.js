/**
 * Bethany Homestay Mobile - Staff sign-in
 * Supabase checks the password and limits repeated attempts; the database decides
 * who is an admin and checks every read and write. No password lives in the app.
 */

import { supabase } from './SupabaseService';

const isAdmin = async () => {
    const { data, error } = await supabase.rpc('is_admin');
    if (error) throw new Error('Sign-in could not be checked. Please try again.');
    return data === true;
};

export const AuthService = {
    async login(email, password) {
        const { data, error } = await supabase.auth.signInWithPassword({ email: (email || '').trim(), password });
        if (error) {
            if (error.status === 429) return { success: false, error: 'Too many attempts. Please wait a few minutes and try again.' };
            if (error.status === 400) return { success: false, error: 'Email or password is incorrect.' };
            return { success: false, error: 'Could not reach the sign-in service. Please try again.' };
        }
        try {
            if (await isAdmin()) return { success: true, user: data.user };
        } catch (err) {
            await this.logout();
            return { success: false, error: err.message };
        }
        await this.logout();
        return { success: false, error: 'This account does not have admin access.' };
    },

    async validateSession() {
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) return { valid: false, reason: 'No session' };
            return (await isAdmin())
                ? { valid: true, user: session.user }
                : { valid: false, reason: 'Not an admin' };
        } catch {
            return { valid: false, reason: 'Session check failed' };
        }
    },

    async logout() {
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        return !error;
    }
};

export default AuthService;
