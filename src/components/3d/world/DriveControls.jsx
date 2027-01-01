import { useEffect, useRef, useState } from 'react';
import Icon from '../../ui/Icon';

const DRIVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

/* Thumb stick for touch screens: push towards where the jeep should go */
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

const DriveControls = ({ sim, onSteer, place, seen, total, night, onNight, onLeave, onOpen }) => {
    const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches);
    const [moved, setMoved] = useState(false);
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
                <button type="button" className="drive-pill" ref={exit} onClick={onLeave}><Icon name="close" size={18} /> Leave the jeep</button>
                <p className="drive-pill drive-count">{seen === total ? 'Every stop found' : `${seen} of ${total} stops`}</p>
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
            {touch ? <Stick onSteer={onSteer} /> : !moved && (
                <p className="drive-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys to drive, <kbd>Space</kbd> to brake. Follow the signs.</p>
            )}
        </div>
    );
};

export default DriveControls;
