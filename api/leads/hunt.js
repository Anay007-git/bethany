import { createHash } from 'node:crypto';
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { adminFromRequest } from '../_lib/requireAdmin.js';
import { agentReady, firstState, readBrief, takeTurn } from '../_lib/leadAgent.js';

const HUNTS_PER_DAY = 10;
const LOCK_MS = 65000; // just over the longest a request may run (vercel.json)

class UserError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}

const must = ({ data, error }) => { if (error) throw error; return data; };
const iso = (ms) => new Date(ms).toISOString();

/** The same turn always gives the same ids, so a repeated request cannot add a lead twice. */
const leadIdFor = (...parts) => createHash('sha256').update(parts.join(':')).digest('hex')
    .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-8$4-$5');

async function allLeads(db) {
    const leads = [];
    for (let from = 0; ; from += 1000) {
        const rows = must(await db.from('crm_leads').select('id, lead').order('id').range(from, from + 999));
        leads.push(...rows.map((r) => ({ ...r.lead, id: r.id })));
        if (rows.length < 1000) return leads;
    }
}

const view = (hunt) => (hunt ? {
    id: hunt.id, brief: hunt.brief, status: hunt.status, saved: hunt.saved, message: hunt.message, createdAt: hunt.created_at,
    waiting: hunt.status === 'running' && Date.parse(hunt.retry_at) > Date.now(), steps: hunt.steps,
} : null);

const latestHunt = async (db) => must(await db.from('lead_hunts').select('*').order('created_at', { ascending: false }).limit(1))[0];

/** Moves the running hunt on by one turn, unless it is waiting or another request is already on it. */
async function sync(db) {
    const now = Date.now();
    const latest = await latestHunt(db);
    if (latest?.status !== 'running' || Date.parse(latest.retry_at) > now) return view(latest);
    const [hunt] = must(await db.from('lead_hunts').update({ locked_until: iso(now + LOCK_MS) })
        .eq('id', latest.id).eq('status', 'running').lt('locked_until', iso(now)).select());
    if (!hunt) return view(latest);

    const leads = await allLeads(db);
    const turn = await takeTurn({ state: hunt.state, brief: hunt.brief, saved: hunt.saved, leads, now });
    if (turn.accepted.length) {
        const rows = turn.accepted.map((lead, i) => {
            const id = leadIdFor(hunt.id, hunt.state.turn, i);
            return { id, lead: { ...lead, id, stage: 'new', followUp: '', doNotContact: false, activity: [], createdAt: iso(now) } };
        });
        must(await db.from('crm_leads').upsert(rows, { onConflict: 'id', ignoreDuplicates: true }));
    }
    const patch = {
        steps: [...hunt.steps, ...turn.steps.map((s, i) => ({ id: `${hunt.state.turn}.${i}`, ...s }))],
        saved: hunt.saved + turn.accepted.length,
        // The working notes are only needed while the hunt runs
        state: turn.end ? {} : turn.state,
        retry_at: iso(now + (turn.waitMs || 0)),
        locked_until: iso(0),
        ...turn.end,
    };
    // Only a running hunt changes, so a slow turn cannot undo a stop.
    const [done] = must(await db.from('lead_hunts').update(patch).eq('id', hunt.id).eq('status', 'running').select());
    return view(done || await latestHunt(db));
}

async function start(db, body) {
    const { brief, error } = readBrief(body);
    if (error) throw new UserError(400, error);
    const recent = must(await db.from('lead_hunts').select('id').neq('status', 'failed').gte('created_at', iso(Date.now() - 86400000)));
    if (recent.length >= HUNTS_PER_DAY) throw new UserError(429, `That is ${HUNTS_PER_DAY} hunts in a day, which is the safety limit. Try again tomorrow.`);
    const { data, error: insertError } = await db.from('lead_hunts').insert({ brief, state: firstState(brief, await allLeads(db)) }).select().single();
    if (insertError?.code === '23505') throw new UserError(409, 'A hunt is already running. Stop it or wait for it to finish.');
    if (insertError) throw insertError;
    return view(data);
}

async function stop(db) {
    must(await db.from('lead_hunts').update({ status: 'stopped', message: 'You stopped this hunt.', state: {} }).eq('status', 'running'));
    return view(await latestHunt(db));
}

function explain(err) {
    if (err instanceof UserError) return [err.status, err.message];
    if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(err?.code)) return [503, 'The database is not ready. Run supabase_lead_hunter.sql in the Supabase SQL editor first.'];
    return [500, 'Something went wrong on the server. Please try again.'];
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
    try {
        const db = getSupabaseAdmin();
        if (!await adminFromRequest(req, db)) return res.status(401).json({ error: 'Please sign in to the admin area again.' });
        if (!agentReady()) throw new UserError(503, 'The AI agent is not connected yet. Add GEMINI_API_KEY and TAVILY_API_KEY in Vercel. Both are free (see LEAD_HUNTER_SETUP.md).');
        const action = { start: () => start(db, req.body), sync: () => sync(db), stop: () => stop(db) }[req.body?.action];
        if (!action) return res.status(400).json({ error: 'Unknown action' });
        return res.status(200).json({ hunt: await action() });
    } catch (err) {
        const [status, message] = explain(err);
        if (!(err instanceof UserError)) console.error('Lead hunt error:', err);
        return res.status(status).json({ error: message });
    }
}
