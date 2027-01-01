import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';

export function buildCalendar(roomId, bookings) {
    const events = bookings
        .filter(b => Array.isArray(b.room_ids) && b.room_ids.some(r => r.id === roomId))
        .map((b, i) => {
            const start = b.check_in.replace(/-/g, '');
            const end = b.check_out.replace(/-/g, '');
            return [
                'BEGIN:VEVENT',
                `DTSTART;VALUE=DATE:${start}`,
                `DTEND;VALUE=DATE:${end}`,
                'SUMMARY:Reserved',
                `UID:${start}-${i}@bethany`,
                'STATUS:CONFIRMED',
                'END:VEVENT'
            ].join('\r\n');
        });
    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Bethany Homestay//Online Calendar//EN',
        'CALSCALE:GREGORIAN',
        `X-WR-CALNAME:Bethany ${roomId}`,
        ...events,
        'END:VCALENDAR'
    ].join('\r\n');
}

/**
 * Rebuilds a room's public calendar file, which Airbnb and others read, from the
 * bookings table. The caller only names the room, so anyone may trigger it.
 */
export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }
    try {
        const roomId = String(req.body?.roomId || '');
        const db = getSupabaseAdmin();
        const { data: room } = await db.from('rooms').select('id').eq('id', roomId).maybeSingle();
        if (!room) return res.status(404).json({ success: false, error: 'Unknown room' });

        const { data: bookings, error } = await db
            .from('bookings').select('check_in, check_out, room_ids').neq('status', 'cancelled');
        if (error) throw error;

        const fileName = `${room.id}.ics`;
        const { error: uploadError } = await db.storage.from('calendars')
            .upload(fileName, Buffer.from(buildCalendar(room.id, bookings)), { upsert: true, contentType: 'text/calendar' });
        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = db.storage.from('calendars').getPublicUrl(fileName);
        return res.status(200).json({ success: true, publicUrl });
    } catch (error) {
        console.error('Calendar sync error:', error);
        return res.status(500).json({ success: false, error: 'Calendar could not be updated' });
    }
}
