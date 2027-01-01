import { useState } from 'react';

const WINDOW = 12; // most recent months shown in the chart; the table holds every month

const niceMax = (value) => {
    if (value <= 4) return 4;
    const power = 10 ** Math.floor(Math.log10(value));
    return [1, 2, 4, 5, 8, 10].map((m) => m * power).find((m) => m >= value);
};

/* Two bars per month with a hover/focus readout and a table of the same numbers. */
const BarPairs = ({ title, subtitle, data, series, format, tick }) => {
    const [active, setActive] = useState(null);
    const [table, setTable] = useState(false);
    const shown = data.slice(-WINDOW);
    const max = niceMax(Math.max(0, ...shown.flatMap((d) => series.map((s) => d[s.key]))));
    const ticks = [1, 0.75, 0.5, 0.25, 0].map((f) => f * max);

    return (
        <figure className="bp">
            <figcaption>
                <div><h2>{title}</h2><p>{subtitle}</p></div>
                <button type="button" className="btn-secondary" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Chart' : 'Table'}</button>
            </figcaption>
            <ul className="bp-legend">
                {series.map((s) => <li key={s.key}><i style={{ background: s.color }} />{s.label}</li>)}
            </ul>

            {data.length === 0 && <p className="ov-empty">No reservations yet.</p>}

            {data.length > 0 && table && (
                <div className="bp-table">
                    <table>
                        <thead><tr><th scope="col">Month</th>{series.map((s) => <th key={s.key} scope="col">{s.label}</th>)}</tr></thead>
                        <tbody>
                            {[...data].reverse().map((d) => (
                                <tr key={d.label}><th scope="row">{d.label}</th>{series.map((s) => <td key={s.key}>{format(d[s.key])}</td>)}</tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {data.length > 0 && !table && (
                <div className="bp-plot">
                    <div className="bp-axis" aria-hidden="true">{ticks.map((t) => <span key={t}>{tick(t)}</span>)}</div>
                    <div className="bp-bars" onPointerLeave={() => setActive(null)}>
                        <div className="bp-grid" aria-hidden="true">{ticks.map((t) => <i key={t} />)}</div>
                        {shown.map((d, i) => (
                            <button
                                key={d.label}
                                type="button"
                                className={`bp-month ${active === i ? 'active' : ''}`}
                                aria-label={`${d.label}: ${series.map((s) => `${s.label} ${format(d[s.key])}`).join(', ')}`}
                                onPointerEnter={() => setActive(i)}
                                onFocus={() => setActive(i)}
                                onBlur={() => setActive(null)}
                            >
                                <span className="bp-pair">
                                    {series.map((s) => <i key={s.key} style={{ height: `${(d[s.key] / max) * 100}%`, background: s.color }} />)}
                                </span>
                                <span className="bp-label">{d.label.split(' ')[0]}</span>
                                {active === i && (
                                    <span className={`bp-tip ${i > shown.length / 2 ? 'left' : ''}`}>
                                        <b>{d.label}</b>
                                        {series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}<strong>{format(d[s.key])}</strong></span>)}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </figure>
    );
};

export default BarPairs;
