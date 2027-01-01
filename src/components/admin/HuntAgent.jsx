import { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';
import { CITIES, SEGMENTS } from '../../services/leadService';
import { callHunt } from '../../services/huntService';

const KINDS = [...SEGMENTS, { id: 'guest', label: 'Travellers', hint: 'Asking online for a stay' }];
const STEP = {
    search: { icon: 'search', label: 'Searched' },
    read: { icon: 'globe', label: 'Read' },
    checking: { icon: 'clock', label: 'Checking' },
    saved: { icon: 'check', label: 'Saved' },
    rejected: { icon: 'close', label: 'Turned down' },
};
const STATUS = { running: 'Hunting now', done: 'Finished', limit: 'Free allowance used up', stopped: 'Stopped', failed: 'Ended early' };
const POLL_MS = 3000;
const shortUrl = (url) => url.replace(/^https?:\/\/(www\.)?|\/$/g, '');

const HuntAgent = ({ onSaved }) => {
    const [hunt, setHunt] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('sync');
    const [form, setForm] = useState({ segments: ['travel', 'corporate', 'guest'], area: 'Kolkata', note: '', target: 10 });
    const [tick, setTick] = useState(0);
    const savedRef = useRef(null);
    const onSavedRef = useRef(onSaved);
    useEffect(() => { onSavedRef.current = onSaved; }, [onSaved]);

    const running = hunt?.status === 'running';

    // Reads progress on opening, then every few seconds while a hunt is running. tick moves the loop on after each answer.
    useEffect(() => {
        let live = true;
        const timer = setTimeout(async () => {
            try {
                const next = await callHunt('sync');
                if (!live) return;
                setHunt(next);
                setError('');
            } catch (err) {
                if (live) setError(err.message);
            }
            if (live) {
                setBusy((b) => (b === 'sync' ? '' : b));
                setTick((t) => t + 1);
            }
        }, tick === 0 ? 0 : POLL_MS);
        if (tick > 0 && !running) clearTimeout(timer);
        return () => { live = false; clearTimeout(timer); };
    }, [tick, running]);

    useEffect(() => {
        if (!hunt) return;
        const key = `${hunt.id}:${hunt.saved}`;
        if (savedRef.current && savedRef.current !== key && hunt.saved > 0) onSavedRef.current();
        savedRef.current = key;
    }, [hunt]);

    const act = async (action, brief) => {
        setBusy(action);
        setError('');
        try {
            setHunt(await callHunt(action, brief));
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy('');
        }
    };
    const toggle = (id) => setForm((f) => ({ ...f, segments: f.segments.includes(id) ? f.segments.filter((s) => s !== id) : [...f.segments, id] }));
    const steps = hunt?.steps || [];
    const turnedDown = steps.filter((s) => s.kind === 'rejected').length;

    return (
        <>
            <p className="lh-note">The AI agent searches the web, reads the pages it finds and keeps only leads it can back up. Phone numbers and emails are checked against the page before a lead is saved. It never contacts anyone. It uses free services from Google and Tavily, so do not type guest details here.</p>

            {!running && (
                <form className="lh-form" onSubmit={(e) => { e.preventDefault(); act('start', form); }}>
                    <fieldset className="lh-kinds">
                        <legend>Who to find</legend>
                        {KINDS.map((k) => (
                            <label key={k.id}>
                                <input type="checkbox" checked={form.segments.includes(k.id)} onChange={() => toggle(k.id)} />
                                <span><b>{k.label}</b><small>{k.hint}</small></span>
                            </label>
                        ))}
                    </fieldset>
                    <label>Based in
                        <input required maxLength={120} list="ha-cities" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
                        <datalist id="ha-cities">{CITIES.map((c) => <option key={c.name} value={c.name} />)}</datalist>
                    </label>
                    <label>Stop after
                        <select value={form.target} onChange={(e) => setForm({ ...form, target: Number(e.target.value) })}>
                            {[5, 10, 20].map((n) => <option key={n} value={n}>{n} leads</option>)}
                        </select>
                    </label>
                    <label className="wide">Anything else it should know (optional)
                        <input maxLength={500} placeholder="For example: groups travelling in October, or agents who sell Sikkim tours" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                    </label>
                    <button type="submit" className="btn-primary" disabled={Boolean(busy) || !form.segments.length}>
                        <Icon name="sparkle" size={17} /> {busy === 'start' ? 'Starting…' : 'Start the hunt'}
                    </button>
                </form>
            )}

            {error && <p className="lh-alert" role="alert">{error}</p>}

            {hunt && (
                <section className="ha-run" aria-label="Latest hunt">
                    <header>
                        <div>
                            <h3 role="status" className={running ? 'live' : ''}>{STATUS[hunt.status]}</h3>
                            <p>{hunt.brief.area}, {new Date(hunt.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
                        </div>
                        <dl>
                            <div><dt>Saved</dt><dd>{hunt.saved}</dd></div>
                            <div><dt>Turned down</dt><dd>{turnedDown}</dd></div>
                            <div><dt>Searches</dt><dd>{steps.filter((s) => s.kind === 'search').length}</dd></div>
                        </dl>
                        {running && <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={() => act('stop')}><Icon name="pause" size={16} /> {busy === 'stop' ? 'Stopping…' : 'Stop'}</button>}
                    </header>
                    {hunt.message && <p className="ha-summary">{hunt.message}</p>}
                    {running && <p className="lh-note">{hunt.waiting ? 'Waiting a moment for the free limit to refill. It carries on by itself.' : 'This can take several minutes.'} Keep this page open: if you leave, the hunt pauses and carries on when you come back.</p>}
                    {steps.length > 0 && (
                        <ol className="ha-steps" tabIndex={0} aria-label="What the agent did, newest first">
                            {[...steps].reverse().map((s) => (
                                <li key={s.id} className={s.kind}>
                                    <Icon name={STEP[s.kind].icon} size={16} />
                                    <span><b>{STEP[s.kind].label}</b> {s.kind === 'read' ? shortUrl(s.text) : s.text}{s.detail && <small>{s.detail}</small>}</span>
                                </li>
                            ))}
                        </ol>
                    )}
                </section>
            )}
        </>
    );
};

export default HuntAgent;
