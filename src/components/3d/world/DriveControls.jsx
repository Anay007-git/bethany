import { useEffect, useRef, useState } from 'react';
import Icon from '../../ui/Icon';
import { createSound } from './sound';
import { PLACES, STORY_EPILOGUE, STORY_INTRO } from './places';
import { WILDLIFE } from './wildlife';

const DRIVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

/* Thumb stick for touch screens: up and down for the pedals, sideways to steer */
const Stick = ({ onSteer }) => {
    const knob = useRef(null);
    const move = (e) => {
        const box = e.currentTarget.getBoundingClientRect(), half = box.width / 2;
        let x = (e.clientX - box.left - half) / half, y = (e.clientY - box.top - half) / half;
        const far = Math.hypot(x, y);
        if (far > 1) { x /= far; y /= far; }
        onSteer({ x, y });
        knob.current.style.transform = `translate(${x * 38}px, ${y * 38}px)`;
    };
    const end = () => { onSteer({ x: 0, y: 0 }); knob.current.style.transform = ''; };
    return (
        <div className="drive-stick" aria-hidden="true" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
            onPointerMove={(e) => { if (e.buttons) move(e); }} onPointerUp={end} onPointerCancel={end}>
            <span ref={knob} />
        </div>
    );
};

/* Speed and gear, written straight to the page so nothing re-renders 60 times a second */
const Dial = ({ sim, sound }) => {
    const speed = useRef(null), gear = useRef(null), needle = useRef(null), on = useRef(sound);
    useEffect(() => { on.current = sound; }, [sound]);
    useEffect(() => {
        const audio = createSound();
        let frame, shown = '';
        const loop = () => {
            const s = sim.current, now = String(Math.round(Math.abs(s.speed) * 3.6));
            if (now !== shown) { shown = now; speed.current.textContent = now; }
            gear.current.textContent = s.gear < 0 ? 'R' : Math.abs(s.speed) < 0.2 ? 'N' : s.gear;
            needle.current.style.strokeDashoffset = 100 - s.rpm * 100;
            audio?.update(s, on.current && !document.hidden);
            frame = requestAnimationFrame(loop);
        };
        const quiet = () => { if (document.hidden) audio?.update(sim.current, false); };
        const wake = () => { if (on.current) audio?.wake(); };
        document.addEventListener('visibilitychange', quiet);
        window.addEventListener('pointerup', wake);
        loop();
        return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', quiet); window.removeEventListener('pointerup', wake); audio?.close(); };
    }, [sim]);
    return (
        <div className="drive-dial" aria-hidden="true">
            <svg viewBox="0 0 120 120"><path d="M26 94a48 48 0 1 1 68 0" pathLength="100" /><path ref={needle} className="is-revs" d="M26 94a48 48 0 1 1 68 0" pathLength="100" /></svg>
            <p><strong ref={speed}>0</strong>km/h</p><span ref={gear}>N</span>
        </div>
    );
};

const DriveControls = ({ sim, onSteer, place, seenIds = [], spottedIds = [], recentAnimal, onDismissAnimal, night, onNight, onLeave, onOpen }) => {
    const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches);
    const [moved, setMoved] = useState(false);
    const [sound, setSound] = useState(true);
    const [journalOpen, setJournalOpen] = useState(false);
    const [introDismissed, setIntroDismissed] = useState(false);
    const [epilogueDismissed, setEpilogueDismissed] = useState(false);
    const exit = useRef(null);
    const open = useRef(null);
    const seen = seenIds.length;
    const total = PLACES.length;
    const spotted = spottedIds.length;
    const animalTotal = WILDLIFE.length;
    const allComplete = seen === total && spotted === animalTotal;

    useEffect(() => { open.current = place ? () => onOpen(place.id) : null; }, [place, onOpen]);

    useEffect(() => {
        const keys = sim.current.keys;
        exit.current.focus({ preventScroll: true });
        const down = (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.code === 'Escape') {
                if (journalOpen) { setJournalOpen(false); return; }
                onLeave();
                return;
            }
            if (e.code === 'KeyJ') {
                e.preventDefault();
                setJournalOpen((v) => !v);
                return;
            }
            const onButton = e.target.closest?.('button') && e.target !== exit.current;
            if (e.code === 'Enter' && open.current && !onButton && !journalOpen) { e.preventDefault(); open.current(); return; }
            if (!DRIVE_KEYS.includes(e.code) || (e.code === 'Space' && onButton)) return;
            e.preventDefault();
            keys.add(e.code);
            setMoved(true);
            setIntroDismissed(true);
        };
        const up = (e) => { if (e.code === 'Space' && keys.has('Space')) e.preventDefault(); keys.delete(e.code); };
        const clear = () => keys.clear();
        window.addEventListener('keydown', down);
        window.addEventListener('keyup', up);
        window.addEventListener('blur', clear);
        return () => {
            window.removeEventListener('keydown', down);
            window.removeEventListener('keyup', up);
            window.removeEventListener('blur', clear);
        };
    }, [sim, onLeave, journalOpen]);

    const handleSteer = (val) => {
        if (Math.hypot(val.x, val.y) > 0.15) {
            setMoved(true);
            setIntroDismissed(true);
        }
        onSteer(val);
    };

    return (
        <div className="drive" role="group" aria-label="Drive around the hill">
            <div className="drive-top">
                <button type="button" className="drive-pill" ref={exit} onClick={onLeave}>
                    <Icon name="close" size={18} /> <span>Leave<i> the jeep</i></span>
                </button>
                <button
                    type="button"
                    className={`drive-pill drive-journal-btn ${journalOpen ? 'is-open' : ''}`}
                    onClick={() => setJournalOpen((v) => !v)}
                    aria-expanded={journalOpen}
                    aria-label="Open hill journal"
                >
                    <Icon name="pin" size={17} />
                    <span>{seen}/{total} stops · {spotted}/{animalTotal} wildlife</span>
                </button>
                <div className="drive-top-actions">
                    <button type="button" className="drive-pill" onClick={() => setSound(!sound)} aria-pressed={sound} aria-label="Engine sound">
                        <Icon name={sound ? 'sound' : 'mute'} size={18} />
                    </button>
                    <button type="button" className="drive-pill" onClick={onNight} aria-pressed={night}>
                        <Icon name={night ? 'sun' : 'moon'} size={18} /> <span>{night ? 'Morning' : 'Nightfall'}</span>
                    </button>
                </div>
            </div>

            {!introDismissed && !place && !journalOpen && !recentAnimal && (
                <div className="drive-story-intro" role="status">
                    <div>
                        <span className="drive-kicker">Hill Story</span>
                        <strong>{STORY_INTRO.title}</strong>
                        <p>{STORY_INTRO.text}</p>
                    </div>
                    <button type="button" onClick={() => setIntroDismissed(true)}>Start drive</button>
                </div>
            )}

            {recentAnimal && !journalOpen && (
                <div className="drive-sighting" key={recentAnimal.stamp} role="status" aria-live="polite">
                    <span className="drive-sighting-dot" style={{ background: recentAnimal.colour }} aria-hidden="true" />
                    <div>
                        <span className="drive-kicker">{recentAnimal.isNew ? 'New Wildlife Sighting' : 'Nearby on the Ridge'}</span>
                        <strong>{recentAnimal.name} <em>({recentAnimal.localName})</em></strong>
                        <p>{recentAnimal.fact}</p>
                    </div>
                    <button type="button" onClick={onDismissAnimal} aria-label="Dismiss wildlife note">
                        <Icon name="close" size={16} />
                    </button>
                </div>
            )}

            {allComplete && !epilogueDismissed && !journalOpen && !place && (
                <div className="drive-epilogue" role="status" aria-live="polite">
                    <span className="drive-kicker">Story Complete · {total}/{total} Stops · {animalTotal}/{animalTotal} Wildlife</span>
                    <strong>{STORY_EPILOGUE.title}</strong>
                    <p>{STORY_EPILOGUE.text}</p>
                    <div className="drive-epilogue-actions">
                        <button type="button" className="is-secondary" onClick={onNight}>{night ? 'Back to morning' : 'Light the nightfall'}</button>
                        <button type="button" onClick={() => onOpen('booking')}>Check dates</button>
                        <button type="button" className="is-ghost" onClick={() => setEpilogueDismissed(true)}>Keep driving</button>
                    </div>
                </div>
            )}

            {journalOpen && (
                <div className="drive-journal" role="dialog" aria-label="Hill Story and Wildlife Journal">
                    <div className="drive-journal-head">
                        <div>
                            <span className="drive-kicker">Field Journal</span>
                            <h3>Bethany Hill &amp; Darjeeling Wildlife</h3>
                        </div>
                        <button type="button" onClick={() => setJournalOpen(false)} aria-label="Close journal">
                            <Icon name="close" size={18} />
                        </button>
                    </div>

                    <div className="drive-journal-body">
                        <section>
                            <h4>Story Chapters ({seen}/{total})</h4>
                            <ul className="drive-journal-list">
                                {PLACES.map((p) => {
                                    const found = seenIds.includes(p.id);
                                    return (
                                        <li key={p.id} className={found ? 'is-found' : ''}>
                                            <div className="drive-j-top">
                                                <strong>{p.chapter} · {p.title}</strong>
                                                <span>{found ? 'Visited' : 'Ahead'}</span>
                                            </div>
                                            <p>{found ? p.text : `Follow the "${p.sign}" signpost along the hill road to unlock this chapter.`}</p>
                                            {found && (
                                                <button type="button" className="drive-j-link" onClick={() => { setJournalOpen(false); onOpen(p.id); }}>
                                                    {p.action}
                                                </button>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>

                        <section>
                            <h4>Wild Animals of the Darjeeling Hills ({spotted}/{animalTotal})</h4>
                            <ul className="drive-journal-list">
                                {WILDLIFE.map((w) => {
                                    const found = spottedIds.includes(w.id);
                                    return (
                                        <li key={w.id} className={found ? 'is-found' : ''}>
                                            <div className="drive-j-top">
                                                <strong>
                                                    <i className="drive-j-dot" style={{ background: found ? w.colour : '#9aa5a0' }} />
                                                    {found ? w.name : 'Undiscovered Species'}
                                                </strong>
                                                <span>{found ? 'Spotted' : 'Hint'}</span>
                                            </div>
                                            <p>{found ? `${w.localName} — ${w.fact}` : w.hint}</p>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    </div>
                </div>
            )}

            <div aria-live="polite">
                {place && !journalOpen && (
                    <div className="drive-card" key={place.id}>
                        <div>
                            <span className="drive-kicker">{place.chapter} · {place.eyebrow}</span>
                            <strong>{place.title}</strong>
                            <p>{place.text}</p>
                            {place.clue && <small className="drive-clue">{place.clue}</small>}
                        </div>
                        <button type="button" onClick={() => onOpen(place.id)}>{place.action} {!touch && <kbd>Enter</kbd>}</button>
                    </div>
                )}
            </div>

            <Dial sim={sim} sound={sound} />
            {touch ? <Stick onSteer={handleSteer} /> : !moved && !place && !journalOpen && (
                <p className="drive-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to drive, <kbd>Space</kbd> handbrake, <kbd>J</kbd> journal.</p>
            )}
        </div>
    );
};

export default DriveControls;
