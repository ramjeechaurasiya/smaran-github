import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Info, AlertTriangle } from 'lucide-react';
import { AuthLayout } from '../../components/auth/AuthLayout.js';
import { GoogleButton } from '../../components/auth/GoogleButton.js';
import { TurnstileWidget, TURNSTILE_LOAD_ERROR, TURNSTILE_REQUIRED_ERROR, clearTurnstileError, useTurnstile } from '../../components/auth/TurnstileWidget.js';
import { Input, PasswordInput, Button, Checkbox } from '../../components/ui/index.js';
import { api } from '../../lib/api.js';

export const SignupPage: React.FC = () => {
  const navigate = useNavigate();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [showPasswordTooltip, setShowPasswordTooltip] = useState(false);

  const [loading, setLoading] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [breachedError, setBreachedError] = useState<string | null>(null);

  const [capacityError, setCapacityError] = useState<string | null>(null);
  const [isGoogleEnabled, setIsGoogleEnabled] = useState(false);
  const turnstile = useTurnstile();

  React.useEffect(() => {
    api.auth.checkCapacity().then((res) => {
      if (res.full) {
        setCapacityError(
          res.message || 'Smaran is in a small private trial and is full right now. Please try again later.'
        );
      }
    }).catch(() => {});

    api.auth.getGoogleStatus().then((res) => {
      setIsGoogleEnabled(Boolean(res?.enabled));
    }).catch(() => setIsGoogleEnabled(false));
  }, []);

  const passwordMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  // Strength score based on Figma 12-char rule
  let strengthScore = 0;
  if (password.length >= 12) strengthScore++;
  if (/[A-Z]/.test(password) && /[0-9]/.test(password)) strengthScore++;
  if (/[^A-Za-z0-9]/.test(password)) strengthScore++;

  // When breached, cap strength meter at Weak (score 0)
  if (breachedError) {
    strengthScore = 0;
  }

  const strengthLabels = ['Weak password', 'Fair password', 'Good password', 'Strong password'];
  const strengthColors = ['bg-error', 'bg-warning', 'bg-[#FFE1B3]', 'bg-success'];
  const strengthTextColors = ['text-error', 'text-warning', 'text-warning', 'text-[#2E7D32]'];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setEmailError(null);
    setBreachedError(null);

    const full_name = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
    if (!full_name) {
      setGeneralError('Please enter your name');
      return;
    }
    if (!email.trim()) {
      setEmailError('Please enter your email address');
      return;
    }
    if (password.length < 12) {
      setGeneralError('Use at least 12 characters');
      return;
    }
    if (password !== confirmPassword) {
      setGeneralError('Passwords do not match');
      return;
    }
    if (!agreeTerms) {
      setGeneralError('Please accept the Terms and Privacy Policy');
      return;
    }
    if (!turnstile.canSubmit) {
      setGeneralError(TURNSTILE_REQUIRED_ERROR);
      return;
    }

    setLoading(true);
    try {
      await api.auth.signup({
        full_name,
        email: email.trim().toLowerCase(),
        password,
        phone: phone.trim() || undefined,
        ...turnstile.tokenPayload,
      });
      try {
        Object.keys(sessionStorage).forEach((k) => {
          if (k.startsWith('smaran_onboarding_draft')) sessionStorage.removeItem(k);
        });
      } catch {}
      navigate(`/auth/verify-otp?email=${encodeURIComponent(email.trim().toLowerCase())}`);
    } catch (err: any) {
      const msg = err.message || 'Failed to create account';
      const lowerMsg = msg.toLowerCase();
      if (
        err.code === 'CAPACITY_REACHED' ||
        err.data?.code === 'CAPACITY_REACHED' ||
        err.data?.full ||
        lowerMsg.includes('smaran is full') ||
        lowerMsg.includes('full right now')
      ) {
        setCapacityError(msg);
      } else if (msg.includes('breach') || msg.includes('appeared in data breaches')) {
        setBreachedError('This password has appeared in data breaches before');
      } else if (msg.includes('already exists') || msg.includes('already linked') || msg.includes('already registered') || err.field === 'email' || err.data?.field === 'email') {
        setEmailError('This email is already linked to a Smaran account.');
      } else {
        setGeneralError(msg);
      }
      turnstile.reset();
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create your study space"
      subtitle="Start with the details that help Smaran set up the right study path."
      isSplit={true}
    >
      <div className="flex flex-col gap-5">
        {/* L1 Capacity Full Clear State */}
        {capacityError && (
          <div
            id="state-smaran-full"
            data-testid="state-smaran-full"
            role="alert"
            className="p-4 rounded-xl bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#F2C7C7] dark:border-[#4A383C] text-[#171214] dark:text-[#F4E9EA] flex flex-col gap-2.5 animate-fadeIn"
          >
            <div className="flex items-center gap-2 font-bold text-sm text-[#171214] dark:text-[#F4E9EA]">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#B42318] dark:text-[#FFB7C5]" />
              <span>Private trial full</span>
            </div>
            <p
              id="text-capacity-full-message"
              className="text-xs leading-relaxed font-medium text-[#6B5A5C] dark:text-[#C9B7B9]"
            >
              {capacityError}
            </p>
            <div className="pt-1">
              <Link
                to="/auth/login"
                id="link-capacity-login"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#171214] text-[#FFFFFF] hover:bg-[#241B1D] dark:bg-[#FFB7C5] dark:text-[#171214] dark:hover:bg-[#F2C7C7] text-xs font-bold transition-colors min-h-[44px] min-w-[44px]"
              >
                <span>Existing student? Log in &rarr;</span>
              </Link>
            </div>
          </div>
        )}

        {/* Google Continue Button (shown only when Google OAuth is configured) */}
        {isGoogleEnabled && (
          <>
            <GoogleButton />

            {/* Divider */}
            <div className="relative flex items-center justify-center my-1">
              <div className="w-full border-t border-border" />
              <span className="bg-bg-app lg:bg-surface px-3 text-xs text-text-muted absolute uppercase tracking-wider font-medium">
                or use email
              </span>
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* First name & Last name grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              id="first-name"
              label="First name"
              type="text"
              placeholder="Enter details"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
              autoFocus
            />
            <Input
              id="last-name"
              label="Last name"
              type="text"
              placeholder="Enter details"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>

          <div>
            <Input
              id="email"
              label="Email"
              type="email"
              placeholder="Enter details"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              error={emailError ? emailError : undefined}
              hideErrorMessage={true}
              required
            />
            {emailError ? (
              <p className="text-xs text-error mt-1.5 flex items-center gap-1 animate-fadeIn">
                <span>{emailError}</span>
                <Link
                  to="/auth/login"
                  className="font-semibold underline hover:text-text-main transition-colors ml-1 whitespace-nowrap"
                >
                  Log in &rarr;
                </Link>
              </p>
            ) : (
              <p className="text-[11px] text-text-muted mt-1">
                We’ll send a verification code
              </p>
            )}
          </div>

          {/* Password & Confirm password fields (Figma #80:2059) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            {/* Password Column */}
            <div className="relative flex flex-col">
              <div className="flex items-center justify-between h-5 mb-1">
                <span className="text-xs font-medium text-text-main">Password</span>
                <button
                  type="button"
                  onMouseEnter={() => setShowPasswordTooltip(true)}
                  onMouseLeave={() => setShowPasswordTooltip(false)}
                  onClick={() => setShowPasswordTooltip((prev) => !prev)}
                  className="text-text-muted hover:text-text-main text-xs min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 -mr-2 focus:outline-none"
                  aria-label="Password requirements"
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>

              {showPasswordTooltip && (
                <div className="absolute right-0 -top-12 z-20 w-64 bg-[#241B1D] text-white text-xs px-3 py-2 rounded-md shadow-lg border border-border text-center animate-fadeIn">
                  Use at least 12 characters. We check against known breaches.
                </div>
              )}

              <PasswordInput
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setBreachedError(null);
                }}
                required
              />
              <p className="text-[11px] text-text-muted mt-1">
                Use at least 12 characters
              </p>
            </div>

            {/* Confirm Password Column */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between h-5 mb-1">
                <span className="text-xs font-medium text-text-main">Confirm password</span>
                <div className="w-3.5 h-3.5 invisible" aria-hidden="true" />
              </div>

              <PasswordInput
                placeholder="••••••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                error={passwordMismatch ? 'Passwords do not match' : undefined}
                required
              />
              <p className="text-[11px] text-text-muted mt-1">
                Re-enter your password
              </p>
            </div>
          </div>

          {/* Password Strength Meter (Figma #80:2074) */}
          {password.length > 0 && (
            <div className="flex flex-col gap-1.5 mt-0.5 animate-fadeIn">
              <div className="flex items-center gap-1.5">
                {[0, 1, 2, 3].map((step) => (
                  <div
                    key={step}
                    className={`h-1.5 flex-1 rounded-full transition-all duration-200 ${
                      step <= strengthScore ? strengthColors[strengthScore] : 'bg-border'
                    }`}
                  />
                ))}
              </div>
              <span className={`text-xs font-medium ${strengthTextColors[strengthScore]}`}>
                {strengthLabels[strengthScore]}
              </span>

              {/* Breached alert callout */}
              {breachedError && (
                <div className="flex items-start gap-2 p-2.5 rounded bg-error/10 border border-error/30 text-error text-xs mt-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Security Alert: </span>
                    {breachedError}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Student details (Figma #80:2081) */}
          <div className="mt-1">
            <Input
              id="signup-phone"
              label="Phone (optional)"
              type="tel"
              placeholder="Enter details"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          {/* Terms checkbox (Figma #80:2099) */}
          <div className="mt-1" id="signup-terms-container">
            <Checkbox
              id="signup-agree-terms"
              label={
                <span className="text-xs text-text-muted">
                  I agree to the{' '}
                  <Link
                    to="/terms"
                    id="signup-link-terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-text-main underline hover:text-accent"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Terms
                  </Link>{' '}
                  and{' '}
                  <Link
                    to="/privacy"
                    id="signup-link-privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-text-main underline hover:text-accent"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Privacy Policy
                  </Link>
                </span>
              }
              checked={agreeTerms}
              onChange={(e) => setAgreeTerms(e.target.checked)}
            />
          </div>

          {/* Figma Screen 2 Password trust note (Figma #80:2106) */}
          <div className="relative group">
            {/* Green Trust message (#80:2107) */}
            <div
              tabIndex={0}
              aria-describedby="trust-tooltip"
              className="p-2.5 rounded-lg bg-[#D5F3D8] dark:bg-[#2E7D32]/20 border border-[#A8CDAA]/40 dark:border-[#2E7D32]/40 flex items-center justify-between text-xs text-[#171214] dark:text-[#D5F3D8] cursor-help focus:outline-none focus:ring-1 focus:ring-[#2E7D32]"
            >
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#2E7D32] dark:text-[#A8CDAA] shrink-0" />
                <span>Your password is encrypted and protected.</span>
              </div>
              <Info className="w-3.5 h-3.5 text-[#2E7D32]/70 dark:text-[#A8CDAA]/70 shrink-0" />
            </div>

            {/* Dark Trust tooltip (#80:2110) - revealed on hover / focus */}
            <div
              id="trust-tooltip"
              role="tooltip"
              className="absolute left-0 right-0 -top-10 z-20 hidden group-hover:block group-focus-within:block p-2 rounded-lg bg-[#241B1D] text-[#F4E9EA] text-[11px] text-center font-medium shadow-lg border border-border/40 animate-fadeIn pointer-events-none"
            >
              Your password is encrypted and never visible to anyone, including us
            </div>
          </div>

          <TurnstileWidget
            onToken={(tok) => {
              turnstile.setToken(tok);
              if (tok) setGeneralError(clearTurnstileError);
            }}
            onError={() => setGeneralError(TURNSTILE_LOAD_ERROR)}
            resetSignal={turnstile.resetSignal}
          />

          {/* General/Server error positioned near submit button, never at top */}
          {generalError && (
            <div
              role="alert"
              data-testid="auth-error"
              className="p-3 rounded-lg bg-error/10 border border-error/30 text-error text-xs font-medium animate-fadeIn"
            >
              {generalError}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            isLoading={loading}
            disabled={loading || !!capacityError || !turnstile.canSubmit}
            className="w-full mt-1 min-h-[44px]"
          >
            {capacityError ? 'Registration full' : (loading ? 'Creating account…' : 'Create account')}
          </Button>
        </form>

        {/* Login Link */}
        <div className="text-center text-xs text-text-muted pt-2 flex items-center justify-center gap-1 min-h-[44px]">
          Already have an account?{' '}
          <Link to="/auth/login" className="text-text-main font-semibold hover:underline min-h-[44px] min-w-[44px] px-2 inline-flex items-center justify-center">
            Log in
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
};
