/**
 * Lead Hunter: finds potential clients and keeps the pipeline.
 *
 * Sources
 *  - The AI agent (api/leads/hunt.js), which searches the web and checks what it finds.
 *  - OpenStreetMap (Nominatim + Overpass): businesses that publish their own contact details.
 *  - Bethany's own bookings: enquiries that never converted, and guests who have not been back.
 *  - CSV import, manual entry and leads spotted through the social search links.
 *
 * leadStore.js keeps the list in the database. This file also runs on the server, so it must not
 * touch browser features outside loadLeads and saveLeads.
 */

export const STORAGE_KEY = 'bethany_crm_leads_v1';

export const STAGES = [
    { id: 'new', label: 'New' },
    { id: 'contacted', label: 'Contacted' },
    { id: 'interested', label: 'Interested' },
    { id: 'won', label: 'Won' },
    { id: 'lost', label: 'Not interested' },
];

export const SOURCES = {
    agent: 'AI agent',
    osm: 'OpenStreetMap',
    enquiry: 'Lost enquiry',
    lapsed: 'Past guest',
    social: 'Social',
    import: 'CSV import',
    manual: 'Added by hand',
};

// fit: how naturally this kind of client sends groups to a hill homestay (0-35)
export const SEGMENTS = [
    { id: 'travel', label: 'Travel agents', fit: 35, hint: 'Resell your rooms', filters: ['["shop"="travel_agency"]', '["office"="travel_agent"]'] },
    { id: 'events', label: 'Event planners', fit: 28, hint: 'Small weddings, retreats', filters: ['["office"="event_management"]', '["shop"="party"]', '["shop"="wedding"]'] },
    { id: 'corporate', label: 'Companies', fit: 24, hint: 'Team offsites', filters: ['["office"="company"]', '["office"="it"]', '["office"="consulting"]', '["office"="coworking"]'] },
    { id: 'education', label: 'Schools and colleges', fit: 22, hint: 'Study tours', filters: ['["amenity"="college"]', '["amenity"="university"]', '["amenity"="school"]'] },
    { id: 'wellness', label: 'Yoga and fitness', fit: 20, hint: 'Wellness retreats', filters: ['["leisure"="fitness_centre"]', '["sport"="yoga"]', '["shop"="massage"]'] },
    { id: 'clubs', label: 'Clubs and NGOs', fit: 18, hint: 'Member trips', filters: ['["office"="ngo"]', '["office"="association"]', '["club"]'] },
];

export const CITIES = [
    { name: 'Kolkata', lat: 22.5726, lon: 88.3639 },
    { name: 'Siliguri', lat: 26.7271, lon: 88.3953 },
    { name: 'Darjeeling', lat: 27.0410, lon: 88.2663 },
    { name: 'Gangtok', lat: 27.3314, lon: 88.6138 },
    { name: 'Guwahati', lat: 26.1445, lon: 91.7362 },
    { name: 'Patna', lat: 25.5941, lon: 85.1376 },
    { name: 'New Delhi', lat: 28.6139, lon: 77.2090 },
    { name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
    { name: 'Mumbai', lat: 19.0760, lon: 72.8777 },
];

/* ---------- Contact helpers ---------- */

const firstOf = (value = '') => String(value).split(/[;,/]/)[0].trim();

/** Digits with country code, e.g. 919830012345. Empty string when there is no usable number. */
export const normalisePhone = (raw) => {
    const text = firstOf(raw);
    let digits = text.replace(/\D/g, '');
    if (!digits) return '';
    if (text.startsWith('+')) return digits;
    if (digits.startsWith('00')) return digits.slice(2);
    digits = digits.replace(/^0+/, '');
    if (digits.length === 10) return `91${digits}`;
    return digits.length > 6 ? digits : '';
};

/** WhatsApp needs a mobile; Indian landlines would open an empty chat. */
export const isWhatsAppable = (phone) => {
    const p = normalisePhone(phone);
    if (p.startsWith('91')) return /^91[6-9]\d{9}$/.test(p);
    return p.length >= 10;
};

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || '');

/** Only http(s) links are ever rendered, since these come from outside sources. */
export const safeUrl = (value) => {
    const text = String(value || '').split(';')[0].trim();
    if (!text) return '';
    try {
        const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
        return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
        return '';
    }
};

const identityKeys = (lead) => {
    const keys = [];
    const phone = normalisePhone(lead.phone);
    if (phone) keys.push(`p:${phone}`);
    if (isEmail(lead.email)) keys.push(`e:${lead.email.toLowerCase()}`);
    if (lead.sourceRef) keys.push(`r:${lead.sourceRef}`);
    if (!keys.length) keys.push(`n:${(lead.name || '').trim().toLowerCase()}|${(lead.city || '').toLowerCase()}`);
    return keys;
};

/* ---------- Scoring ---------- */

export const scoreLead = (lead) => {
    const reasons = [];
    let score = 0;
    const add = (points, why) => { score += points; reasons.push({ points, why }); };

    if (lead.source === 'enquiry') add(45, 'Already asked to stay here');
    else if (lead.source === 'lapsed') add(42, 'Has stayed before');
    else if (lead.source === 'social' || (lead.source === 'agent' && lead.segment === 'guest')) add(30, 'Asked publicly about the area');
    else {
        const segment = SEGMENTS.find((s) => s.id === lead.segment);
        add(segment ? segment.fit : 12, segment ? `${segment.label}: ${segment.hint.toLowerCase()}` : 'General contact');
    }

    if (lead.evidence?.postedOn) add(20, 'Planning a trip now');
    if (lead.evidence?.ownSite) add(10, 'Contact details confirmed on their own website');
    if (isWhatsAppable(lead.phone)) add(25, 'Mobile number, reachable on WhatsApp');
    else if (normalisePhone(lead.phone)) add(12, 'Landline number');
    if (isEmail(lead.email)) add(18, 'Email address');
    if (safeUrl(lead.website)) add(7, 'Has a website');
    if (lead.visits > 1) add(10, `${lead.visits} earlier stays`);
    return { score: Math.min(100, score), reasons };
};

export const makeLead = (fields) => {
    const lead = {
        name: '', contact: '', phone: '', email: '', website: '', city: '', segment: '', source: 'manual',
        sourceRef: '', notes: '', ...fields,
    };
    return { ...lead, score: scoreLead(lead).score };
};

/* ---------- Source: OpenStreetMap ---------- */

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

const fetchJson = async (url, options, ms) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
};

export const findCity = async (name) => {
    const known = CITIES.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    if (known) return known;
    const query = new URLSearchParams({ q: name.trim(), format: 'json', limit: '1' });
    const [hit] = await fetchJson(`https://nominatim.openstreetmap.org/search?${query}`, {}, 12000);
    if (!hit) throw new Error(`Could not find a place called "${name}". Check the spelling.`);
    return { name: name.trim(), lat: Number(hit.lat), lon: Number(hit.lon) };
};

export const buildOverpassQuery = (segment, { lat, lon }, radiusKm) => {
    const around = `(around:${Math.round(radiusKm * 1000)},${lat},${lon})`;
    const contact = '[~"^(contact:)?(phone|mobile|email|website)$"~"."]';
    return `[out:json][timeout:25];(${segment.filters.map((f) => `nwr${f}["name"]${contact}${around};`).join('')});out tags 120;`;
};

export const leadsFromOsm = (elements, segmentId, city) => (elements || [])
    .filter((e) => e.tags?.name)
    .map((e) => {
        const t = e.tags;
        return makeLead({
            name: t['name:en'] || t.name,
            phone: firstOf(t['contact:mobile'] || t.mobile || t.phone || t['contact:phone']),
            email: firstOf(t.email || t['contact:email']),
            website: safeUrl(t.website || t['contact:website']),
            city: t['addr:city'] || city,
            segment: segmentId,
            source: 'osm',
            sourceRef: `https://www.openstreetmap.org/${e.type}/${e.id}`,
        });
    })
    .sort((a, b) => b.score - a.score);

export const huntBusinesses = async ({ segmentId, cityName, radiusKm }) => {
    const segment = SEGMENTS.find((s) => s.id === segmentId);
    const city = await findCity(cityName);
    const body = new URLSearchParams({ data: buildOverpassQuery(segment, city, radiusKm) });
    let lastError;
    for (const url of OVERPASS) {
        try {
            const data = await fetchJson(url, { method: 'POST', body }, 30000);
            // Overpass reports its own timeouts in a 200 response
            if (data.remark && !data.elements?.length) throw new Error(data.remark);
            return leadsFromOsm(data.elements, segmentId, city.name);
        } catch (err) {
            lastError = err;
        }
    }
    throw new Error(`The OpenStreetMap search service is busy right now. Wait a minute and try again, or use a smaller radius. (${lastError.message})`);
};

/* ---------- Source: own bookings ---------- */

const GOOD = ['confirmed', 'booked', 'checked_out', 'completed'];
const DAY = 86400000;

const groupGuests = (bookings) => {
    const guests = new Map();
    (bookings || []).forEach((b) => {
        const guest = Array.isArray(b.guests) ? b.guests[0] : b.guests;
        const key = normalisePhone(guest?.phone) || (guest?.email || '').toLowerCase();
        if (!key) return;
        if (!guests.has(key)) guests.set(key, { guest, stays: [], misses: [] });
        const good = GOOD.includes((b.status || '').toLowerCase());
        guests.get(key)[good ? 'stays' : 'misses'].push(b);
    });
    return [...guests.entries()];
};

/** People who asked for dates, never had a confirmed stay, and whose dates have passed or were cancelled. */
export const lostEnquiries = (bookings, now = Date.now()) => groupGuests(bookings)
    .filter(([, g]) => !g.stays.length)
    .map(([key, g]) => {
        const open = g.misses.some((b) => (b.status || '').toLowerCase() === 'pending' && new Date(b.check_in) >= now);
        if (open) return null; // still a live request, handled under Reservations
        const last = [...g.misses].sort((a, b) => new Date(b.check_in) - new Date(a.check_in))[0];
        return makeLead({
            name: g.guest.full_name || 'Guest', phone: g.guest.phone || '', email: g.guest.email || '',
            segment: 'guest', source: 'enquiry', sourceRef: `enquiry:${key}`,
            notes: `Asked for ${last.check_in} to ${last.check_out} (${last.status}).`,
        });
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

/** Guests whose last stay ended more than `days` ago and who have nothing booked ahead. */
export const lapsedGuests = (bookings, days = 180, now = Date.now()) => groupGuests(bookings)
    .filter(([, g]) => g.stays.length)
    .map(([key, g]) => {
        const lastOut = Math.max(...g.stays.map((b) => new Date(b.check_out).getTime()));
        if (now - lastOut < days * DAY) return null;
        return makeLead({
            name: g.guest.full_name || 'Guest', phone: g.guest.phone || '', email: g.guest.email || '',
            segment: 'guest', source: 'lapsed', sourceRef: `guest:${key}`, visits: g.stays.length,
            notes: `${g.stays.length} stay${g.stays.length > 1 ? 's' : ''}, last check-out ${new Date(lastOut).toISOString().slice(0, 10)}.`,
        });
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

/* ---------- Source: social searches ---------- */

export const SOCIAL_SEARCHES = [
    { label: 'Reddit', note: 'People planning a trip', q: 'site:reddit.com (Kalimpong OR Darjeeling) (homestay OR "where to stay" OR itinerary)' },
    { label: 'Facebook groups', note: 'Travel groups and trip posts', q: 'site:facebook.com/groups Kalimpong (homestay OR trip OR suggest)' },
    { label: 'Tripadvisor forum', note: 'Questions about the area', q: 'site:tripadvisor.in/ShowTopic Kalimpong' },
    { label: 'Quora', note: 'Where-to-stay questions', q: 'site:quora.com Kalimpong (stay OR homestay OR visit)' },
    { label: 'Instagram', note: 'Travel creators', q: 'site:instagram.com (Kalimpong OR "north bengal") (travel OR blogger OR reels)' },
    { label: 'LinkedIn', note: 'HR and admin teams planning offsites', q: 'site:linkedin.com/posts Kolkata (offsite OR "team outing" OR retreat) hills' },
].map((s) => ({ ...s, url: `https://www.google.com/search?${new URLSearchParams({ q: s.q, tbs: 'qdr:m' })}` }));

/* ---------- Source: CSV ---------- */

export const parseCsv = (text) => {
    const rows = [[]];
    let cell = '', quoted = false;
    const src = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < src.length; i++) {
        const ch = src[i];
        if (quoted) {
            if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
            else if (ch === '"') quoted = false;
            else cell += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') { rows.at(-1).push(cell); cell = ''; }
        else if (ch === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
        else cell += ch;
    }
    rows.at(-1).push(cell.replace(/\r$/, ''));
    return rows.filter((r) => r.some((c) => c.trim()));
};

const COLUMNS = {
    name: /^(name|full.?name|company|business|organi[sz]ation|guest.?name|title)$/i,
    contact: /^(contact|contact.?person|contact.?name)$/i,
    phone: /^(phone|mobile|phone.?(number|no\.?)|contact.?(number|no\.?)|whatsapp)$/i,
    email: /^(e-?mail|email.?address|e-?mail.?id)$/i,
    website: /^(website|url|web|site)$/i,
    city: /^(city|location|town)$/i,
    notes: /^(notes?|comments?|remarks?)$/i,
};

export const leadsFromCsv = (text) => {
    const [header, ...rows] = parseCsv(text);
    const index = {};
    Object.entries(COLUMNS).forEach(([field, pattern]) => {
        index[field] = (header || []).findIndex((h) => pattern.test(h.trim()));
    });
    if (index.name < 0) throw new Error('The first row needs a "Name" (or "Company") column. Phone, Email, City, Website and Notes are also read.');
    return rows.map((r) => {
        const get = (f) => (index[f] >= 0 ? (r[index[f]] || '').trim() : '');
        return makeLead({ name: get('name'), contact: get('contact'), phone: get('phone'), email: get('email'), website: safeUrl(get('website')), city: get('city'), notes: get('notes'), source: 'import' });
    }).filter((l) => l.name);
};

export const leadsToCsv = (leads) => {
    const cell = (v) => {
        let s = String(v ?? '');
        if (/^[=@\t\r]/.test(s) || /^[+-](?![\d\s()-]+$)/.test(s)) s = `'${s}`; // stop spreadsheets running it as a formula
        return `"${s.replace(/"/g, '""')}"`;
    };
    const cols = ['name', 'contact', 'phone', 'email', 'website', 'city', 'segment', 'source', 'stage', 'score', 'followUp', 'doNotContact', 'notes'];
    return [cols.join(','), ...leads.map((l) => cols.map((c) => cell(l[c])).join(','))].join('\r\n');
};

/* ---------- Pipeline ---------- */

export const loadLeads = () => {
    try {
        const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        return Array.isArray(data) ? data : [];
    } catch {
        return [];
    }
};

/** Returns false when the browser refuses to store (private mode, quota). */
export const saveLeads = (leads) => {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(leads));
        return true;
    } catch {
        return false;
    }
};

export const findDuplicate = (leads, candidate) => {
    const keys = new Set(identityKeys(candidate));
    return leads.find((l) => identityKeys(l).some((k) => keys.has(k)));
};

/** Adds candidates, skipping anyone already in the pipeline (including those marked do-not-contact). */
export const mergeLeads = (existing, candidates) => {
    const seen = new Set(existing.flatMap(identityKeys));
    const added = [];
    candidates.forEach((c) => {
        const keys = identityKeys(c);
        if (keys.some((k) => seen.has(k))) return;
        keys.forEach((k) => seen.add(k));
        added.push({
            ...makeLead(c), id: crypto.randomUUID(), stage: 'new', followUp: '', doNotContact: false,
            activity: [], createdAt: new Date().toISOString(),
        });
    });
    return { leads: [...added, ...existing], added: added.length, skipped: candidates.length - added.length };
};

/* ---------- Outreach ---------- */

export const draftMessage = (lead, origin) => {
    const site = origin || 'https://bethanyhomestay.com';
    const hello = `Namaste ${lead.contact || lead.name},`;
    const sign = 'Warm regards,\nBethany Homestay, Kalimpong';
    const optOut = 'If you would rather not hear from us, just reply STOP.';
    const body = {
        enquiry: 'You had asked about a stay with us in Kalimpong and it did not work out at the time. If you are still thinking of the hills, tell us your dates and we will check the rooms for you.',
        lapsed: 'It has been a while since your stay with us in Kalimpong, and we would love to host you again. Tell us your dates and we will keep a room with a good view.',
        social: 'We saw that you were looking for a place to stay around Kalimpong. We are a family-run homestay with four private suites and home-cooked food, and are happy to help with the itinerary too.',
        travel: 'We run a four-suite family homestay in Kalimpong with sweeping mountain views and home-cooked meals. We would like to work with you for your North Bengal and Sikkim guests. May we share our rates?',
        events: 'We run a four-suite family homestay in Kalimpong that suits small retreats and family functions. May we share photos and rates for your clients?',
        corporate: 'We run a four-suite family homestay in Kalimpong with good Wi-Fi and home-cooked meals, a quiet base for a small team offsite. May we share details?',
        education: "We run a four-suite family homestay in the grounds of Dr. Graham's Homes, Kalimpong, and can host small study tours and visiting staff. May we share details?",
        wellness: 'We run a quiet four-suite homestay among the pines in Kalimpong that suits small yoga and wellness retreats. May we share details?',
    };
    const text = body[lead.source] || (lead.source === 'agent' && lead.segment === 'guest' && body.social) || body[lead.segment] || 'We run a four-suite family homestay in Kalimpong with sweeping mountain views and home-cooked meals. May we share details for your next trip to the hills?';
    return `${hello}\n\n${text}\n\n${site}\n\n${sign}\n\n${optOut}`;
};

export const whatsappLink = (lead, text) => `https://wa.me/${normalisePhone(lead.phone)}?text=${encodeURIComponent(text)}`;
export const mailLink = (lead, text) => `mailto:${encodeURIComponent(lead.email)}?subject=${encodeURIComponent('Stays at Bethany Homestay, Kalimpong')}&body=${encodeURIComponent(text)}`;
