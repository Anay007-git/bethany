import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/** A problem worth showing to the admin word for word. */
export class CalendarError extends Error {}

const privateNets = new BlockList();
[['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]
    .forEach(([net, bits]) => privateNets.addSubnet(net, bits, 'ipv4'));
export const isPrivateAddress = (ip) => (isIP(ip) === 4 ? privateNets.check(ip, 'ipv4') : !/^[23]/.test(ip));

/** The link is typed in by hand, so the server must not be led to an internal address. */
async function checkedUrl(link, base) {
    let url;
    try { url = new URL(link, base); } catch { throw new CalendarError('The calendar link is not a valid web address.'); }
    if (url.protocol === 'webcal:') url = new URL(url.href.replace(/^webcal:/, 'https:'));
    if (url.protocol !== 'https:' || url.port || isIP(url.hostname) || url.hostname.startsWith('[')) throw new CalendarError('The calendar link must start with https://');
    const found = await lookup(url.hostname, { all: true }).catch(() => []);
    if (!found.length || found.some((a) => isPrivateAddress(a.address))) throw new CalendarError(`${url.hostname} could not be found. Check the link.`);
    return url;
}

/** Downloads an OTA calendar. Returns its text or throws a CalendarError. */
export async function downloadCalendar(link) {
    let url = await checkedUrl(String(link || '').trim());
    for (let hop = 0; hop < 4; hop++) {
        let res;
        try {
            res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000), headers: { Accept: 'text/calendar, text/plain, */*', 'User-Agent': 'Mozilla/5.0 (compatible; CalendarSync/1.0)' } });
            if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
                url = await checkedUrl(res.headers.get('location'), url);
                continue;
            }
            if (!res.ok) throw new CalendarError(`${url.hostname} refused the request (error ${res.status}). Copy a fresh calendar link from there.`);
            const text = await res.text();
            if (text.length > 3_000_000 || !/BEGIN:VCALENDAR/i.test(text)) throw new CalendarError(`${url.hostname} did not return a calendar. Copy a fresh iCal link from there.`);
            return text;
        } catch (err) {
            if (err instanceof CalendarError) throw err;
            throw new CalendarError(`${url.hostname} did not answer. Try again in a few minutes.`);
        }
    }
    throw new CalendarError('The calendar link redirects too many times.');
}

const DAY = 86400000;
const toDay = (value, line) => {
    const [, y, m, d, h, min, utc] = /(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z)?)?/.exec(value) || [];
    if (!y) return null;
    // Times marked UTC are moved to India time before taking the date
    const shift = utc && !/VALUE=DATE(;|:|$)/.test(line) ? 5.5 * 3600000 : 0;
    return Math.floor((Date.UTC(y, m - 1, d, h || 0, min || 0) + shift) / DAY);
};

/** Every booked night in the calendar, as sorted YYYY-MM-DD dates. Past nights and cancelled stays are left out. */
export function bookedNights(text, now = Date.now()) {
    const nights = new Set();
    const today = Math.floor((now + 5.5 * 3600000) / DAY);
    const unfolded = text.replace(/\r?\n[ \t]/g, '');
    for (const [, event] of unfolded.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/g)) {
        const field = (name) => new RegExp(`^${name}([^:\\r\\n]*):(.*)$`, 'm').exec(event);
        const start = field('DTSTART');
        if (!start || /CANCELLED/.test(field('STATUS')?.[2] || '')) continue;
        const from = toDay(start[2], start[1]);
        if (from === null) continue;
        const end = field('DTEND');
        // The end date is the checkout day, which is free again
        const to = Math.max((end && toDay(end[2], end[1])) ?? from + 1, from + 1);
        for (let day = Math.max(from, today); day < Math.min(to, today + 800); day++) nights.add(new Date(day * DAY).toISOString().slice(0, 10));
    }
    return [...nights].sort();
}
