import { supabase } from './supabase';

/** Talks to the lead-hunting agent on the server. action: start, sync or stop. */
export async function callHunt(action, brief) {
    const { data: { session } } = await supabase.auth.getSession();
    let res;
    try {
        res = await fetch('/api/leads/hunt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
            body: JSON.stringify({ ...brief, action }),
        });
    } catch {
        throw new Error('Could not reach the website server. Check your connection.');
    }
    const body = await res.json().catch(() => null);
    if (!body) throw new Error('The AI agent only runs on the live website, not in a local preview.');
    if (!res.ok) throw new Error(body.error || 'Something went wrong. Please try again.');
    return body.hunt;
}
