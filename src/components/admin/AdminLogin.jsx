import { useState, useEffect } from 'react';
import AdminDashboard from './AdminDashboard';
import { hasAdminSession, signInAdmin, signOutAdmin, onSignedOut } from '../../services/adminAuth';

const AdminLogin = () => {
    const [view, setView] = useState('checking'); // checking | form | dashboard
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        // Flags left behind by the old browser-only login
        ['bethany_admin_auth', 'bethany_admin_session_token', 'bethany_admin_failed_attempts']
            .forEach(key => localStorage.removeItem(key));

        hasAdminSession()
            .then(ok => setView(ok ? 'dashboard' : 'form'))
            .catch(err => { setError(err.message); setView('form'); });
        return onSignedOut(() => setView('form'));
    }, []);

    const handleLogin = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            await signInAdmin(email, password);
            setPassword('');
            setView('dashboard');
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    if (view === 'dashboard') {
        return <AdminDashboard onLogout={signOutAdmin} />;
    }

    const busy = loading || view === 'checking';

    return (
        <div style={{
            minHeight: '100vh',
            background: "linear-gradient(120deg, rgba(10, 32, 34, 0.88), rgba(20, 68, 58, 0.62)), url('/hero.jpg') center / cover",
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif"
        }}>
            <div style={{
                background: '#FFFFFF',
                borderRadius: '20px',
                padding: '40px 36px',
                width: '100%',
                maxWidth: '440px',
                boxShadow: '0 25px 60px rgba(0, 0, 0, 0.35)',
                border: '1px solid rgba(197, 160, 89, 0.3)'
            }}>
                {/* Brand Badge */}
                <div style={{ textAlign: 'center', marginBottom: '24px' }}>
                    <div style={{
                        display: 'inline-block',
                        background: 'rgba(197, 160, 89, 0.15)',
                        border: '1px solid #C5A059',
                        padding: '4px 14px',
                        borderRadius: '20px',
                        fontSize: '11px',
                        fontWeight: '800',
                        color: '#9E5632',
                        letterSpacing: '1.2px',
                        marginBottom: '10px'
                    }}>
                        Bethany Homestay, Kalimpong
                    </div>
                    <h2 style={{
                        color: '#162E25',
                        fontFamily: "'Cormorant Garamond', Georgia, serif",
                        fontSize: '32px',
                        fontWeight: '700',
                        margin: '0 0 6px 0',
                        letterSpacing: '-0.3px'
                    }}>
                        Staff sign in
                    </h2>
                    <p style={{ color: '#625C50', fontSize: '13px', margin: 0 }}>
                        Reservations, guests and rooms
                    </p>
                </div>

                {/* Error Banner */}
                {error && (
                    <div role="alert" style={{
                        background: '#FEE2E2',
                        color: '#991B1B',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        marginBottom: '20px',
                        fontSize: '13px',
                        fontWeight: '600',
                        border: '1px solid #F87171'
                    }}>
                        {error}
                    </div>
                )}

                <form onSubmit={handleLogin}>
                    <div style={{ marginBottom: '18px' }}>
                        <label htmlFor="admin-email" style={{
                            display: 'block',
                            marginBottom: '6px',
                            color: '#162E25',
                            fontSize: '12px',
                            fontWeight: '700',
                            letterSpacing: '0.5px'
                        }}>
                            Email
                        </label>
                        <input
                            id="admin-email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={busy}
                            style={{
                                width: '100%',
                                boxSizing: 'border-box',
                                padding: '12px 14px',
                                borderRadius: '10px',
                                border: '1.5px solid #DCD8D0',
                                fontSize: '14px',
                                outline: 'none',
                                background: '#FAF8F5'
                            }}
                            placeholder="you@example.com"
                            autoComplete="username"
                        />
                    </div>

                    <div style={{ marginBottom: '22px' }}>
                        <label htmlFor="admin-password" style={{
                            display: 'block',
                            marginBottom: '6px',
                            color: '#162E25',
                            fontSize: '12px',
                            fontWeight: '700',
                            letterSpacing: '0.5px'
                        }}>
                            Password
                        </label>
                        <div style={{ position: 'relative' }}>
                            <input
                                id="admin-password"
                                required
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                disabled={busy}
                                style={{
                                    width: '100%',
                                    boxSizing: 'border-box',
                                    padding: '12px 64px 12px 14px',
                                    borderRadius: '10px',
                                    border: '1.5px solid #DCD8D0',
                                    fontSize: '14px',
                                    outline: 'none',
                                    background: '#FAF8F5'
                                }}
                                placeholder="Your password"
                                autoComplete="current-password"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                style={{
                                    position: 'absolute',
                                    right: '10px',
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    background: 'none',
                                    border: 'none',
                                    cursor: 'pointer',
                                    fontSize: '13px',
                                    fontWeight: '700',
                                    color: '#23483B'
                                }}
                            >
                                {showPassword ? 'Hide' : 'Show'}
                            </button>
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={busy}
                        style={{
                            width: '100%',
                            padding: '14px',
                            background: busy ? '#7C8F87' : '#23483B',
                            color: '#F8F6F0',
                            border: 'none',
                            borderRadius: '10px',
                            fontSize: '14px',
                            fontWeight: '800',
                            cursor: busy ? 'default' : 'pointer',
                            boxShadow: '0 4px 14px rgba(35, 72, 59, 0.3)',
                            letterSpacing: '0.5px'
                        }}
                    >
                        {loading ? 'Signing in...' : view === 'checking' ? 'Checking...' : 'Sign in'}
                    </button>
                </form>

                <div style={{ textAlign: 'center', marginTop: '18px' }}>
                    <a
                        href="/"
                        style={{
                            color: '#625C50',
                            fontSize: '12px',
                            textDecoration: 'none',
                            fontWeight: '600'
                        }}
                    >
                        Back to the website
                    </a>
                </div>
            </div>
        </div>
    );
};

export default AdminLogin;
