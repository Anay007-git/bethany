import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLead, contactsIn } from '../api/_lib/checkLead.js';
import { firstState, geminiError, MODELS, readBrief, takeTurn, trimmed } from '../api/_lib/leadAgent.js';
import { createLeadStore } from '../src/services/leadStore.js';
import { draftMessage } from '../src/services/leadService.js';

const NOW = Date.parse('2027-01-01T12:00:00Z');
const pages = new Map([
    ['hilltrips.example/contact', 'Hill Trips Kolkata. We plan Darjeeling and Sikkim holidays for families. Call +91 98300-12345 or Info@HillTrips.example'],
    ['forum.example/t/9', 'asha_t: Planning Kalimpong in March, looking for a quiet homestay for four. Call me 9830099999'],
]);
const business = { name: 'Hill Trips', segment: 'travel', why: 'Sells the area.', source_url: 'https://hilltrips.example/contact', quote: 'We plan Darjeeling and Sikkim holidays', website: 'https://hilltrips.example', phone: '098300 12345', email: 'info@hilltrips.example' };
const traveller = { name: 'asha_t', segment: 'guest', why: 'Trip in March.', source_url: 'https://forum.example/t/9', quote: 'looking for a quiet homestay for four', posted_on: '2026-12-20', phone: '9830099999' };
const check = (patch, base = business, existing = []) => checkLead({ ...base, ...patch }, pages, existing, NOW);

test('a business whose details are on its own page is saved with proof', () => {
    const { lead } = check({});
    assert.equal(lead.evidence.ownSite, true);
    assert.equal(lead.source, 'agent');
    assert.ok(lead.score >= 70);
});

test('anything the agent cannot back up is turned down', () => {
    assert.match(check({ phone: '+91 98300 54321' }).error, /phone/);
    assert.match(check({ email: 'boss@hilltrips.example' }).error, /email/);
    assert.match(check({ quote: 'We send 500 guests every month' }).error, /quote/);
    assert.match(check({ quote: '' }).error, /quote/);
    assert.match(check({ name: 'Sunrise Holidays' }).error, /name/);
    assert.match(check({ source_url: 'https://never-opened.example' }).error, /not opened/);
    assert.match(check({ contact_url: 'https://never-opened.example' }).error, /contact_url/);
    assert.match(check({ phone: '', email: '' }).error, /needed/);
    assert.match(check({ segment: 'hotel' }).error, /segment/);
    assert.match(checkLead(undefined, pages, [], NOW).error, /needed/);
});

test('travellers need a recent dated post, and their private contact details are never kept', () => {
    const { lead } = check({}, traveller);
    assert.equal(lead.phone, '');
    assert.equal(lead.website, 'https://forum.example/t/9');
    assert.match(draftMessage(lead), /looking for a place to stay/);
    assert.match(check({ posted_on: '2026-06-01' }, traveller).error, /last 60 days/);
    assert.match(check({ posted_on: undefined }, traveller).error, /posted_on/);
});

test('people already listed are skipped, including do-not-contact', () => {
    assert.match(check({}, business, [{ name: 'x', phone: '9830012345', doNotContact: true }]).error, /Already/);
    assert.match(check({}, traveller, [check({}, traveller).lead]).error, /Already/);
});

test('the brief is checked and private names are not sent to the agent', () => {
    assert.ok(readBrief({ segments: ['nope'], area: 'Kolkata' }).error);
    assert.ok(readBrief({ segments: ['travel'], area: ' ' }).error);
    const { brief } = readBrief({ segments: ['travel', 'guest'], area: 'Kolkata', target: 999 });
    assert.equal(brief.target, 10);
    const text = JSON.stringify(firstState(brief, [{ name: 'Known Agency', segment: 'travel', source: 'agent' }, { name: 'Private Guest', segment: 'guest', source: 'lapsed' }, { name: 'By Hand', segment: 'travel', source: 'manual' }]));
    assert.match(text, /Known Agency/);
    assert.doesNotMatch(text, /Private Guest|By Hand/);
});

/* ---------- Turns, with both services faked ---------- */

const brief = { segments: ['travel'], area: 'Kolkata', note: '', target: 2 };
const call = (name, args, id = name) => ({ type: 'function_call', id, name, arguments: args });
const say = (text) => ({ type: 'model_output', content: [{ type: 'text', text }] });
const contactPage = { url: 'https://www.hilltrips.example/contact/', title: 'Hill Trips', raw_content: 'We plan Darjeeling and Sikkim holidays for families. ' + 'x '.repeat(6000) + 'Call +91 98300-12345 or info@hilltrips.example' };
const services = ({ gemini = [200, { steps: [say('Done')] }], tavily = [200, { results: [contactPage] }] }) => {
    const sent = [];
    globalThis.fetch = async (url, options) => {
        sent.push({ url: String(url), body: JSON.parse(options.body), headers: options.headers });
        const [status, body] = String(url).includes('tavily') ? tavily : gemini;
        return new Response(JSON.stringify(body), { status });
    };
    return sent;
};
const turn = (state = firstState(brief, []), extra = {}) => takeTurn({ state, brief, saved: 0, leads: [], now: NOW, ...extra });

test('a search is read, remembered and used to check the next proposal', async () => {
    const thought = { type: 'thought', signature: 'sig' };
    const sent = services({ gemini: [200, { steps: [thought, call('web_search', { query: 'agents', recent: true })] }] });
    const first = await turn();
    assert.deepEqual(first.steps, [{ kind: 'search', text: 'agents' }]);
    assert.equal(sent[1].body.start_date, '2026-11-02');
    assert.ok(first.state.transcript.some((s) => s.signature === 'sig'), 'thoughts must be sent back unchanged');
    assert.match(first.state.transcript.at(-1).result, /98300-12345/, 'footer contacts are shown although the text is cut');

    services({ gemini: [200, { steps: [call('save_lead', business, 'a'), call('save_lead', { ...business, name: 'Other', phone: '9000000000' }, 'b')] }] });
    const second = await turn(first.state);
    assert.deepEqual(second.steps.map((s) => s.kind), ['saved', 'rejected']);
    assert.deepEqual(second.state.transcript.slice(-2).map((s) => s.call_id), ['a', 'b']);
    assert.equal((await turn(first.state, { saved: 2 })).accepted.length, 0, 'never saves past the target');
});

test('a hunt finishes with a summary', async () => {
    services({});
    assert.deepEqual((await turn()).end, { status: 'done', message: 'Done' });
});

test('a refused request moves to another free model, then waits, then explains', async () => {
    const quiet = console.error; console.error = () => {};
    try {
        const sent = services({ gemini: [503, { error: { code: 'service_unavailable', message: 'high demand' } }] });
        let state = firstState(brief, []), result; const waits = [];
        for (let i = 0; i < 60 && !result?.end; i++) { result = await turn(state); state = result.state; waits.push(result.waitMs); }
        assert.equal(new Set(sent.map((s) => s.body.model)).size, MODELS.length);
        assert.deepEqual(waits.slice(0, MODELS.length), [0, 0, 0, 0, 15000]);
        assert.equal(result.end.status, 'failed');
        assert.match(result.end.message, /503: high demand/);

        services({ gemini: [429, { error: { code: 'quota_exceeded', message: 'daily quota' } }] });
        state = firstState(brief, []); result = null; let tries = 0;
        while (!result?.end) { result = await turn(state); state = result.state; tries++; }
        assert.equal(tries, MODELS.length);
        assert.equal(result.end.status, 'limit');
        services({});
        assert.equal((await turn({ ...firstState(brief, []), model: 2, failures: 7 })).state.failures, 0, 'a good answer clears the count');
    } finally { console.error = quiet; }
    assert.equal(geminiError({ status: 429, body: { error: { details: [{ quotaId: 'GenerateRequestsPerDayPerProject' }] } } }).kind, 'spent');
    assert.equal(geminiError({ status: 400, body: { error: { message: 'thinking level not supported' } } }).kind, 'spent');
});

test('running out of searches keeps the leads from that step', async () => {
    const state = { ...firstState(brief, []), pages: Object.fromEntries(pages) };
    services({ gemini: [200, { steps: [call('web_search', { query: 'q' }), call('save_lead', business)] }], tavily: [432, { detail: {} }] });
    const used = await turn(state);
    assert.equal(used.accepted.length, 1);
    services({});
    assert.equal((await turn(used.state)).end.status, 'limit');
});

test('bad keys and outages are explained; nothing loops forever', async () => {
    // The live service wraps this error in a list
    services({ gemini: [400, [{ error: { code: 400, details: [{ reason: 'API_KEY_INVALID' }] } }]] });
    assert.match((await turn()).end.message, /GEMINI_API_KEY/);
    services({ gemini: [200, { steps: [call('web_search', { query: 'q' })] }], tavily: [401, {}] });
    assert.match((await turn()).end.message, /TAVILY_API_KEY/);
    services({ gemini: [200, { steps: [call('web_search', { query: 'q' })] }] });
    let state = firstState(brief, []), result = null;
    let turns = 0;
    while (!result?.end && turns < 50) { result = await turn(state); state = result.state; turns++; }
    assert.ok(turns <= 24);
    assert.equal(state.searches, 15);
});

test('old page text is trimmed, recent text is kept', () => {
    const list = Array.from({ length: 10 }, (_, i) => ({ type: 'function_result', call_id: String(i), result: 'y'.repeat(5000) }));
    assert.deepEqual(trimmed(list).map((s) => s.result.length > 4000), [false, false, ...Array(8).fill(true)]);
    assert.deepEqual(contactsIn('On 12/10/2026 call 098300 12345, a@b.example'), ['a@b.example', '098300 12345']);
});

const fakeDb = (rows = []) => {
    const db = { rows: new Map(rows.map((r) => [r.id, r])), fail: null, writes: 0 };
    const guard = (fn) => async (arg) => { if (db.fail) throw db.fail; return fn(arg); };
    db.fetchAll = guard(() => [...db.rows.values()]);
    db.upsert = guard((leads) => { db.writes++; leads.forEach((l) => db.rows.set(l.id, l)); });
    db.remove = guard((ids) => ids.forEach((id) => db.rows.delete(id)));
    return db;
};
const fakeLocal = (leads = []) => ({ leads, load() { return this.leads; }, save(next) { this.leads = next; return true; } });

test('leads kept in the browser move to the shared list once, keeping do-not-contact', async () => {
    const db = fakeDb([{ id: 'r1', name: 'A', phone: '9830000001' }]);
    const local = fakeLocal([{ id: 'l1', name: 'A', phone: '9830000001', doNotContact: true }, { id: 'l2', name: 'B', phone: '9830000002' }]);
    const store = createLeadStore(db, local);
    await store.load();
    assert.equal(db.rows.size, 2);
    assert.equal(db.rows.get('r1').doNotContact, true);
    assert.deepEqual(local.leads, []);
});

test('failed saves are reported, kept and retried; missing table falls back to the browser', async () => {
    const db = fakeDb([{ id: 'r1', name: 'A' }]);
    const store = createLeadStore(db, fakeLocal());
    await store.load();
    db.fail = new Error('offline');
    store.commit([{ id: 'r1', name: 'Edited' }]);
    await store.flush();
    assert.ok(store.getSnapshot().saveError);
    await store.load();
    assert.equal(store.getSnapshot().leads[0].name, 'Edited');
    db.fail = null;
    db.rows.set('r2', { id: 'r2', name: 'From the agent' });
    await store.load();
    assert.equal(db.rows.get('r1').name, 'Edited');
    assert.equal(store.getSnapshot().leads.length, 2);
    assert.equal(store.getSnapshot().saveError, '');
    store.commit([]);
    await store.flush();
    assert.equal(db.rows.size, 0);

    const bare = fakeDb();
    bare.fail = Object.assign(new Error('no table'), { code: 'PGRST205' });
    const offline = createLeadStore(bare, fakeLocal([{ id: 'l', name: 'L' }]));
    await offline.load();
    assert.deepEqual([offline.getSnapshot().mode, offline.getSnapshot().leads.length], ['local', 1]);
});
