import { useEffect, useRef, useState } from 'react';
import Icon from '../../ui/Icon';
import { createSound } from './sound';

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

const DriveControls = ({ sim, onSteer, place, seen, total, night, onNight, onLeave, onOpen }) => {
    const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches);
    const [moved, setMoved] = useState(false);
    const [sound, setSound] = useState(true);
    const exit = useRef(null);
    const open = useRef(null);
    useEffect(() => { open.current = place ? () => onOpen(place.id) : null; }, [place, onOpen]);

    useEffect(() => {
        const keys = sim.current.keys;
        exit.current.focus({ preventScroll: true });
        const down = (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.code === 'Escape') { onLeave(); return; }
            const onButton = e.target.closest?.('button') && e.target !== exit.current;
            if (e.code === 'Enter' && open.current && !onButton) { e.preventDefault(); open.current(); return; }
            if (!DRIVE_KEYS.includes(e.code) || (e.code === 'Space' && onButton)) return;
            e.preventDefault();
            keys.add(e.code);
            setMoved(true);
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
    }, [sim, onLeave]);

    return (
        <div className="drive" role="group" aria-label="Drive around the hill">
            <div className="drive-top">
                <button type="button" className="drive-pill" ref={exit} onClick={onLeave}><Icon name="close" size={18} /> <span>Leave<i> the jeep</i></span></button>
                <p className="drive-pill drive-count">{seen === total ? 'Every stop found' : `${seen} of ${total} stops`}</p>
                <button type="button" className="drive-pill" onClick={() => setSound(!sound)} aria-pressed={sound} aria-label="Engine sound"><Icon name={sound ? 'sound' : 'mute'} size={18} /></button>
                <button type="button" className="drive-pill" onClick={onNight} aria-pressed={night}><Icon name={night ? 'sun' : 'moon'} size={18} /> <span>{night ? 'Morning' : 'Nightfall'}</span></button>
            </div>
            <div aria-live="polite">
                {place && (
                    <div className="drive-card" key={place.id}>
                        <div><strong>{place.title}</strong><p>{place.text}</p></div>
                        <button type="button" onClick={() => onOpen(place.id)}>{place.action} {!touch && <kbd>Enter</kbd>}</button>
                    </div>
                )}
            </div>
            <Dial sim={sim} sound={sound} />
            {touch ? <Stick onSteer={onSteer} /> : !moved && (
                <p className="drive-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys to drive, <kbd>Space</kbd> for the handbrake. Follow the signs.</p>
            )}
        </div>
    );
};

export default DriveControls;
