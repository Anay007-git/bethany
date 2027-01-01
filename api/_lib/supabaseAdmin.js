import { createClient } from '@supabase/supabase-js';

let client;

/**
 * Supabase client with full database rights. Server only: the key must never
 * have a VITE_ prefix, or it would be built into the public website.
 */
export function getSupabaseAdmin() {
    if (client) return client;
    const url = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_bethany_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.bethany_SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set on the server.');
    }
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    return client;
}
