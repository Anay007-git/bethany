import { supabase } from './supabase';

/** Asks the server to read a room's OTA calendar and block its booked nights. Returns the nights. */
export async function importCalendar(roomId) {
    const { data: { session } } = await supabase.auth.getSession();
    let res;
    try {
        res = await fetch('/api/booking/import-calendar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
            body: JSON.stringify({ roomId }),
        });
    } catch {
        throw new Error('Could not reach the website server. Check your connection.');
    }
    const body = await res.json().catch(() => null);
    if (!body) throw new Error('Calendar sync only runs on the live website, not in a local preview.');
    if (!res.ok) throw new Error(body.error || 'Something went wrong. Please try again.');
    return body.nights;
}
