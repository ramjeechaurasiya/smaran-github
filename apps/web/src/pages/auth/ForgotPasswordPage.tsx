import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from '../../components/auth/AuthLayout.js';
import { TurnstileWidget, TURNSTILE_LOAD_ERROR, TURNSTILE_REQUIRED_ERROR, clearTurnstileError, useTurnstile } from '../../components/auth/TurnstileWidget.js';
import { Input, Button } from '../../components/ui/index.js';
import { api } from '../../lib/api.js';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turnstile = useTurnstile();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Please enter your email address');
      return;
    }
    if (!turnstile.canSubmit) {
      setError(TURNSTILE_REQUIRED_ERROR);
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await api.auth.forgotPassword({
        email: email.trim().toLowerCase(),
        ...turnstile.tokenPayload,
      });
      setSubmittedMessage(res.message);
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
      turnstile.reset();
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your email and we’ll send a secure reset link."
    >
      <div className="flex flex-col gap-5">
        {submittedMessage ? (
          <div className="flex flex-col items-center gap-4 text-center py-2 animate-fadeIn">
            <div className="w-12 h-12 rounded-full bg-success/20 text-[#2E7D32] flex items-center justify-center">
              <MailCheck className="w-6 h-6" />
            </div>
            <div className="text-sm text-text-main font-medium leading-relaxed">
              {submittedMessage}
            </div>
            <p className="text-xs text-text-muted">
              Didn’t see the email? Be sure to check your spam or junk folder. The link will expire in 30 minutes.
            </p>
            <Link
              to="/auth/login"
              className="mt-4 text-xs font-semibold text-text-main hover:underline inline-flex items-center min-h-[44px]"
            >
              ← Back to login
            </Link>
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

            <div>
              <Input
                label="Email"
                type="email"
                placeholder="aarav.mehta@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
              <p className="text-[11px] text-text-muted mt-1.5">
                We never reveal whether an account exists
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
              disabled={!turnstile.canSubmit}
              className="w-full mt-2"
            >
              {loading ? 'Sending link…' : 'Send link'}
            </Button>

            <div className="text-center text-xs text-text-muted border-t border-border pt-4 mt-2">
              <Link to="/auth/login" className="text-text-main font-semibold hover:underline inline-flex items-center min-h-[44px]">
                ← Back to login
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthLayout>
  );
};
