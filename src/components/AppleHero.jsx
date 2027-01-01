import { Component, lazy, Suspense, useState } from 'react';
import Icon from './ui/Icon';
import './AppleHero.css';

const HeroScene = lazy(() => import('./3d/HeroScene'));

const canRender3D = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    try {
        return !!document.createElement('canvas').getContext('webgl2');
    } catch {
        return false;
    }
};

// If WebGL fails, the photograph underneath simply stays visible.
class SceneBoundary extends Component {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    render() { return this.state.failed ? null : this.props.children; }
}

const toISO = (d) => d.toISOString().split('T')[0];

const AppleHero = () => {
    const [show3D] = useState(canRender3D);
    const [sceneReady, setSceneReady] = useState(false);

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
        <section className="hero3d" id="home">
            <div className={`hero3d-stage ${sceneReady ? 'is-ready' : ''}`} aria-hidden="true">
                {show3D && (
                    <SceneBoundary>
                        <Suspense fallback={null}>
                            <HeroScene onReady={() => setSceneReady(true)} />
                        </Suspense>
                    </SceneBoundary>
                )}
            </div>
            <div className="hero3d-shade" aria-hidden="true" />

            <div className="container hero3d-inner">
                <div className="hero3d-copy">
                    <h1>Wake up above the clouds</h1>
                    <p>
                        Four private suites at 1,250 metres in Kalimpong, with the Kanchenjunga range at the window,
                        home-cooked meals on the table and a family that knows your name.
                    </p>
                    <ul className="hero3d-facts">
                        <li><Icon name="mountain" />Kanchenjunga views</li>
                        <li><Icon name="star" />4.9 on Google</li>
                        <li><Icon name="leaf" />Organic hill meals</li>
                    </ul>
                </div>

                <form onSubmit={handleSearchSubmit} className="hero3d-search">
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
        </section>
    );
};

export default AppleHero;
