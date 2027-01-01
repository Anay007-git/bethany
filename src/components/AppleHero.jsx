import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Icon from './ui/Icon';
import './AppleHero.css';
import { PLACES } from './3d/world/places';
import { WILDLIFE } from './3d/world/wildlife';
import DriveControls from './3d/world/DriveControls';

gsap.registerPlugin(ScrollTrigger);

const HillWorld = lazy(() => import('./3d/world/HillWorld'));

const canRender3D = () => {
    try {
        const gl = document.createElement('canvas').getContext('webgl2');
        // Phones allow only a few graphics contexts, so hand this one straight back
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        return !!gl;
    } catch {
        return false;
    }
};
// "Reduce Motion" is a common iPhone setting. Those visitors see the photograph until they ask for the drive.
const prefersCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// If WebGL fails, the photograph underneath simply stays visible.
class SceneBoundary extends Component {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error) { this.props.onFail(error?.message); }
    render() { return this.state.failed ? null : this.props.children; }
}

const toISO = (d) => d.toISOString().split('T')[0];

const AppleHero = () => {
    const [able] = useState(canRender3D);
    const [calm] = useState(prefersCalm);
    const [show3D, setShow3D] = useState(able && !calm);
    const [sceneReady, setSceneReady] = useState(false);
    const [waiting, setWaiting] = useState(false); // tapped Drive before the world had loaded
    const [light, setLight] = useState(false); // second try, with much less to draw
    const [problem, setProblem] = useState(null);
    const [driving, setDriving] = useState(false);
    const [night, setNight] = useState(false);
    const [onScreen, setOnScreen] = useState(true);
    const [place, setPlace] = useState(null);
    const [seen, setSeen] = useState([]);
    const [spotted, setSpotted] = useState([]);
    const [recentAnimal, setRecentAnimal] = useState(null);
    const hero = useRef(null), copy = useRef(null), search = useRef(null), startButton = useRef(null);
    const spottedRef = useRef([]);
    const animalTimer = useRef(null);
    // Read by the 3D world every frame, so these never go through React state
    const [controls] = useState(() => ({ keys: new Set(), stick: null, driving: false, place: null }));
    const sim = useRef(controls);
    const env = useRef({ night: 0, drive: 0, scroll: 0, intro: 1 });

    // Text arrives in step with the opening camera move; scrolling then glides in to the house
    useEffect(() => {
        if (!able || calm) return undefined;
        const ctx = gsap.context(() => {
            gsap.from('.hero-line > span', { yPercent: 110, duration: 1.3, stagger: 0.14, ease: 'power4.out', delay: 0.35 });
            gsap.from('[data-hero-in]', { y: 34, autoAlpha: 0, duration: 1, stagger: 0.12, ease: 'power3.out', delay: 0.9 });
            gsap.to(env.current, { scroll: 1, ease: 'none', scrollTrigger: { trigger: hero.current, start: 'top top', end: 'bottom top', scrub: 0.6, onToggle: (t) => setOnScreen(t.isActive || t.progress === 0) } });
        }, hero);
        return () => ctx.revert();
    }, [able, calm]);

    const drive = useCallback((on) => {
        sim.current.driving = on;
        sim.current.keys.clear();
        sim.current.stick = null;
        setDriving(on);
        setPlace(null);
        if (!on) setRecentAnimal(null);
        document.documentElement.classList.toggle('is-driving', on);
        gsap.to(env.current, { drive: on ? 1 : 0, duration: on ? 2.2 : 1.4, ease: 'power3.inOut', overwrite: 'auto' });
        gsap.to([copy.current, search.current], { autoAlpha: on ? 0 : 1, y: on ? -24 : 0, duration: 0.5, ease: 'power2.out', overwrite: 'auto' });
    }, []);
    useEffect(() => () => {
        document.documentElement.classList.remove('is-driving');
        clearTimeout(animalTimer.current);
    }, []);

    const begin = () => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        if (sceneReady) { drive(true); return; }
        if (problem) { setProblem(null); setLight(true); }
        setShow3D(true);
        setWaiting(true);
    };
    const ready = useCallback(() => setSceneReady(true), []);
    useEffect(() => {
        if (!sceneReady || !waiting) return;
        setWaiting(false); // eslint-disable-line react-hooks/set-state-in-effect
        drive(true);
    }, [sceneReady, waiting, drive]);
    // Out of graphics memory, or a phone that refuses: try once more with less, then say so
    const fail = useCallback((reason) => {
        setSceneReady(false);
        if (sim.current.driving) drive(false);
        if (!light) { setLight(true); return; }
        setShow3D(false);
        setWaiting(false);
        setProblem(reason || 'unknown');
    }, [light, drive]);
    const leave = useCallback(() => {
        drive(false);
        requestAnimationFrame(() => startButton.current?.focus({ preventScroll: true }));
    }, [drive]);
    const openPlace = useCallback((id) => {
        drive(false);
        const section = document.getElementById(id);
        if (!section) return;
        // Photos loading on the way down push the section lower, so line up once more on arrival
        const settle = () => { if (Math.abs(section.getBoundingClientRect().top) > 60) section.scrollIntoView({ behavior: 'smooth' }); };
        window.addEventListener('scrollend', settle, { once: true });
        requestAnimationFrame(() => section.scrollIntoView({ behavior: 'smooth' }));
    }, [drive]);
    const arrive = useCallback((id) => {
        setPlace(id);
        if (id) setSeen((list) => (list.includes(id) ? list : [...list, id]));
    }, []);
    const spotAnimal = useCallback((ids) => {
        const list = Array.isArray(ids) ? ids : (ids ? [ids] : []);
        if (!list.length) return;
        let show = null;
        let isNew = false;
        for (const id of list) {
            const entry = WILDLIFE.find((w) => w.id === id);
            if (!entry) continue;
            if (!spottedRef.current.includes(id)) {
                spottedRef.current = [...spottedRef.current, id];
                setSpotted(spottedRef.current);
                show = entry;
                isNew = true;
            } else if (!show) {
                show = entry;
            }
        }
        if (!show) return;
        setRecentAnimal({ ...show, isNew, stamp: Date.now() });
        clearTimeout(animalTimer.current);
        animalTimer.current = setTimeout(() => setRecentAnimal(null), isNew ? 6500 : 4000);
    }, []);
    const dismissAnimal = useCallback(() => {
        clearTimeout(animalTimer.current);
        setRecentAnimal(null);
    }, []);
    const steer = (stick) => { sim.current.stick = stick; };
    const toggleNight = () => {
        gsap.to(env.current, { night: night ? 0 : 1, duration: 2.4, ease: 'sine.inOut', overwrite: 'auto' });
        setNight(!night);
    };

    const [today] = useState(() => toISO(new Date()));
    const [quickCheckIn, setQuickCheckIn] = useState(today);
    const [quickCheckOut, setQuickCheckOut] = useState(() => toISO(new Date(Date.now() + 86400000)));
    const [quickGuests, setQuickGuests] = useState('2');

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        const bookingSection = document.getElementById('booking');
        if (bookingSection) {
            // BookingForm listens for this and fills in its own dates
            window.dispatchEvent(new CustomEvent('bethany:quickSearch', {
                detail: { checkIn: quickCheckIn, checkOut: quickCheckOut, guests: quickGuests }
            }));
            bookingSection.scrollIntoView({ behavior: 'smooth' });
        }
    };

    return (
        <section className={`hero3d ${driving ? 'is-driving' : ''} ${show3D ? 'has-world' : ''} ${night ? 'is-night' : ''}`} id="home" ref={hero}>
            <div className={`hero3d-stage ${sceneReady ? 'is-ready' : ''}`} aria-hidden="true">
                {show3D && (
                    <SceneBoundary key={light ? 'light' : 'full'} onFail={fail}>
                        <Suspense fallback={null}>
                            <HillWorld sim={sim} env={env} active={onScreen || driving} light={light} calm={calm} onReady={ready} onFail={fail} onPlace={arrive} onSpot={spotAnimal} spottedRef={spottedRef} />
                        </Suspense>
                    </SceneBoundary>
                )}
            </div>
            <div className="hero3d-shade" aria-hidden="true" />

            <div className="container hero3d-inner">
                <div className="hero3d-copy" ref={copy}>
                    <h1 aria-label="Wake up above the clouds">
                        <span className="hero-line" aria-hidden="true"><span>Wake up</span></span>
                        <span className="hero-line" aria-hidden="true"><span>above the clouds</span></span>
                    </h1>
                    <p data-hero-in>
                        Four private suites at 1,250 metres in Kalimpong, with the mountain range at the window,
                        home-cooked meals on the table and a family that knows your name.
                    </p>
                    <ul className="hero3d-facts" data-hero-in>
                        <li><Icon name="mountain" />Misty hill views</li>
                        <li><Icon name="star" />4.9 on Google</li>
                        <li><Icon name="leaf" />Organic hill meals</li>
                    </ul>
                    {able && (
                        <div className="hero3d-play" data-hero-in>
                            <button type="button" className="hero3d-drive" onClick={begin} ref={startButton} aria-busy={waiting}>
                                <Icon name="jeep" size={22} /> {waiting ? 'Loading the hill…' : problem ? 'Try the drive again' : 'Drive around the hill'}
                            </button>
                            {sceneReady && <button type="button" className="hero3d-time" onClick={toggleNight} aria-pressed={night}>
                                <Icon name={night ? 'sun' : 'moon'} size={20} /> {night ? 'Morning' : 'Nightfall'}
                            </button>}
                        </div>
                    )}
                    {problem && <p className="hero3d-problem" role="status">The 3D drive could not start on this device. Closing other tabs can help. <small>({String(problem).slice(0, 90)})</small></p>}
                </div>

                <form onSubmit={handleSearchSubmit} className="hero3d-search" ref={search}>
                    <div className="search-field">
                        <label htmlFor="quick-checkin">Check-in</label>
                        <input
                            id="quick-checkin"
                            type="date"
                            min={today}
                            value={quickCheckIn}
                            onChange={(e) => {
                                setQuickCheckIn(e.target.value);
                                if (e.target.value && e.target.value >= quickCheckOut) {
                                    const nextDay = new Date(e.target.value);
                                    nextDay.setDate(nextDay.getDate() + 1);
                                    setQuickCheckOut(toISO(nextDay));
                                }
                            }}
                            required
                        />
                    </div>
                    <div className="search-field">
                        <label htmlFor="quick-checkout">Check-out</label>
                        <input
                            id="quick-checkout"
                            type="date"
                            min={quickCheckIn || today}
                            value={quickCheckOut}
                            onChange={(e) => setQuickCheckOut(e.target.value)}
                            required
                        />
                    </div>
                    <div className="search-field">
                        <label htmlFor="quick-guests">Guests</label>
                        <select id="quick-guests" value={quickGuests} onChange={(e) => setQuickGuests(e.target.value)}>
                            <option value="1">1 guest</option>
                            <option value="2">2 guests</option>
                            <option value="3">3 guests</option>
                            <option value="4">4 guests</option>
                            <option value="5">5 guests</option>
                            <option value="6">6+ guests (family)</option>
                        </select>
                    </div>
                    <button type="submit" className="hero3d-submit">
                        Check availability <Icon name="arrow" />
                    </button>
                </form>
            </div>

            {driving && (
                <DriveControls
                    sim={sim}
                    onSteer={steer}
                    place={PLACES.find((p) => p.id === place)}
                    seenIds={seen}
                    spottedIds={spotted}
                    recentAnimal={recentAnimal}
                    onDismissAnimal={dismissAnimal}
                    night={night}
                    onNight={toggleNight}
                    onLeave={leave}
                    onOpen={openPlace}
                />
            )}
        </section>
    );
};

export default AppleHero;
