import { findDuplicate, loadLeads, saveLeads } from './leadService.js';

/**
 * The lead list, shared between the admin's devices through the crm_leads table.
 * Until supabase_lead_hunter.sql has been run it falls back to this browser only.
 */
const MISSING_TABLE = ['42P01', 'PGRST205'];
const SAVE_DELAY = 600;

export const leadsDb = (supabase) => {
    const run = async (query) => {
        const { data, error } = await query;
        if (error) throw error;
        return data;
    };
    return {
        async fetchAll() {
            const leads = [];
            for (let from = 0; ; from += 1000) {
                const rows = await run(supabase.from('crm_leads').select('id, lead').order('created_at', { ascending: false }).order('id').range(from, from + 999));
                leads.push(...rows.map((r) => ({ ...r.lead, id: r.id })));
                if (rows.length < 1000) return leads;
            }
        },
        upsert: (leads) => run(supabase.from('crm_leads').upsert(leads.map((lead) => ({ id: lead.id, lead })))),
        remove: (ids) => run(supabase.from('crm_leads').delete().in('id', ids)),
    };
};

/** mode: loading, shared, local (table not set up) or error. */
export const createLeadStore = (db, local = { load: loadLeads, save: saveLeads }) => {
    let state = { mode: 'loading', leads: [], saveError: '' };
    let synced = []; // what the database is known to hold
    let timer = null;
    let queue = Promise.resolve();
    const listeners = new Set();
    const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };

    const pending = () => {
        const before = new Map(synced.map((l) => [l.id, l]));
        const ids = new Set(state.leads.map((l) => l.id));
        return { changed: state.leads.filter((l) => before.get(l.id) !== l), removed: synced.filter((l) => !ids.has(l.id)).map((l) => l.id) };
    };

    const flush = () => {
        clearTimeout(timer);
        queue = queue.then(async () => {
            if (state.mode !== 'shared') return;
            const target = state.leads;
            const { changed, removed } = pending();
            try {
                if (changed.length) await db.upsert(changed);
                if (removed.length) await db.remove(removed);
                synced = target;
                if (state.saveError) set({ saveError: '' });
            } catch {
                set({ saveError: 'Your last change is not saved yet. Check your connection; it is saved again with your next change.' });
            }
        });
        return queue;
    };

    /** Moves leads kept in this browser by earlier versions into the shared list. */
    const moveLocal = async (remote) => {
        const old = local.load();
        if (!old.length) return remote;
        const fresh = [];
        const updated = new Map();
        old.forEach((l) => {
            const match = remote.find((r) => r.id === l.id) || findDuplicate([...remote, ...fresh], l);
            if (!match) fresh.push(l);
            else if (l.doNotContact && !match.doNotContact) updated.set(match.id, { ...match, doNotContact: true });
        });
        const all = [...fresh, ...remote].map((l) => updated.get(l.id) || l);
        const changed = all.filter((l) => fresh.some((f) => f.id === l.id) || updated.has(l.id));
        if (changed.length) await db.upsert(changed);
        local.save([]);
        return all;
    };

    const load = async () => {
        try {
            if (state.mode === 'shared') await flush();
            let remote = await db.fetchAll();
            if (state.mode !== 'shared') remote = await moveLocal(remote);
            // Keep edits made while the list was loading
            const { changed, removed } = state.mode === 'shared' ? pending() : { changed: [], removed: [] };
            const edits = new Map(changed.map((l) => [l.id, l]));
            const ids = new Set(remote.map((l) => l.id));
            synced = remote;
            set({
                mode: 'shared',
                leads: [...changed.filter((l) => !ids.has(l.id)), ...remote.filter((l) => !removed.includes(l.id)).map((l) => edits.get(l.id) || l)],
            });
        } catch (err) {
            if (MISSING_TABLE.includes(err?.code)) set({ mode: 'local', leads: local.load() });
            else if (state.mode !== 'shared') set({ mode: 'error' });
        }
    };

    const commit = (leads) => {
        if (state.mode === 'local') {
            const ok = local.save(leads);
            set({ leads, saveError: ok ? '' : 'This browser would not save the change. Export your leads now so nothing is lost.' });
            return;
        }
        set({ leads });
        clearTimeout(timer);
        timer = setTimeout(flush, SAVE_DELAY);
    };

    return {
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
        getSnapshot: () => state,
        load, commit, flush,
    };
};
