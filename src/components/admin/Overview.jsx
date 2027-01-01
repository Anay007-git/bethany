import { useMemo, useState } from 'react';
import Icon from '../ui/Icon';
import BarPairs from './BarPairs';

const rupees = (n) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
const localISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const lower = (b) => (b.status || '').toLowerCase();

const STATUSES = [
    { id: 'all', label: 'All' },
    { id: 'pending', label: 'Pending' },
    { id: 'confirmed', label: 'Confirmed' },
    { id: 'booked', label: 'Booked' },
    { id: 'cancelled', label: 'Cancelled' },
];

const Overview = ({ bookings, rooms, blockedDates, metrics, monthlyData, cancellationData, statusFilter, onStatus }) => {
    const [now] = useState(() => new Date());
    const today = useMemo(() => {
        const iso = localISO(now);
        const weekAhead = localISO(new Date(now.getTime() + 7 * 86400000));
        const live = bookings.filter((b) => ['confirmed', 'booked'].includes(lower(b)));
        const day = (v) => (v || '').split('T')[0];
        const occupied = new Set();
        live.filter((b) => day(b.check_in) <= iso && day(b.check_out) > iso).forEach((b) => (b.room_ids || []).forEach((r) => occupied.add(r.id)));
        Object.entries(blockedDates).forEach(([roomId, dates]) => { if (dates.some((d) => day(d.start) === iso)) occupied.add(roomId); });
        return {
            occupied: rooms.filter((r) => occupied.has(r.id)).length,
            leaving: live.filter((b) => day(b.check_out) === iso).length,
            arrivals: live.filter((b) => day(b.check_in) >= iso && day(b.check_in) <= weekAhead).sort((a, b) => a.check_in.localeCompare(b.check_in)),
        };
    }, [bookings, rooms, blockedDates, now]);

    const pct = rooms.length ? Math.round((today.occupied / rooms.length) * 100) : 0;

    return (
        <>
            <section className="ov-top">
                <div className="ov-hero">
                    <div>
                        <p>Confirmed revenue in this period</p>
                        <strong>{rupees(metrics.revenue)}</strong>
                        <span>{metrics.bookings} confirmed {metrics.bookings === 1 ? 'stay' : 'stays'}</span>
                    </div>
                    <dl>
                        <div><dt>OTA value, all dates (estimate)</dt><dd>{rupees(metrics.otaRevenue)}</dd></div>
                        <div><dt>OTA nights synced</dt><dd>{metrics.otaNights}</dd></div>
                        <div><dt>Waiting for your reply</dt><dd>{metrics.pending}</dd></div>
                        <div><dt>Requests received</dt><dd>{metrics.totalRequests}</dd></div>
                    </dl>
                </div>

                <div className="ov-today">
                    <h2>Tonight</h2>
                    <div className="ov-occupancy">
                        <strong>{today.occupied}<small> of {rooms.length} rooms taken</small></strong>
                        <div className="ov-meter" role="meter" aria-label="Rooms taken tonight" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></div>
                        <span>{today.leaving} checking out today</span>
                    </div>
                    <h3>Arriving in the next 7 days</h3>
                    {today.arrivals.length === 0 ? <p className="ov-empty">No confirmed arrivals this week.</p> : (
                        <ul>
                            {today.arrivals.slice(0, 4).map((b) => (
                                <li key={b.id}>
                                    <time dateTime={b.check_in}>{new Date(b.check_in).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</time>
                                    <span><b>{b.guests?.full_name || 'Guest'}</b>{(b.room_ids || []).map((r) => r.name).join(', ')}</span>
                                </li>
                            ))}
                            {today.arrivals.length > 4 && <li className="ov-more">and {today.arrivals.length - 4} more</li>}
                        </ul>
                    )}
                </div>
            </section>

            <section className="ov-charts">
                <BarPairs
                    title="Revenue by month"
                    subtitle="Direct bookings compared with an estimate for OTA nights"
                    data={monthlyData}
                    series={[{ key: 'direct', label: 'Direct', color: '#0E8560' }, { key: 'ota', label: 'OTA (estimate)', color: '#C4831A' }]}
                    format={rupees}
                    tick={(n) => (n >= 1000 ? `₹${+(n / 1000).toFixed(1)}k` : `₹${n}`)}
                />
                <BarPairs
                    title="Stays by month"
                    subtitle="Confirmed stays compared with cancellations"
                    data={cancellationData}
                    series={[{ key: 'confirmed', label: 'Confirmed', color: '#078A62' }, { key: 'cancelled', label: 'Cancelled', color: '#A8421F' }]}
                    format={(n) => String(n)}
                    tick={(n) => String(n)}
                />
            </section>

            <div className="ov-filter" role="group" aria-label="Filter reservations by status">
                <Icon name="receipt" />
                {STATUSES.map((s) => (
                    <button key={s.id} type="button" aria-pressed={statusFilter === s.id} className={statusFilter === s.id ? 'active' : ''} onClick={() => onStatus(s.id)}>
                        {s.label} <span>{s.id === 'all' ? bookings.length : bookings.filter((b) => lower(b) === s.id).length}</span>
                    </button>
                ))}
            </div>
        </>
    );
};

export default Overview;
