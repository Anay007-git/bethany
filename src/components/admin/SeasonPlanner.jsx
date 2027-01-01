import { useCallback, useEffect, useState } from 'react';
import { SupabaseService } from '../../services/SupabaseService';
import { isHighSeason, nightsOf, addDays, say, toDay } from '../../utils/seasons';
import MonthGrid from '../ui/MonthGrid';
import Icon from '../ui/Icon';
import './SeasonPlanner.css';

const KINDS = { peak: 'Peak', normal: 'Normal' };
const span = (s) => {
    const short = { day: 'numeric', month: 'short', ...(s.every_year ? {} : { year: 'numeric' }) };
    return s.starts_on === s.ends_on ? say(s.starts_on, short) : `${say(s.starts_on, short)} to ${say(s.ends_on, short)}`;
};
const blank = { start: '', end: '', kind: 'peak', name: '', every: false };

const Prices = ({ rooms, onSaved, tell }) => {
    const [draft, setDraft] = useState({});
    const [saving, setSaving] = useState(false);
    const value = (r, key) => draft[r.id]?.[key] ?? String(Number(r[key]) || '');
    const set = (r, key, v) => setDraft((d) => ({ ...d, [r.id]: { ...d[r.id], [key]: v.replace(/\D/g, '').slice(0, 6) } }));
    const changed = rooms.filter((r) => draft[r.id] && Object.entries(draft[r.id]).some(([k, v]) => Number(v) !== Number(r[k])));
    const save = async (e) => {
        e.preventDefault();
        const bad = changed.find((r) => Object.values(draft[r.id]).some((v) => !(Number(v) >= 100)));
        if (bad) { tell(`Enter at least ₹100 a night for ${bad.name}.`, true); return; }
        setSaving(true);
        const results = await Promise.all(changed.map((r) => SupabaseService.updateRoom(r.id, Object.fromEntries(Object.entries(draft[r.id]).map(([k, v]) => [k, Number(v)])))));
        setSaving(false);
        const failed = changed.filter((_, i) => !results[i].success || !results[i].data?.length);
        if (failed.length) { tell(`Not saved: ${failed.map((r) => r.name).join(', ')}. Please try again.`, true); return; }
        setDraft({});
        tell('Prices saved. New bookings use them now.');
        window.dispatchEvent(new CustomEvent('bethany:roomsUpdated'));
        await onSaved();
    };
    return (
        <form className="card-panel season-prices" onSubmit={save}>
            <h3>Price per night</h3>
            <p>Each room has two prices. The season of each night decides which one the guest pays.</p>
            <div className="season-table" role="table" aria-label="Price per night">
                <div role="row" className="season-row is-head"><span role="columnheader">Room</span><span role="columnheader"><i className="dot normal" /> Normal</span><span role="columnheader"><i className="dot peak" /> Peak</span></div>
                {rooms.map((r) => (
                    <div role="row" className="season-row" key={r.id}>
                        <strong role="rowheader">{r.name}</strong>
                        {[['price_low_season', 'normal'], ['price_high_season', 'peak']].map(([key, kind]) => (
                            <span role="cell" key={key}><label className="rupees"><b aria-hidden="true">₹</b><input inputMode="numeric" aria-label={`${r.name}, ${kind} price`} value={value(r, key)} onChange={(e) => set(r, key, e.target.value)} /></label></span>
                        ))}
                    </div>
                ))}
            </div>
            <button className="btn-primary" disabled={!changed.length || saving}>{saving ? 'Saving' : 'Save prices'}</button>
        </form>
    );
};

const SeasonPlanner = ({ rooms, onSaved }) => {
    const [state, setState] = useState({ loading: true, ready: true, data: [] });
    const [form, setForm] = useState(blank);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);
    const tell = useCallback((text, bad = false) => setMessage({ text, bad }), []);
    const load = useCallback(async () => {
        const result = await SupabaseService.getSeasons();
        setState({ loading: false, ...result });
    }, []);
    useEffect(() => {
        let live = true;
        SupabaseService.getSeasons().then((result) => { if (live) setState({ loading: false, ...result }); });
        return () => { live = false; };
    }, []);

    const pick = (day) => setForm((f) => (f.start && !f.end && day >= f.start ? { ...f, end: day } : { ...f, start: day, end: '' }));
    const last = form.end || form.start;
    const count = form.start ? nightsOf(form.start, addDays(last, 1)).length : 0;
    const add = async (e) => {
        e.preventDefault();
        setBusy(true);
        const { success, error } = await SupabaseService.addSeason({ kind: form.kind, name: form.name.trim(), starts_on: form.start, ends_on: last, every_year: form.every });
        setBusy(false);
        if (!success) { tell(`Not saved: ${error?.message || 'please try again'}`, true); return; }
        tell(`${span({ starts_on: form.start, ends_on: last, every_year: form.every })} is now ${form.kind} season.`);
        setForm({ ...blank, kind: form.kind });
        load();
    };
    const remove = async (s) => {
        if (!window.confirm(`Remove "${s.name || KINDS[s.kind]}" (${span(s)})? Those nights go back to the season underneath.`)) return;
        const { success } = await SupabaseService.deleteSeason(s.id);
        tell(success ? 'Removed.' : 'Could not remove it. Please try again.', !success);
        load();
    };

    const today = toDay(new Date()), peakToday = isHighSeason(today);
    if (state.loading) return <div className="card-panel"><p>Loading seasons</p></div>;
    return (
        <div className="seasons">
            {!state.ready && (
                <div className="season-alert" role="alert">
                    <strong>One step left before you can change dates.</strong> Open supabase_seasons.sql from the project, paste it into the Supabase SQL Editor and press Run, then refresh this page. Until then the old dates apply: normal from 15 June to 15 September, peak the rest of the year.
                </div>
            )}
            {message && <p className={`season-message ${message.bad ? 'is-bad' : ''}`} role="status">{message.text}</p>}
            <section className="card-panel season-calendar">
                <div className="season-head">
                    <div><h3>Season calendar</h3><p>Click the first day, then the last day, and choose the season.</p></div>
                    <ul><li><i className="dot peak" /> Peak</li><li><i className="dot normal" /> Normal</li></ul>
                </div>
                <MonthGrid start={form.start} end={form.end} months={window.innerWidth >= 1100 ? 2 : 1} onPick={pick} toneFor={(day) => (isHighSeason(day) ? 'tone-peak' : 'tone-normal')} />
                <form className="season-form" onSubmit={add}>
                    <p className="season-picked">{form.start ? <><strong>{span({ starts_on: form.start, ends_on: last })}</strong> {count} {count === 1 ? 'night' : 'nights'}</> : `Today is ${peakToday ? 'peak' : 'normal'} season. Choose dates to change.`}</p>
                    <fieldset className="season-kind"><legend className="sr-only">Season</legend>
                        {Object.entries(KINDS).map(([kind, label]) => <label key={kind} className={`is-${kind}`}><input type="radio" name="kind" checked={form.kind === kind} onChange={() => setForm((f) => ({ ...f, kind }))} /><span>{label}</span></label>)}
                    </fieldset>
                    <input className="form-input season-name" aria-label="Name, optional" maxLength={80} placeholder="Name, for example Puja holidays" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                    <label className="season-every"><input type="checkbox" checked={form.every} onChange={(e) => setForm((f) => ({ ...f, every: e.target.checked }))} /> Every year</label>
                    <button className="btn-primary" disabled={!form.start || busy || !state.ready}>{busy ? 'Saving' : `Set as ${form.kind}`}</button>
                </form>
            </section>
            <Prices rooms={rooms} onSaved={onSaved} tell={tell} />
            <section className="card-panel season-list">
                <h3>Your dates</h3>
                <p>If two entries cover the same night, the one higher up decides. Nights not listed are normal.</p>
                {state.data.length === 0 && state.ready && <p className="season-none">No dates yet, so every night is charged at the normal price.</p>}
                <ul>
                    {state.data.map((s) => (
                        <li key={s.id}>
                            <i className={`dot ${s.kind}`} />
                            <div><strong>{s.name || `${KINDS[s.kind]} season`}</strong><span>{KINDS[s.kind]}, {span(s)}{s.every_year ? ', every year' : ''}</span></div>
                            <button type="button" aria-label={`Remove ${s.name || span(s)}`} onClick={() => remove(s)}><Icon name="trash" size={17} /></button>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
};

export default SeasonPlanner;
