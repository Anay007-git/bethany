import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Icon from '../ui/Icon';
import HuntAgent from './HuntAgent';
import { supabase } from '../../services/supabase';
import { createLeadStore, leadsDb } from '../../services/leadStore';
import {
    CITIES, SEGMENTS, SOCIAL_SEARCHES, SOURCES, STAGES, draftMessage, findDuplicate, huntBusinesses, isWhatsAppable,
    lapsedGuests, leadsFromCsv, leadsToCsv, lostEnquiries, mailLink, mergeLeads, safeUrl, scoreLead, whatsappLink,
} from '../../services/leadService';

const TABS = [
    { id: 'agent', icon: 'sparkle', label: 'AI agent', note: 'Finds and checks leads' },
    { id: 'osm', icon: 'building', label: 'Businesses', note: 'Agents, companies, schools' },
    { id: 'enquiry', icon: 'clock', label: 'Lost enquiries', note: 'Asked, never stayed' },
    { id: 'lapsed', icon: 'users', label: 'Past guests', note: 'Not back in 6 months' },
    { id: 'social', icon: 'globe', label: 'Social', note: 'People asking online' },
    { id: 'add', icon: 'upload', label: 'Import or add', note: 'CSV or by hand' },
];

const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const segmentLabel = (id) => (id === 'guest' ? 'Guest' : SEGMENTS.find((s) => s.id === id)?.label || 'General');
const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const isDue = (l) => l.followUp && l.followUp <= todayISO() && !['won', 'lost'].includes(l.stage) && !l.doNotContact;

const Score = ({ value }) => (
    <span className={`lh-score ${value >= 70 ? 'hot' : value >= 45 ? 'warm' : ''}`} title={`Fit score ${value} out of 100`}>{value}</span>
);

const BLANK = { name: '', contact: '', phone: '', email: '', website: '', city: '', segment: '', notes: '' };

const AddForm = ({ source, onAdd }) => {
    const [form, setForm] = useState(BLANK);
    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
    return (
        <form
            className="lh-form"
            onSubmit={(e) => {
                e.preventDefault();
                if (onAdd([{ ...form, source }])) setForm(BLANK);
            }}
        >
            <label>Name or business<input required value={form.name} onChange={set('name')} /></label>
            <label>Phone<input type="tel" value={form.phone} onChange={set('phone')} /></label>
            <label>Email<input type="email" value={form.email} onChange={set('email')} /></label>
            <label>City<input value={form.city} onChange={set('city')} /></label>
            {source === 'social' && <label>Link to the post<input type="url" placeholder="https://" value={form.website} onChange={set('website')} /></label>}
            {source === 'manual' && (
                <label>Type
                    <select value={form.segment} onChange={set('segment')}>
                        <option value="">General</option>
                        {SEGMENTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                </label>
            )}
            <label className="wide">Notes<input value={form.notes} onChange={set('notes')} /></label>
            <button type="submit" className="btn-primary"><Icon name="plus" size={16} /> Add lead</button>
        </form>
    );
};

const LeadPanel = ({ lead, onChange, onRemove, onClose }) => {
    const [message, setMessage] = useState(() => draftMessage(lead, window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? '' : window.location.origin));
    const ref = useRef(null);
    useEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    const reached = (channel) => onChange({
        stage: lead.stage === 'new' ? 'contacted' : lead.stage,
        activity: [{ at: new Date().toISOString(), text: `Opened ${channel} message` }, ...(lead.activity || [])],
    });
    const { reasons } = scoreLead(lead);
    const canWhatsApp = !lead.doNotContact && isWhatsAppable(lead.phone);
    const canEmail = !lead.doNotContact && lead.email;

    return (
        <dialog ref={ref} className="lh-panel" aria-label={`Lead: ${lead.name}`} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="lh-panel-body">
                <header>
                    <Score value={lead.score} />
                    <div><h2>{lead.name}</h2><p>{[segmentLabel(lead.segment), lead.city, SOURCES[lead.source]].filter(Boolean).join(', ')}</p></div>
                    <button type="button" className="console-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
                </header>

                <ul className="lh-contacts">
                    {lead.phone && <li><Icon name="phone" size={17} /><a href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}>{lead.phone}</a></li>}
                    {lead.email && <li><Icon name="mail" size={17} />{lead.email}</li>}
                    {lead.website && <li><Icon name="globe" size={17} /><a href={lead.website} target="_blank" rel="noreferrer">{lead.website.replace(/^https?:\/\/(www\.)?|\/$/g, '')}</a></li>}
                    {lead.source === 'agent' && lead.segment === 'guest' && <li><Icon name="chat" size={17} />Reply on their public post, using the link above</li>}
                    {lead.source === 'osm' && <li><Icon name="pin" size={17} /><a href={lead.sourceRef} target="_blank" rel="noreferrer">Where this came from</a></li>}
                </ul>

                {lead.evidence && (
                    <div className="lh-evidence">
                        <h3>Proof the agent found</h3>
                        <blockquote>{lead.evidence.quote}</blockquote>
                        <p>
                            <a href={safeUrl(lead.evidence.url)} target="_blank" rel="noreferrer">See the page</a>
                            {lead.evidence.contactUrl && lead.evidence.contactUrl !== lead.evidence.url && <> and <a href={safeUrl(lead.evidence.contactUrl)} target="_blank" rel="noreferrer">where the contact details are</a></>}
                            . {lead.evidence.postedOn ? `Posted ${day(lead.evidence.postedOn)}. ` : ''}Checked {day(lead.evidence.checkedAt)}.
                        </p>
                    </div>
                )}

                <div className="lh-form">
                    <label>Stage
                        <select value={lead.stage} onChange={(e) => onChange({ stage: e.target.value })}>
                            {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </select>
                    </label>
                    <label>Follow up on<input type="date" value={lead.followUp} onChange={(e) => onChange({ followUp: e.target.value })} /></label>
                    <label className="wide">Notes<textarea rows="2" value={lead.notes} onChange={(e) => onChange({ notes: e.target.value })} /></label>
                </div>

                <h3>Message</h3>
                {lead.doNotContact ? <p className="lh-note">This person asked not to be contacted, so messaging is switched off.</p> : (
                    <>
                        <textarea className="lh-message" rows="9" aria-label="Message text" value={message} onChange={(e) => setMessage(e.target.value)} />
                        <div className="lh-send">
                            {canWhatsApp && <a className="btn-primary" href={whatsappLink(lead, message)} target="_blank" rel="noreferrer" onClick={() => reached('WhatsApp')}><Icon name="chat" size={16} /> Open in WhatsApp</a>}
                            {canEmail && <a className={canWhatsApp ? 'btn-secondary' : 'btn-primary'} href={mailLink(lead, message)} onClick={() => reached('email')}><Icon name="mail" size={16} /> Open in email</a>}
                            {!canWhatsApp && !canEmail && <p className="lh-note">No mobile number or email yet. {lead.segment === 'guest' && lead.website ? 'Copy the message above and reply on their post.' : lead.phone ? 'Try calling.' : lead.website ? 'Check their website for one.' : ''}</p>}
                        </div>
                    </>
                )}

                <h3>Why this score</h3>
                <ul className="lh-reasons">{reasons.map((r) => <li key={r.why}><span>{r.why}</span><b>+{r.points}</b></li>)}</ul>

                {lead.activity?.length > 0 && (
                    <>
                        <h3>Activity</h3>
                        <ul className="lh-reasons">{lead.activity.map((a) => <li key={a.at}><span>{a.text}</span><time dateTime={a.at}>{new Date(a.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time></li>)}</ul>
                    </>
                )}

                <footer>
                    <label className="lh-check"><input type="checkbox" checked={lead.doNotContact} onChange={(e) => onChange({ doNotContact: e.target.checked })} /> Do not contact</label>
                    <button type="button" className="btn-danger" onClick={onRemove}><Icon name="trash" size={16} /> Delete lead</button>
                </footer>
            </div>
        </dialog>
    );
};

const LeadHunter = ({ allBookings }) => {
    const [store] = useState(() => createLeadStore(leadsDb(supabase)));
    const { mode, leads, saveError } = useSyncExternalStore(store.subscribe, store.getSnapshot);
    useEffect(() => {
        store.load();
        window.addEventListener('pagehide', store.flush);
        return () => { window.removeEventListener('pagehide', store.flush); store.flush(); };
    }, [store]);
    const [tab, setTab] = useState('agent');
    const [segmentId, setSegmentId] = useState('travel');
    const [city, setCity] = useState('Kolkata');
    const [radius, setRadius] = useState(15);
    const [hunt, setHunt] = useState({ state: 'idle', results: [], error: '' });
    const [picked, setPicked] = useState(new Set());
    const [notice, setNotice] = useState(null);
    const [stage, setStage] = useState('all');
    const [query, setQuery] = useState('');
    const [openId, setOpenId] = useState(null);

    const commit = store.commit;

    const results = useMemo(() => {
        if (tab === 'osm') return hunt.results;
        if (tab === 'enquiry') return lostEnquiries(allBookings);
        if (tab === 'lapsed') return lapsedGuests(allBookings);
        return [];
    }, [tab, hunt.results, allBookings]);
    const fresh = useMemo(() => results.filter((r) => !findDuplicate(leads, r)), [results, leads]);

    const switchTab = (id) => { setTab(id); setPicked(new Set()); setNotice(null); };

    const runHunt = async (e) => {
        e.preventDefault();
        setNotice(null);
        setPicked(new Set());
        setHunt({ state: 'busy', results: [], error: '' });
        try {
            setHunt({ state: 'done', results: await huntBusinesses({ segmentId, cityName: city, radiusKm: radius }), error: '' });
        } catch (err) {
            setHunt({ state: 'done', results: [], error: err.message });
        }
    };

    const addLeads = (candidates) => {
        const merged = mergeLeads(leads, candidates);
        setNotice(null);
        if (merged.added) commit(merged.leads);
        setPicked(new Set());
        const skipped = merged.skipped ? ` ${merged.skipped} already in your list.` : '';
        setNotice((n) => n || { bad: !merged.added, text: `${merged.added} ${merged.added === 1 ? 'lead' : 'leads'} added.${skipped}` });
        return merged.added > 0;
    };

    const importFile = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
            addLeads(leadsFromCsv(await file.text()));
        } catch (err) {
            setNotice({ bad: true, text: err.message });
        }
    };

    const exportCsv = () => {
        const url = URL.createObjectURL(new Blob(['\uFEFF', leadsToCsv(leads)], { type: 'text/csv' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `bethany_leads_${todayISO()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const update = (id, patch) => commit(leads.map((l) => {
        if (l.id !== id) return l;
        const next = { ...l, ...patch };
        return { ...next, score: scoreLead(next).score };
    }));
    const remove = (lead) => {
        if (!window.confirm(`Delete ${lead.name}? This cannot be undone. To stop messages but keep the record, use "Do not contact" instead.`)) return;
        setOpenId(null);
        commit(leads.filter((l) => l.id !== lead.id));
    };

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return leads
            .filter((l) => (stage === 'all' || (stage === 'due' ? isDue(l) : l.stage === stage)))
            .filter((l) => !q || [l.name, l.phone, l.email, l.city, l.notes].some((v) => (v || '').toLowerCase().includes(q)))
            .sort((a, b) => Number(isDue(b)) - Number(isDue(a)) || b.score - a.score);
    }, [leads, stage, query]);

    const open = leads.find((l) => l.id === openId);
    const allPicked = fresh.length > 0 && picked.size === fresh.length;
    const keyOf = (r) => r.sourceRef;

    if (mode === 'loading') return <div className="lh"><p className="ov-empty" role="status">Loading your leads…</p></div>;
    if (mode === 'error') {
        return (
            <div className="lh"><div className="lh-alert" role="alert">Your leads could not be loaded. Check your connection. <button type="button" className="btn-secondary" onClick={store.load}>Try again</button></div></div>
        );
    }

    return (
        <div className="lh">
            {saveError && <p className="lh-alert" role="alert">{saveError}</p>}
            <section className="lh-hunt">
                <div className="lh-tabs" role="tablist" aria-label="Where to look">
                    {TABS.map((t) => (
                        <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => switchTab(t.id)}>
                            <Icon name={t.icon} size={22} />
                            <span><b>{t.label}</b><small>{t.note}</small></span>
                        </button>
                    ))}
                </div>

                <div className="lh-source">
                    {tab === 'agent' && <HuntAgent onSaved={store.load} />}

                    {tab === 'osm' && (
                        <form className="lh-form lh-search" onSubmit={runHunt}>
                            <label>Looking for
                                <select value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
                                    {SEGMENTS.map((s) => <option key={s.id} value={s.id}>{s.label} ({s.hint.toLowerCase()})</option>)}
                                </select>
                            </label>
                            <label>Near
                                <input required list="lh-cities" value={city} onChange={(e) => setCity(e.target.value)} />
                                <datalist id="lh-cities">{CITIES.map((c) => <option key={c.name} value={c.name} />)}</datalist>
                            </label>
                            <label>Within
                                <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
                                    {[5, 15, 30, 50].map((r) => <option key={r} value={r}>{r} km</option>)}
                                </select>
                            </label>
                            <button type="submit" className="btn-primary" disabled={hunt.state === 'busy'}>
                                <Icon name="target" size={17} /> {hunt.state === 'busy' ? 'Searching…' : 'Find clients'}
                            </button>
                        </form>
                    )}
                    {tab === 'osm' && hunt.state === 'idle' && <p className="lh-note">Finds businesses that publish their own phone, email or website on OpenStreetMap. Only the city and business type are sent.</p>}
                    {tab === 'osm' && hunt.state === 'busy' && <p className="lh-note" role="status">Searching around {city}. Big cities can take up to half a minute.</p>}
                    {tab === 'osm' && hunt.error && <p className="lh-alert" role="alert">{hunt.error}</p>}
                    {tab === 'osm' && hunt.state === 'done' && !hunt.error && hunt.results.length === 0 && <p className="lh-note">Nothing with contact details in that area. Try a wider radius or another type of client.</p>}
                    {tab === 'enquiry' && <p className="lh-note">People who asked for dates but never had a confirmed stay. {results.length === 0 && 'There are none right now.'}</p>}
                    {tab === 'lapsed' && <p className="lh-note">Guests whose last stay was over six months ago, with nothing booked ahead. {results.length === 0 && 'There are none right now.'}</p>}

                    {tab === 'social' && (
                        <>
                            <p className="lh-note">Each link opens a Google search of the past month. When you find someone planning a trip, save them below.</p>
                            <div className="lh-social">
                                {SOCIAL_SEARCHES.map((s) => (
                                    <a key={s.label} href={s.url} target="_blank" rel="noreferrer"><b>{s.label}</b><small>{s.note}</small><Icon name="arrow" size={17} /></a>
                                ))}
                            </div>
                            <AddForm key="social" source="social" onAdd={addLeads} />
                        </>
                    )}

                    {tab === 'add' && (
                        <>
                            <div className="lh-import">
                                <label className="btn-secondary lh-file"><Icon name="upload" size={16} /> Choose a CSV file<input type="file" accept=".csv,text/csv" onChange={importFile} /></label>
                                <p className="lh-note">Needs a Name or Company column. Phone, Email, City, Website and Notes are read too.</p>
                            </div>
                            <AddForm key="manual" source="manual" onAdd={addLeads} />
                        </>
                    )}

                    {notice && <p className={notice.bad ? 'lh-alert' : 'lh-ok'} role="status">{notice.text}</p>}

                    {results.length > 0 && fresh.length === 0 && <p className="lh-note">Everyone found here is already in your list.</p>}
                    {fresh.length > 0 && (
                        <>
                            <div className="lh-results-bar">
                                <label className="lh-check">
                                    <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(fresh.map(keyOf)))} />
                                    {fresh.length} new {fresh.length === 1 ? 'person' : 'contacts'} found
                                </label>
                                <button type="button" className="btn-primary" disabled={!picked.size} onClick={() => addLeads(fresh.filter((r) => picked.has(keyOf(r))))}>
                                    <Icon name="plus" size={16} /> Add {picked.size || ''} to my leads
                                </button>
                            </div>
                            <ul className="lh-results">
                                {fresh.map((r) => (
                                    <li key={keyOf(r)}>
                                        <label>
                                            <input
                                                type="checkbox"
                                                checked={picked.has(keyOf(r))}
                                                onChange={() => {
                                                    const next = new Set(picked);
                                                    if (!next.delete(keyOf(r))) next.add(keyOf(r));
                                                    setPicked(next);
                                                }}
                                            />
                                            <span><b>{r.name}</b><small>{[r.phone, r.email, !r.phone && !r.email && r.website.replace(/^https?:\/\//, '')].filter(Boolean).join(', ')}</small>{r.notes && <small>{r.notes}</small>}</span>
                                            <Score value={r.score} />
                                        </label>
                                    </li>
                                ))}
                            </ul>
                            {tab === 'osm' && <p className="lh-credit">Data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>}
                        </>
                    )}
                </div>
            </section>

            <section className="lh-pipeline">
                <header>
                    <div><h2>My leads</h2><p>{mode === 'shared' ? 'Shared across your devices. Only admins can see them.' : 'Saved in this browser only. Run supabase_lead_hunter.sql in Supabase to share them across devices.'}</p></div>
                    <label className="console-search"><Icon name="search" size={18} /><input type="search" aria-label="Search leads" placeholder="Search leads" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
                    <button type="button" className="btn-secondary" onClick={exportCsv} disabled={!leads.length}><Icon name="download" size={16} /> Export</button>
                </header>
                <div className="ov-filter" role="group" aria-label="Filter leads by stage">
                    {[{ id: 'all', label: 'All' }, { id: 'due', label: 'Follow up now' }, ...STAGES].map((s) => (
                        <button key={s.id} type="button" aria-pressed={stage === s.id} className={stage === s.id ? 'active' : ''} onClick={() => setStage(s.id)}>
                            {s.label} <span>{s.id === 'all' ? leads.length : leads.filter((l) => (s.id === 'due' ? isDue(l) : l.stage === s.id)).length}</span>
                        </button>
                    ))}
                </div>

                {visible.length === 0 ? (
                    <p className="ov-empty">{leads.length ? 'No leads match this filter.' : 'No leads yet. Pick a source above, choose the people you want and add them here.'}</p>
                ) : (
                    <div className="table-responsive">
                        <table className="admin-table">
                            <thead><tr><th>Score</th><th>Lead</th><th>Contact</th><th>Source</th><th>Stage</th><th>Follow up</th><th><span className="sr-only">Open</span></th></tr></thead>
                            <tbody>
                                {visible.map((l) => (
                                    <tr key={l.id}>
                                        <td><Score value={l.score} /></td>
                                        <td><strong>{l.name}</strong><small>{[segmentLabel(l.segment), l.city].filter(Boolean).join(', ')}</small></td>
                                        <td>{l.phone || l.email || (l.evidence?.postedOn ? 'Public post' : l.website ? 'Website only' : 'None yet')}{l.phone && l.email && <small>{l.email}</small>}</td>
                                        <td>{SOURCES[l.source]}</td>
                                        <td>
                                            <select className={`lh-stage ${l.stage}`} aria-label={`Stage for ${l.name}`} value={l.stage} onChange={(e) => update(l.id, { stage: e.target.value })}>
                                                {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                                            </select>
                                            {l.doNotContact && <small>Do not contact</small>}
                                        </td>
                                        <td>{l.followUp ? <span className={isDue(l) ? 'lh-due' : ''}>{new Date(`${l.followUp}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span> : 'Not set'}</td>
                                        <td><button type="button" className="btn-secondary" onClick={() => setOpenId(l.id)} aria-label={`Open ${l.name}`}>Open</button></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {open && <LeadPanel key={open.id} lead={open} onChange={(patch) => update(open.id, patch)} onRemove={() => remove(open)} onClose={() => setOpenId(null)} />}
        </div>
    );
};

export default LeadHunter;
