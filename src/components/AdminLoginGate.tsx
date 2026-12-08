import { useState } from 'react';
import {
  markAdminSessionAuthenticated,
  verifyAdminCredentials,
} from '../utils/adminAuth';
import { LockIcon, ShieldIcon } from './Icons';

interface AdminLoginGateProps {
  onAuthenticated: () => void;
  onExitToAudience: () => void;
}

export function AdminLoginGate({
  onAuthenticated,
  onExitToAudience,
}: AdminLoginGateProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (verifyAdminCredentials(username, password)) {
      markAdminSessionAuthenticated();
      setError(null);
      onAuthenticated();
    } else {
      setError('Invalid admin username or password.');
    }
  };

  return (
    <div className="age-gate-screen">
      <div className="card admin-login-card">
        <div className="age-gate-brand">
          <span className="tuborg-badge tuborg-badge-lg">TUBORG</span>
          <span className="brand-sub">ADMIN STUDIO</span>
        </div>

        <div className="admin-login-heading">
          <LockIcon className="icon-md accent-green" />
          <h1 className="age-gate-title">Admin Sign In</h1>
        </div>

        <p className="hint-text">
          Sign in to upload 1080p campaign videos, manage trivia questions, and
          generate shareable Audience links &amp; QR codes.
        </p>

        <form onSubmit={handleSubmit} className="admin-login-form">
          <label className="field-label">
            <span>Username</span>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter admin username"
              className="text-input"
              required
            />
          </label>

          <label className="field-label">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter admin password"
              className="text-input"
              required
            />
          </label>

          {error && <p className="form-error">{error}</p>}

          <button type="submit" className="btn-primary">
            <ShieldIcon className="icon-sm" />
            <span>Unlock Admin Studio</span>
          </button>
        </form>

        <button
          type="button"
          className="text-link-btn"
          onClick={onExitToAudience}
        >
          &larr; Go to Audience Player
        </button>
      </div>
    </div>
  );
}
