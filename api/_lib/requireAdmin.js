import { getSupabaseAdmin } from './supabaseAdmin.js';

/** Returns the signed-in admin's user id, or null. Supabase verifies the token; the database decides who is an admin. */
export async function adminFromRequest(req, db = getSupabaseAdmin()) {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    if (!token) return null;
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user) return null;
    const { data: row, error: listError } = await db
        .from('admin_users').select('user_id').eq('user_id', data.user.id).maybeSingle();
    if (listError) throw listError;
    return row ? row.user_id : null;
}
