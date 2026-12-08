import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout.js';
import { GoogleButton } from '../../components/auth/GoogleButton.js';
import { TurnstileWidget, TURNSTILE_LOAD_ERROR, TURNSTILE_REQUIRED_ERROR, clearTurnstileError, useTurnstile } from '../../components/auth/TurnstileWidget.js';
import { Input, PasswordInput, Button, Checkbox } from '../../components/ui/index.js';
import { api } from '../../lib/api.js';
import { sanitizeRedirectPath } from '../../lib/safeRedirect.js';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSignupPrompt, setShowSignupPrompt] = useState(false);
  const [isGoogleEnabled, setIsGoogleEnabled] = useState(false);
  const turnstile = useTurnstile();

  useEffect(() => {
    api.auth.getGoogleStatus().then((res) => {
      setIsGoogleEnabled(Boolean(res?.enabled));
    }).catch(() => setIsGoogleEnabled(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setShowSignupPrompt(false);

    if (!email.trim() || !password) {
      setError('Please enter your email and password');
      return;
    }
    if (!turnstile.canSubmit) {
      setError(TURNSTILE_REQUIRED_ERROR);
      return;
    }

    setLoading(true);
    try {
      const res = await api.auth.login({
        email: email.trim().toLowerCase(),
        password,
        ...turnstile.tokenPayload,
      });

      if (res.requires_2fa && res.pending_token) {
        navigate(`/auth/2fa?token=${encodeURIComponent(res.pending_token)}`);
        return;
      }

      navigate(sanitizeRedirectPath(res.redirect, '/app'));
    } catch (err: any) {
      if (err.data?.new_here) {
        setShowSignupPrompt(true);
      }
      setError(err.message || 'Invalid email or password. Please try again.');
      turnstile.reset();
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Return to your study rhythm when you’re ready."
    >
      <div className="flex flex-col gap-5">
        {/* Error Alert matching Figma Screen 4 Wrong password (#80:3862) */}
        {error && (
          <div
            role="alert"
            data-testid="auth-error"
            className="p-3 rounded-lg bg-[#FBE8E6] dark:bg-error/15 border border-[#B3261E]/30 text-[#B3261E] dark:text-[#F29A93] text-xs font-medium animate-fadeIn flex items-center justify-between gap-2"
          >
            <span>{error}</span>
            {showSignupPrompt && (
              <Link
                to="/auth/signup"
                className="underline font-bold whitespace-nowrap text-text-main dark:text-text-primary hover:opacity-80"
              >
                New here? Sign up
              </Link>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input
            label="Email"
            type="email"
            placeholder="aarav.mehta@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />

          <div>
            <div className="mb-1">
              <span className="text-xs font-medium text-text-main">Password</span>
            </div>
            <PasswordInput
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <div className="flex items-center justify-between">
            <Checkbox
              label="Remember me"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
            />
            <Link
              to="/auth/forgot-password"
              className="text-xs text-accent hover:underline font-medium transition-colors min-h-[44px] inline-flex items-center"
            >
              Forgot password?
            </Link>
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
            className="w-full mt-1 min-h-[44px]"
          >
            Log in
          </Button>

          {/* Continue with Google directly below Log In (only when Google OAuth is configured) */}
          {isGoogleEnabled && <GoogleButton />}
        </form>

        {/* Bottom Signup Link */}
        <div className="text-center text-xs text-text-muted pt-2 border-t border-border flex items-center justify-center gap-1 min-h-[44px]">
          New to Smaran?{' '}
          <Link to="/auth/signup" className="text-text-main font-semibold hover:underline min-h-[44px] min-w-[44px] px-2 inline-flex items-center justify-center">
            Sign up
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
};
