import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalisePhone, isWhatsAppable, safeUrl, leadsFromOsm, lostEnquiries, lapsedGuests, buildOverpassQuery,
    leadsFromCsv, leadsToCsv, parseCsv, mergeLeads, scoreLead, draftMessage, whatsappLink, SEGMENTS,
} from '../src/services/leadService.js';

const NOW = new Date('2027-01-01T12:00:00Z').getTime();
const booking = (phone, status, check_in, check_out) => ({ status, check_in, check_out, guests: { full_name: 'Test', phone, email: '' } });

test('phones are normalised to one form and landlines are not offered WhatsApp', () => {
    for (const p of ['+91 98300 12345', '098300 12345', '9830012345', '0091 9830012345']) assert.equal(normalisePhone(p), '919830012345');
    assert.equal(normalisePhone('+91 98300 12345; +91 33 2222 1111'), '919830012345');
    assert.equal(isWhatsAppable('+91 33 2222 1111'), false);
    assert.equal(isWhatsAppable('9830012345'), true);
    assert.equal(normalisePhone(undefined), '');
});

test('links from outside sources can only be http(s)', () => {
    assert.equal(safeUrl('javascript:alert(1)'), '');
    assert.equal(safeUrl('example.com'), 'https://example.com/');
    assert.equal(safeUrl('https://example.com/a'), 'https://example.com/a');
});

test('OpenStreetMap results become scored leads, best first', () => {
    const leads = leadsFromOsm([
        { type: 'node', id: 1, tags: { name: 'Plain', website: 'plain.example' } },
        { type: 'way', id: 2, tags: { name: 'Rich', 'contact:mobile': '+91 98300 12345', email: 'a@example.com' } },
        { type: 'node', id: 3, tags: {} },
    ], 'travel', 'Kolkata');
    assert.deepEqual(leads.map((l) => l.name), ['Rich', 'Plain']);
    assert.equal(leads[0].sourceRef, 'https://www.openstreetmap.org/way/2');
    assert.ok(leads[0].score > leads[1].score);
    assert.match(buildOverpassQuery(SEGMENTS[0], { lat: 1, lon: 2 }, 15), /around:15000,1,2/);
});

test('lost enquiries exclude guests who stayed and requests that are still open', () => {
    const leads = lostEnquiries([
        booking('9830000001', 'cancelled', '2026-10-01', '2026-10-03'),
        booking('9830000002', 'pending', '2027-02-01', '2027-02-03'),
        booking('9830000003', 'cancelled', '2026-10-01', '2026-10-03'),
        booking('+919830000003', 'confirmed', '2026-11-01', '2026-11-03'),
    ], NOW);
    assert.deepEqual(leads.map((l) => l.phone), ['9830000001']);
});

test('lapsed guests have an old stay and nothing ahead', () => {
    const leads = lapsedGuests([
        booking('9830000001', 'confirmed', '2026-01-01', '2026-01-03'),
        booking('9830000002', 'confirmed', '2026-01-01', '2026-01-03'),
        booking('9830000002', 'booked', '2027-03-01', '2027-03-03'),
        booking('9830000003', 'confirmed', '2026-12-01', '2026-12-03'),
    ], 180, NOW);
    assert.deepEqual(leads.map((l) => l.phone), ['9830000001']);
});

test('CSV import handles quotes and needs a name column', () => {
    assert.deepEqual(parseCsv('a,"b ""x"", c"\r\n1,2'), [['a', 'b "x", c'], ['1', '2']]);
    const [lead] = leadsFromCsv('Company,Phone Number,Email\n"Hill, Tours",9830012345,h@example.com\n');
    assert.equal(lead.name, 'Hill, Tours');
    assert.equal(lead.phone, '9830012345');
    assert.throws(() => leadsFromCsv('foo,bar\n1,2'), /Name/);
});

test('CSV export neutralises formulas but keeps phone numbers', () => {
    const csv = leadsToCsv([{ name: '=HYPERLINK("x")', phone: '+91 98300 12345' }]);
    assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
    assert.ok(csv.includes('"+91 98300 12345"'));
});

test('merging skips people already in the pipeline by phone or email', () => {
    const first = mergeLeads([], [{ name: 'A', phone: '9830012345', source: 'osm' }]);
    assert.equal(first.added, 1);
    const second = mergeLeads(first.leads, [
        { name: 'A again', phone: '+91 98300 12345' }, { name: 'B', email: 'b@example.com' }, { name: 'B twice', email: 'B@example.com' },
    ]);
    assert.equal(second.added, 1);
    assert.equal(second.skipped, 2);
});

test('scores stay within 100 and explain themselves', () => {
    const { score, reasons } = scoreLead({ source: 'lapsed', phone: '9830012345', email: 'a@example.com', website: 'a.example', visits: 4 });
    assert.equal(score, 100);
    assert.equal(reasons.length, 5);
});

test('outreach drafts carry an opt-out and survive URL encoding', () => {
    const lead = { name: 'R&D Tours', phone: '9830012345', source: 'osm', segment: 'travel' };
    const text = draftMessage(lead, 'https://example.com');
    assert.match(text, /reply STOP/);
    assert.equal(new URL(whatsappLink(lead, text)).searchParams.get('text'), text);
});
