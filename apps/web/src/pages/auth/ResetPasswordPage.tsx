import React, { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { AuthLayout } from '../../components/auth/AuthLayout.js';
import { TurnstileWidget, TURNSTILE_LOAD_ERROR, TURNSTILE_REQUIRED_ERROR, clearTurnstileError, useTurnstile } from '../../components/auth/TurnstileWidget.js';
import { PasswordInput, Button } from '../../components/ui/index.js';
import { api } from '../../lib/api.js';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [breachedError, setBreachedError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const turnstile = useTurnstile();

  const passwordMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError('Missing reset token. Please request a new link.');
      return;
    }
    if (password.length < 12) {
      setError('Password must be at least 12 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (!turnstile.canSubmit) {
      setError(TURNSTILE_REQUIRED_ERROR);
      return;
    }

    setError(null);
    setBreachedError(null);
    setLoading(true);

    try {
      const res = await api.auth.resetPassword({
        token,
        new_password: password,
        ...turnstile.tokenPayload,
      });

      setSuccess(res.message || 'Password updated! Redirecting to login...');
      setTimeout(() => {
        navigate('/auth/login');
      }, 1500);
    } catch (err: any) {
      const msg = err.message || 'Failed to reset password';
      if (msg.includes('breach') || msg.includes('appeared in data breaches')) {
        setBreachedError('This password has appeared in data breaches before');
      } else {
        setError(msg);
      }
      turnstile.reset();
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Use a long, unique password you do not use elsewhere."
    >
      <div className="flex flex-col gap-5">
        {!token ? (
          <div className="p-4 bg-error/10 border border-error/30 rounded-lg text-xs text-error flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Invalid or expired link</p>
              <p className="mt-1">
                This password reset link is invalid or has expired.{' '}
                <Link to="/auth/forgot-password" className="underline font-medium">
                  Request a new one
                </Link>
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {error && (
              <div
                role="alert"
                data-testid="auth-error"
                className="p-3 rounded-lg bg-error/10 border border-error/30 text-error text-xs font-medium animate-fadeIn"
              >
                {error}
              </div>
            )}

            {success && (
              <div className="p-3.5 rounded-lg bg-success/15 border border-success/40 text-text-main text-xs font-medium flex items-center gap-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-[#2E7D32] shrink-0" />
                <span>{success}</span>
              </div>
            )}

            <div>
              <div className="mb-1">
                <span className="text-xs font-medium text-text-main">New password</span>
              </div>
              <PasswordInput
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setBreachedError(null);
                }}
                showStrengthMeter={password.length > 0}
                breachedMessage={breachedError}
                required
                autoFocus
              />
              <p className="text-[11px] text-text-muted mt-1">
                Use at least 12 characters
              </p>
            </div>

            <div>
              <div className="mb-1">
                <span className="text-xs font-medium text-text-main">Confirm new password</span>
              </div>
              <PasswordInput
                placeholder="••••••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                error={passwordMismatch ? 'Passwords do not match' : undefined}
                required
              />
              <p className="text-[11px] text-text-muted mt-1">
                Re-enter the new password
              </p>
            </div>

            <TurnstileWidget
              onToken={(tok) => {
                turnstile.setToken(tok);
                if (tok) setError(clearTurnstileError);
              }}
              onError={() => setError(TURNSTILE_LOAD_ERROR)}
              resetSignal={turnstile.resetSignal}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={loading}
              disabled={Boolean(success) || !turnstile.canSubmit}
              className="w-full mt-2"
            >
              {loading ? 'Setting password…' : 'Set new password'}
            </Button>

            <div className="text-center text-xs text-text-muted border-t border-border pt-4 mt-2">
              <Link to="/auth/login" className="text-text-main font-semibold hover:underline">
                ← Back to login
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthLayout>
  );
};
