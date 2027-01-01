import test from 'node:test';
import assert from 'node:assert/strict';
import { bookedNights, CalendarError, downloadCalendar, isPrivateAddress } from '../api/_lib/readCalendar.js';

const NOW = Date.parse('2027-01-01T12:00:00Z');
const cal = (...events) => `BEGIN:VCALENDAR\r\n${events.map((e) => `BEGIN:VEVENT\r\n${e}\r\nEND:VEVENT`).join('\r\n')}\r\nEND:VCALENDAR`;

test('blocks every night of a stay, but not the checkout day', () => {
    assert.deepEqual(bookedNights(cal('DTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270113'), NOW), ['2027-01-10', '2027-01-11', '2027-01-12']);
});
test('reads times, missing ends, folded lines and overlaps', () => {
    assert.deepEqual(bookedNights(cal(
        'DTSTART:20270201T143000\r\nDTEND:20270202T110000',
        'DTSTART;VALUE=DA\r\n TE:20270205',
        'DTSTART:20270209T183000Z\r\nDTEND:20270210T183000Z', // midnight in India on the 10th
        'DTSTART;VALUE=DATE:20270201\r\nDTEND;VALUE=DATE:20270203',
    ), NOW), ['2027-02-01', '2027-02-02', '2027-02-05', '2027-02-10']);
});
test('skips past nights, cancelled stays and nonsense', () => {
    assert.deepEqual(bookedNights(cal(
        'DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20270102',
        'STATUS:CANCELLED\r\nDTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270111',
        'DTSTART:soon',
    ), NOW), ['2027-01-01']);
    assert.deepEqual(bookedNights('BEGIN:VCALENDAR\nEND:VCALENDAR', NOW), []);
});
test('only public https addresses are read', async () => {
    for (const bad of ['', 'nonsense', 'http://example.com/a.ics', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://localhost/a', 'https://example.com:8443/a']) {
        await assert.rejects(downloadCalendar(bad), CalendarError, bad);
    }
    assert.ok(['10.1.1.1', '169.254.169.254', '::1', '::ffff:10.0.0.1', 'fd00::1'].every(isPrivateAddress));
    assert.ok(!isPrivateAddress('8.8.8.8'));
});
