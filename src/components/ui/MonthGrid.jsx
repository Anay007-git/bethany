import { useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon';
import { addDays, asDate, say, toDay } from '../../utils/seasons';
import './StayCalendar.css';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const shift = (month, n) => { const [y, m] = month.split('-').map(Number); return toDay(new Date(y, m - 1 + n, 1)); };

/* One or two months to pick a range from.
   start, end: 'YYYY-MM-DD' or empty. Days are strings throughout, so time zones cannot move them. */
const MonthGrid = ({ start, end, min, months = 2, onPick, isOff = () => false, whyOff, noteFor = () => null, toneFor = () => '' }) => {
    const [first, setFirst] = useState(() => `${(start || min || toDay(new Date())).slice(0, 7)}-01`);
    const [hover, setHover] = useState(null);
    const [active, setActive] = useState(() => start || min || toDay(new Date()));
    const root = useRef(null), moving = useRef(false);
    useLayoutEffect(() => {
        if (!moving.current) return;
        moving.current = false;
        root.current.querySelector(`[data-day="${active}"]`)?.focus();
    }, [active]);
    const today = toDay(new Date());
    const until = end || (start && hover > start ? hover : null);
    const canGoBack = !min || first > `${min.slice(0, 7)}-01`;
    const shown = Array.from({ length: months }, (_, i) => shift(first, i));
    // Exactly one day can be reached with Tab; the arrow keys move from there
    const tabDay = active >= first && active < shift(first, months) ? active : min && min > first ? min : first;

    const onKeyDown = (e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
        const day = e.target.dataset?.day;
        if (!day || (!step && e.key !== 'PageUp' && e.key !== 'PageDown')) return;
        e.preventDefault();
        let next = step ? addDays(day, step) : shift(day, e.key === 'PageUp' ? -1 : 1);
        if (min && next < min) next = min;
        if (next < first) setFirst(`${next.slice(0, 7)}-01`);
        else if (next >= shift(first, months)) setFirst(shift(`${next.slice(0, 7)}-01`, 1 - months));
        setActive(next);
        setHover(next);
        moving.current = true;
    };

    return (
        <div className="mg" ref={root} onKeyDown={onKeyDown} onMouseLeave={() => setHover(null)}>
            <button type="button" className="mg-nav mg-prev" aria-label="Previous month" disabled={!canGoBack} onClick={() => setFirst(shift(first, -1))}><Icon name="left" size={20} /></button>
            <button type="button" className="mg-nav mg-next" aria-label="Next month" onClick={() => setFirst(shift(first, 1))}><Icon name="right" size={20} /></button>
            {shown.map((month) => {
                const lead = (asDate(month).getDay() + 6) % 7;
                const days = Array.from({ length: asDate(addDays(shift(month, 1), -1)).getDate() }, (_, i) => addDays(month, i));
                const notes = days.filter((d) => noteFor(d));
                return (
                    <section key={month} className="mg-month" aria-label={say(month, { month: 'long', year: 'numeric' })}>
                        <h5 aria-live="polite">{say(month, { month: 'long' })} <span>{month.slice(0, 4)}</span></h5>
                        <div className="mg-week" aria-hidden="true">{WEEK.map((d) => <span key={d}>{d}</span>)}</div>
                        <div className="mg-days">
                            {days.map((day, i) => {
                                const past = min && day < min, off = past || isOff(day);
                                const from = day === start, to = day === until && until !== start;
                                const cls = ['mg-day', toneFor(day), from && 'is-start', to && 'is-end', start && until && day > start && day < until && 'is-between',
                                    from && until && until > start && 'has-range', start && start === end && from && 'is-single', day === today && 'is-today', past && 'is-past', off && !past && 'is-full', noteFor(day) && 'has-note', (lead + i) % 7 === 0 && 'at-mon', (lead + i) % 7 === 6 && 'at-sun'];
                                const why = off && !past ? whyOff?.(day) : '';
                                return (
                                    <button key={day} type="button" data-day={day} className={cls.filter(Boolean).join(' ')} style={i ? undefined : { gridColumnStart: lead + 1 }}
                                        tabIndex={day === tabDay ? 0 : -1} aria-disabled={off || undefined} aria-pressed={from || day === end}
                                        aria-label={[say(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), noteFor(day), why].filter(Boolean).join(', ')}
                                        title={noteFor(day) || why || undefined}
                                        onMouseEnter={() => setHover(off ? null : day)}
                                        onClick={() => { setActive(day); if (!off) onPick(day); }}>
                                        <span>{+day.slice(8)}</span>
                                    </button>
                                );
                            })}
                        </div>
                        {notes.length > 0 && <p className="mg-notes">{notes.map((d) => <span key={d}><b>{+d.slice(8)}</b> {noteFor(d)}</span>)}</p>}
                    </section>
                );
            })}
        </div>
    );
};

export default MonthGrid;
