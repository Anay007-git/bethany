import { useState } from 'react';
import Icon from '../ui/Icon';
import logoImg from '../../assets/title-bar.jpeg';

const NAV = [
    { group: 'Front desk', items: [
        { id: 'dashboard', icon: 'grid', label: 'Overview' },
        { id: 'offline', icon: 'plus', label: 'New reservation' },
    ] },
    { group: 'CRM', items: [
        { id: 'marketing', icon: 'users', label: 'Guests' },
        { id: 'leads', icon: 'target', label: 'Lead Hunter' },
        { id: 'coupons', icon: 'ticket', label: 'Coupons' },
    ] },
    { group: 'Property', items: [
        { id: 'seasons', icon: 'calendar', label: 'Seasons and prices' },
        { id: 'inventory', icon: 'building', label: 'Rooms and OTA sync' },
    ] },
];

const TITLES = {
    dashboard: ['Overview', 'Reservations, revenue and who is arriving'],
    offline: ['New reservation', 'Walk-in and phone bookings'],
    marketing: ['Guests', 'Everyone who has booked, and what they are worth to you'],
    leads: ['Lead Hunter', 'Find new clients, then follow them through to a booking'],
    coupons: ['Coupons', 'Discount codes guests can use at checkout'],
    seasons: ['Seasons and prices', 'Choose your peak dates and what each room costs'],
    inventory: ['Rooms and OTA sync', 'Photos, details and calendar links'],
};

const AdminShell = ({ activeTab, onTab, onLogout, onRefresh, searchQuery, onSearch, pendingCount, actions, children }) => {
    const [collapsed, setCollapsed] = useState(false);
    const [drawer, setDrawer] = useState(false);
    const [title, subtitle] = TITLES[activeTab];

    const go = (id) => { onTab(id); setDrawer(false); };

    return (
        <div className={`admin-layout console ${collapsed ? 'is-collapsed' : ''}`}>
            {drawer && <button type="button" className="console-scrim" aria-label="Close menu" onClick={() => setDrawer(false)} />}
            <aside className={`console-nav ${drawer ? 'open' : ''}`}>
                <div className="console-brand">
                    <img src={logoImg} alt="" />
                    <span>Bethany<small>Homestay console</small></span>
                </div>
                <nav aria-label="Admin sections">
                    {NAV.map(({ group, items }) => (
                        <div key={group} className="console-group">
                            <p>{group}</p>
                            {items.map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    className={activeTab === item.id ? 'active' : ''}
                                    aria-current={activeTab === item.id ? 'page' : undefined}
                                    title={item.label}
                                    onClick={() => go(item.id)}
                                >
                                    <Icon name={item.icon} />
                                    <span>{item.label}</span>
                                    {item.id === 'dashboard' && pendingCount > 0 && (
                                        <em aria-label={`${pendingCount} pending reservations`}>{pendingCount}</em>
                                    )}
                                </button>
                            ))}
                        </div>
                    ))}
                </nav>
                <div className="console-nav-foot">
                    <a href="/" target="_blank" rel="noreferrer" title="View website"><Icon name="globe" /><span>View website</span></a>
                    <button type="button" onClick={onLogout} title="Sign out"><Icon name="logout" /><span>Sign out</span></button>
                </div>
            </aside>

            <main className="console-main">
                <div className="console-bar">
                    <button
                        type="button"
                        className="console-icon-btn"
                        aria-label="Toggle menu"
                        onClick={() => (window.innerWidth <= 900 ? setDrawer(true) : setCollapsed(!collapsed))}
                    >
                        <Icon name="menu" />
                    </button>
                    <label className="console-search">
                        <Icon name="search" size={18} />
                        <input
                            type="search"
                            placeholder="Search reservations by guest, phone or room"
                            aria-label="Search reservations"
                            value={searchQuery}
                            onChange={(e) => {
                                onSearch(e.target.value);
                                if (e.target.value && activeTab !== 'dashboard') onTab('dashboard');
                            }}
                        />
                    </label>
                    <button type="button" className="btn-secondary console-refresh" onClick={onRefresh}><Icon name="refresh" size={16} /> Refresh</button>
                    <span className="console-user" title="Namastehills, administrator">NH</span>
                </div>

                <header className="console-head">
                    <div>
                        <h1>{title}</h1>
                        <p>{subtitle}</p>
                    </div>
                    {actions && <div className="console-actions">{actions}</div>}
                </header>

                {children}
            </main>
        </div>
    );
};

export default AdminShell;
