import React, { useState } from 'react';
import {
  clearRuntimeSupabaseConfig,
  getSupabaseConfig,
  saveRuntimeSupabaseConfig,
  SUPABASE_SCHEMA_SQL,
} from '../utils/supabaseSync';

export default function AuthSyncModal({
  isOpen,
  onClose,
  user,
  syncStatus,
  lastSyncedAt,
  syncError,
  deferredInstallPrompt,
  onTriggerInstallPWA,
  onConfigUpdated,
  onSignInGoogle,
  onSendMagicLink,
  onEmailPasswordAuth,
  onSignOut,
  onForceSyncNow,
}) {
  const currentConfig = getSupabaseConfig();
  const [showConfigForm, setShowConfigForm] = useState(!currentConfig);
  const [urlInput, setUrlInput] = useState(currentConfig?.url || '');
  const [keyInput, setKeyInput] = useState(currentConfig?.anonKey || '');
  const [copiedSql, setCopiedSql] = useState(false);

  const [authMode, setAuthMode] = useState('magic'); // 'magic' | 'signin' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  if (!isOpen) return null;

  const handleSaveConfig = (e) => {
    e.preventDefault();
    if (!urlInput.trim().startsWith('https://') || !keyInput.trim()) {
      setFeedback('Enter a valid https://...supabase.co URL and Publishable/Anon Key.');
      return;
    }
    saveRuntimeSupabaseConfig(urlInput, keyInput);
    setShowConfigForm(false);
    setFeedback('Supabase connected! You can now sign in below.');
    onConfigUpdated();
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setFeedback('See supabase/schema.sql in the repository to copy the SQL setup.');
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback('');
    try {
      if (authMode === 'magic') {
        await onSendMagicLink(email.trim());
        setFeedback('Check your inbox — tap the magic link on this device to sign in.');
      } else {
        await onEmailPasswordAuth(email.trim(), password, authMode === 'signup');
        setFeedback(
          authMode === 'signup'
            ? 'Account created! If email confirmation is enabled in Supabase, check your inbox.'
            : 'Signed in and syncing!'
        );
      }
    } catch (err) {
      setFeedback(err?.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: '490px', maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>Cloud Sync & Mobile App</h2>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>

        {/* PWA Home Screen Install Section */}
        <div className="sub-panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.84rem' }}>Install on Your Phone (Offline PWA)</strong>
            {deferredInstallPrompt && (
              <button type="button" className="btn btn-primary" onClick={onTriggerInstallPWA}>
                Install App
              </button>
            )}
          </div>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            <strong>iPhone (Safari):</strong> Tap Share → <em>Add to Home Screen</em>.<br />
            <strong>Android (Chrome):</strong> Tap Menu (⋮) → <em>Install app</em>. Launches full-screen and works offline in the gym.
          </p>
        </div>

        {/* Cloud Auth & Sync Section */}
        {user ? (
          <div className="sub-panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
              <div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Signed in as</div>
                <strong style={{ fontSize: '0.88rem' }}>{user.email}</strong>
              </div>
              <span className="badge badge-accent">
                {syncStatus === 'syncing'
                  ? 'Syncing…'
                  : syncStatus === 'error'
                  ? 'Sync Issue'
                  : 'Cloud Synced'}
              </span>
            </div>

            {lastSyncedAt && (
              <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Last synced: {new Date(lastSyncedAt).toLocaleTimeString()}
              </div>
            )}

            {syncError && (
              <p style={{ fontSize: '0.76rem', color: 'var(--status-danger)' }}>
                {syncError} (Ensure you ran <code>supabase/schema.sql</code> in your Supabase SQL Editor.)
              </p>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-outline-subtle" onClick={onForceSyncNow}>
                Sync Now
              </button>
              <button type="button" className="btn btn-danger-soft" onClick={onSignOut}>
                Sign Out
              </button>
            </div>
          </div>
        ) : showConfigForm || !currentConfig ? (
          <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Connect a free <strong>Supabase</strong> project to sync workouts, templates, and bodyweight across Desktop and Mobile (or set <code>VITE_SUPABASE_URL</code> & <code>VITE_SUPABASE_ANON_KEY</code> in Vercel).
            </p>

            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>
                Supabase Project URL
              </label>
              <input
                type="url"
                className="text-input mono"
                placeholder="https://xyzcompany.supabase.co"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>
                Publishable / Anon Key
              </label>
              <input
                type="text"
                className="text-input mono"
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                required
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-outline-subtle" onClick={handleCopySql}>
                {copiedSql ? '✓ Copied SQL!' : 'Copy 1-Time RLS SQL'}
              </button>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                {currentConfig && (
                  <button type="button" className="btn-ghost" onClick={() => setShowConfigForm(false)}>
                    Back
                  </button>
                )}
                <button type="submit" className="btn-pill-cta">
                  Save Connection
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '0.62rem' }}
              onClick={onSignInGoogle}
            >
              Continue with Google
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              <span style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
              <span>OR EMAIL</span>
              <span style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
            </div>

            <div className="segmented" style={{ width: '100%' }}>
              {[
                { id: 'magic', label: 'Magic Link' },
                { id: 'signin', label: 'Password' },
                { id: 'signup', label: 'Sign Up' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`segmented-btn ${authMode === tab.id ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => {
                    setAuthMode(tab.id);
                    setFeedback('');
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <input
                type="email"
                className="text-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              {authMode !== 'magic' && (
                <input
                  type="password"
                  className="text-input"
                  placeholder="Password (min 6 chars)"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              )}
              <button type="submit" className="btn-pill-cta" disabled={busy}>
                {busy
                  ? 'Working…'
                  : authMode === 'magic'
                  ? 'Send Magic Link'
                  : authMode === 'signup'
                  ? 'Create Account'
                  : 'Sign In'}
              </button>
            </form>

            {currentConfig?.source === 'local' && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                <button type="button" className="btn-ghost" onClick={() => setShowConfigForm(true)}>
                  Edit Supabase Keys
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ color: 'var(--status-danger)' }}
                  onClick={() => {
                    clearRuntimeSupabaseConfig();
                    onConfigUpdated();
                    setShowConfigForm(true);
                  }}
                >
                  Disconnect
                </button>
              </div>
            )}
          </div>
        )}

        {feedback && (
          <div className="sub-panel" style={{ fontSize: '0.78rem', color: 'var(--text-primary)' }}>
            {feedback}
          </div>
        )}
      </div>
    </div>
  );
}
