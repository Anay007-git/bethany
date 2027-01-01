import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { addDays, isHighSeason, nightsOf, setSeasons } from '../src/utils/seasons.js';
import { calculateRoomTotal, getSeasonalRoomPrice } from '../src/utils/pricingAndBooking.js';

const rule = (kind, starts_on, ends_on, every_year = false, created_at = '2027-01-01') => ({ kind, starts_on, ends_on, every_year, created_at });
const rooms = [{ id: 'a', price_low_season: 2000, price_high_season: 3000 }];
afterEach(() => setSeasons(null));

test('nights nobody marked are normal', () => {
    setSeasons([]);
    assert.equal(isHighSeason('2027-12-25'), false);
    assert.equal(getSeasonalRoomPrice('2027-12-25', 'a', rooms), 2000);
});
test('first and last day both count, neighbours do not', () => {
    setSeasons([rule('peak', '2027-10-05', '2027-10-09')]);
    assert.deepEqual(['2027-10-04', '2027-10-05', '2027-10-09', '2027-10-10', '2028-10-06'].map(isHighSeason), [false, true, true, false, false]);
});
test('yearly periods repeat and may run over New Year', () => {
    setSeasons([rule('peak', '2026-12-20', '2027-01-05', true)]);
    assert.deepEqual(['2030-12-19', '2030-12-20', '2031-01-05', '2031-01-06'].map(isHighSeason), [false, true, true, false]);
});
test('a full year repeats every day', () => {
    setSeasons([rule('peak', '2027-01-01', '2027-12-31', true)]);
    assert.ok(isHighSeason('2028-02-29') && isHighSeason('2029-07-01'));
});
test('the period added last wins, whatever order the rows arrive in', () => {
    const list = [rule('peak', '2027-01-01', '2027-12-31', false, '2027-01-01'), rule('normal', '2027-05-10', '2027-05-12', false, '2027-02-01')];
    for (const rows of [list, [...list].reverse()]) {
        setSeasons(rows);
        assert.deepEqual(['2027-05-09', '2027-05-10', '2027-05-13'].map(isHighSeason), [true, false, true]);
    }
});
test('a stay across two seasons charges each night its own price', () => {
    setSeasons([rule('peak', '2027-10-05', '2027-10-09')]);
    const { nights, roomTotal } = calculateRoomTotal('2027-10-03', '2027-10-07', [{ id: 'a' }], rooms);
    assert.equal(nights, 4);
    assert.equal(roomTotal, 2000 * 2 + 3000 * 2);
});
test('nights and month ends', () => {
    assert.deepEqual(nightsOf('2028-02-28', '2028-03-01'), ['2028-02-28', '2028-02-29']);
    assert.deepEqual(nightsOf('2027-05-02', '2027-05-02'), []);
    assert.equal(addDays('2027-12-31', 1), '2028-01-01');
});
test('the app uses the same season rules as the website', () => {
    assert.equal(fs.readFileSync('mobile/src/services/seasons.js', 'utf8'), fs.readFileSync('src/utils/seasons.js', 'utf8'));
});
