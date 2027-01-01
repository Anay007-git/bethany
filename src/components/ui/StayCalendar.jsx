import { useEffect, useRef, useState } from 'react';
import MonthGrid from './MonthGrid';
import { nightsOf, say } from '../../utils/seasons';
import Icon from './Icon';

const Plate = ({ label, day, active }) => (
    <div className={`stay-plate ${active ? 'is-active' : ''}`}>
        <span>{label}</span>
        {day ? <strong>{say(day, { day: 'numeric', month: 'short' })}<small>{say(day, { weekday: 'long' })}</small></strong> : <strong className="is-empty">Choose a day</strong>}
    </div>
);

/* The guest's date picker. Shows free and full nights, never prices. */
const StayCalendar = ({ start, end, min, isBlocked, noteFor, onChange, onClose }) => {
    const [from, setFrom] = useState(start || '');
    const [to, setTo] = useState(end || '');
    const [wide] = useState(() => window.innerWidth >= 860);
    const box = useRef(null);
    const close = useRef(onClose);
    useEffect(() => { close.current = onClose; });
    useEffect(() => {
        const before = document.activeElement;
        box.current.querySelector('.mg-day[tabindex="0"]')?.focus({ preventScroll: true });
        const key = (e) => {
            if (e.key === 'Escape') { close.current(); return; }
            if (e.key !== 'Tab') return;
            const list = [...box.current.querySelectorAll('button:not([disabled]):not([tabindex="-1"])')];
            const edge = e.shiftKey ? list[0] : list[list.length - 1];
            if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? list[list.length - 1] : list[0]).focus(); }
        };
        document.addEventListener('keydown', key);
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', key); document.body.style.overflow = ''; before?.focus?.({ preventScroll: true }); };
    }, []);

    const choosingEnd = from && !to;
    // While choosing check-out, a full night may still be the morning you leave
    const reachable = (day) => !nightsOf(from, day).some(isBlocked);
    const isOff = (day) => (choosingEnd && day > from ? !reachable(day) : isBlocked(day));
    const pick = (day) => {
        if (choosingEnd && day > from) { setTo(day); onChange(from, day); return; }
        setFrom(day);
        setTo('');
    };
    const nights = nightsOf(from, to).length;

    return (
        <div className="stay-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="stay" role="dialog" aria-modal="true" aria-label="Choose your dates" ref={box}>
                <header>
                    <Plate label="Check-in" day={from} active={!from} />
                    <div className="stay-nights" aria-live="polite">{nights ? <><Icon name="moon" size={17} /> {nights} {nights === 1 ? 'night' : 'nights'}</> : <Icon name="arrow" size={20} />}</div>
                    <Plate label="Check-out" day={to} active={choosingEnd} />
                    <button type="button" className="stay-close" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button>
                </header>
                <MonthGrid start={from} end={to} min={min} months={wide ? 2 : 1} onPick={pick} isOff={isOff} noteFor={noteFor}
                    whyOff={(day) => (isBlocked(day) ? 'Full' : 'Not free for the whole stay')} />
                <footer>
                    <ul className="stay-key"><li><i className="k-chosen" /> Your stay</li><li><i className="k-full">8</i> Full</li><li><i className="k-note" /> Holiday</li></ul>
                    <button type="button" className="stay-clear" disabled={!from} onClick={() => { setFrom(''); setTo(''); onChange('', ''); }}>Clear</button>
                    <button type="button" className="stay-done" disabled={!nights} onClick={onClose}>{nights ? 'Use these dates' : from ? 'Pick check-out' : 'Pick check-in'}</button>
                </footer>
            </div>
        </div>
    );
};

export default StayCalendar;
