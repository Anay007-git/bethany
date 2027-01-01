import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { adminFromRequest } from '../_lib/requireAdmin.js';
import { bookedNights, CalendarError, downloadCalendar } from '../_lib/readCalendar.js';

const must = ({ data, error }) => { if (error) throw error; return data; };

/** Reads a room's OTA calendar (Goibibo, Airbnb, Booking.com) and blocks every booked night. Admins only. */
export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
    try {
        const db = getSupabaseAdmin();
        if (!await adminFromRequest(req, db)) return res.status(401).json({ error: 'Please sign in to the admin area again.' });
        const room = must(await db.from('rooms').select('id, ical_import_url').eq('id', String(req.body?.roomId || '')).maybeSingle());
        if (!room) return res.status(404).json({ error: 'That room was not found.' });
        if (!room.ical_import_url) return res.status(400).json({ error: 'Paste the calendar link and save it first.' });

        // Nothing is changed unless a real calendar came back
        const nights = bookedNights(await downloadCalendar(room.ical_import_url));

        // New nights go in before old ones come out, so a booked night is never open in between.
        // Dates blocked by hand have another source and stay as they are.
        if (nights.length) {
            must(await db.from('ota_blocked_dates').upsert(
                nights.map((night) => ({ room_id: room.id, blocked_date: night, source: 'ical' })),
                { onConflict: 'room_id,blocked_date', ignoreDuplicates: true },
            ));
        }
        const held = must(await db.from('ota_blocked_dates').select('id, blocked_date').eq('room_id', room.id).eq('source', 'ical'));
        const wanted = new Set(nights);
        const old = held.filter((row) => !wanted.has(row.blocked_date)).map((row) => row.id);
        for (let i = 0; i < old.length; i += 100) must(await db.from('ota_blocked_dates').delete().in('id', old.slice(i, i + 100)));
        return res.status(200).json({ nights });
    } catch (err) {
        if (err instanceof CalendarError) return res.status(502).json({ error: err.message });
        console.error('Calendar import error:', err);
        return res.status(500).json({ error: 'The dates could not be saved. Please try again.' });
    }
}
