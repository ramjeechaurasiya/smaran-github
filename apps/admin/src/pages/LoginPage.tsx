import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock, AlertCircle, Sun, Moon, ArrowLeft, Loader2 } from 'lucide-react';
import { Logo } from '../components/ui/Logo';
import { useAdminAuth } from '../context/AdminAuthContext';
import { ApiError, clearAdminToken } from '../lib/api';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const sessionExpired = searchParams.get('expired') === 'true';
  const { login, verify2fa, logout, admin, isLoading: isAuthLoading } = useAdminAuth();

  // Redirect if already authenticated, UNLESS session has expired
  useEffect(() => {
    if (sessionExpired) {
      clearAdminToken();
      logout().catch(() => {});
      return;
    }
    if (!isAuthLoading && admin) {
      navigate('/overview', { replace: true });
    }
  }, [admin, isAuthLoading, navigate, sessionExpired]);

  // Step 1 state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isPasswordInvalid, setIsPasswordInvalid] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Step 2 (2FA) state
  const [step, setStep] = useState<'credentials' | '2fa'>('credentials');
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  // Theme toggle
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return (
      document.documentElement.classList.contains('dark') ||
      document.documentElement.getAttribute('data-theme') === 'dark'
    );
  });

  const toggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
    }
  }, [isDark]);

  const digitRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];

  // Focus first digit box when 2FA step opens
  useEffect(() => {
    if (step === '2fa') {
      digitRefs[0].current?.focus();
    }
  }, [step]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsPasswordInvalid(false);

    if (!email.trim() || !password) {
      setLoginError('Please enter both your admin email and password.');
      setIsPasswordInvalid(false);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await login(email.trim(), password);
      if (res.requires_2fa && res.pending_token) {
        setPendingToken(res.pending_token);
        setStep('2fa');
      } else {
        navigate('/overview');
      }
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          // Invalid credentials: show banner and red field error
          setLoginError(err.message || 'That password isn’t right. Try again or reset it.');
          setIsPasswordInvalid(true);
        } else if (err.status === 403) {
          // 403: account disabled, 2FA setup required, or forbidden - no field error
          setLoginError(err.message || 'Access denied.');
          setIsPasswordInvalid(false);
        } else if (err.status >= 500) {
          // 5xx server error: friendly neutral copy, never show raw 500 or wrong-password error
          setLoginError('Something went wrong on our side. Please try again in a moment.');
          setIsPasswordInvalid(false);
        } else {
          // Other 4xx client errors (e.g. 400 validation, 429 rate limit) - no field error
          setLoginError(err.message || 'Something went wrong on our side. Please try again in a moment.');
          setIsPasswordInvalid(false);
        }
      } else {
        // Network error, fetch failed, or timeout
        setLoginError('Something went wrong on our side. Please try again in a moment.');
        setIsPasswordInvalid(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDigitChange = (index: number, value: string) => {
    setCodeError(null);
    const cleaned = value.replace(/\D/g, '');
    if (!cleaned) {
      const newDigits = [...digits];
      newDigits[index] = '';
      setDigits(newDigits);
      return;
    }

    // Handle paste or auto-fill of multiple digits
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 6).split('');
      const newDigits = [...digits];
      chars.forEach((ch, idx) => {
        if (idx < 6) newDigits[idx] = ch;
      });
      setDigits(newDigits);
      const nextIdx = Math.min(chars.length, 5);
      digitRefs[nextIdx].current?.focus();
      return;
    }

    const newDigits = [...digits];
    newDigits[index] = cleaned.slice(-1);
    setDigits(newDigits);

    if (index < 5) {
      digitRefs[index + 1].current?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const newDigits = [...digits];
      if (newDigits[index]) {
        newDigits[index] = '';
        setDigits(newDigits);
      } else if (index > 0) {
        newDigits[index - 1] = '';
        setDigits(newDigits);
        digitRefs[index - 1].current?.focus();
      }
      return;
    }

    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      digitRefs[index - 1].current?.focus();
      return;
    }

    if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      digitRefs[index + 1].current?.focus();
      return;
    }

    // Drop non-digit single character keys
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!/^\d$/.test(e.key)) {
        e.preventDefault();
        return;
      }

      e.preventDefault();
      setCodeError(null);
      const newDigits = [...digits];
      newDigits[index] = e.key;
      setDigits(newDigits);

      if (index < 5) {
        digitRefs[index + 1].current?.focus();
      }
      // If index === 5, stay on box 5 (do not move out of bounds)
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/[^0-9a-zA-Z]/g, '');
    if (!pasted) return;
    const chars = pasted.slice(0, 6).split('');
    const newDigits = ['', '', '', '', '', ''];
    chars.forEach((ch, idx) => {
      if (idx < 6) newDigits[idx] = ch;
    });
    setDigits(newDigits);
    setCodeError(null);
    const focusIdx = Math.min(chars.length, 5);
    digitRefs[focusIdx]?.current?.focus();
  };

  const handle2faSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingToken) return;

    const fullCode = digits.join('').trim();
    if (fullCode.length < 6) {
      setCodeError('Please enter the full 6-digit verification code.');
      return;
    }

    setIsVerifying(true);
    setCodeError(null);

    try {
      await verify2fa(pendingToken, fullCode);
      navigate('/overview');
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.status >= 500) {
          setCodeError('Something went wrong on our side. Please try again in a moment.');
        } else {
          setCodeError(err.message);
        }
      } else {
        setCodeError('That code isn’t right. Try the current code from your app.');
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const is2faComplete = digits.every((d) => d.length > 0);

  return (
    <div className="min-h-screen bg-[var(--primitive-surface-light)] dark:bg-[var(--primitive-surface-dark)] text-[var(--primitive-near-black)] dark:text-[#F4E9EA] flex flex-col justify-between p-6 sm:p-10 lg:p-16 transition-colors">
      {/* Auth Header */}
      <header className="w-full flex items-center justify-between max-w-5xl mx-auto">
        <div className="flex items-center gap-4">
          <Logo width={184} height={48} className="h-10 w-auto" />
          <span className="text-base font-medium text-[var(--primitive-near-black)] dark:text-white">
            Admin
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            id="btn-theme-toggle-login"
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Centered Authentication Card */}
      <main className="my-auto py-8 flex items-center justify-center">
        {step === 'credentials' ? (
          /* Step 1: Login Card (Frames 110:11941, 110:11993, 110:12055) */
          <div
            id="login-card"
            className="w-full max-w-[520px] bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] rounded-[24px] p-8 sm:p-10 shadow-[0px_4px_12px_rgba(36,27,29,0.08)] space-y-6"
          >
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-[28px] font-medium tracking-tight text-[var(--primitive-near-black)] dark:text-white">
                Welcome back
              </h2>
              <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Log in to Smaran Admin with your existing account.
              </p>
            </div>

            {/* Session Expired Banner */}
            {sessionExpired && !loginError && (
              <div
                id="session-expired-banner"
                role="alert"
                className="p-3.5 rounded-xl bg-[#FFF8FA] dark:bg-[#3D1E22] border border-[#F2C7C7] dark:border-[#B42318] text-[#B42318] dark:text-[#FFB7C5] text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                <span>Your session has expired. Please log in again.</span>
              </div>
            )}

            {/* Error Banner */}
            {loginError && (
              <div
                id="login-error-banner"
                role="alert"
                className="p-3.5 rounded-xl bg-[#FFF8FA] dark:bg-[#3D1E22] border border-[#F2C7C7] dark:border-[#B42318] text-[#B42318] dark:text-[#FFB7C5] text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-5">
              {/* Email field */}
              <div className="space-y-1.5">
                <label
                  htmlFor="input-admin-email"
                  className="block text-xs font-semibold text-[var(--primitive-ink)] dark:text-[#EADEDE]"
                >
                  Email
                </label>
                <input
                  id="input-admin-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your admin email"
                  required
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] bg-white dark:bg-[#171214] text-[var(--primitive-near-black)] dark:text-white placeholder:text-[#6B5A5C] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent-primary)] disabled:opacity-50"
                />
              </div>

              {/* Password field */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="input-admin-password"
                    className="block text-xs font-semibold text-[var(--primitive-ink)] dark:text-[#EADEDE]"
                  >
                    Password
                  </label>
                  <button
                    id="btn-toggle-password"
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="min-h-[44px] min-w-[44px] px-2.5 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:underline inline-flex items-center justify-center gap-1"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showPassword ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[var(--primitive-text-secondary-light)]">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="input-admin-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (isPasswordInvalid) setIsPasswordInvalid(false);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="••••••••••••"
                    required
                    disabled={isSubmitting}
                    className={`w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl border bg-white dark:bg-[#171214] text-[var(--primitive-near-black)] dark:text-white placeholder:text-[#6B5A5C] text-sm focus:outline-none focus:ring-2 disabled:opacity-50 ${
                      isPasswordInvalid
                        ? 'border-[#B3261E] dark:border-[#F29A93] focus:ring-[#B3261E]'
                        : 'border-[var(--primitive-border-light)] dark:border-[#4A383C] focus:ring-[var(--color-accent-primary)]'
                    }`}
                  />
                  {isPasswordInvalid && (
                    <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-[#B3261E]">
                      <AlertCircle className="w-4 h-4" />
                    </div>
                  )}
                </div>
                {isPasswordInvalid && (
                  <p id="password-field-error" className="text-xs text-[#B3261E] dark:text-[#F29A93]">
                    That password isn’t right
                  </p>
                )}
              </div>

              {/* Forgot password */}
              <div className="pt-0.5">
                <button
                  id="btn-forgot-password"
                  type="button"
                  onClick={() =>
                    alert(
                      'Admin passwords are managed via CLI script (scripts/create_admin.mjs). Contact system administrator.'
                    )
                  }
                  className="min-h-[44px] min-w-[44px] px-2 text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:underline inline-flex items-center"
                >
                  Forgot password?
                </button>
              </div>

              {/* Primary action */}
              <button
                id="btn-admin-login"
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#7B3F57] hover:bg-[#683348] text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Logging in…</span>
                  </>
                ) : (
                  <span>Log in</span>
                )}
              </button>

              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                Admin accounts are created outside the app. If two-factor authentication is on, enter
                your code after your password.
              </p>
            </form>
          </div>
        ) : (
          /* Step 2: 2FA Verification Card (Frames 110:12118, 110:12214, 110:12310, 110:12407) */
          <div
            id="twofa-card"
            className="w-full max-w-[580px] bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] rounded-[24px] p-8 sm:p-10 shadow-[0px_4px_12px_rgba(36,27,29,0.08)] space-y-6"
          >
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-[28px] font-medium tracking-tight text-[var(--primitive-near-black)] dark:text-white">
                Two-factor verification
              </h2>
              <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Enter the 6-digit code from your authenticator app
              </p>
            </div>

            {/* Error Banner */}
            {codeError && (
              <div
                id="twofa-error-banner"
                role="alert"
                className="p-3.5 rounded-xl bg-[#FFF8FA] dark:bg-[#3D1E22] border border-[#F2C7C7] dark:border-[#B42318] text-[#B42318] dark:text-[#FFB7C5] text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                <span>{codeError}</span>
              </div>
            )}

            <form onSubmit={handle2faSubmit} className="space-y-6">
              {/* Six-digit boxes */}
              <div className="flex items-center justify-between gap-2 sm:gap-3 py-2">
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    id={`input-2fa-digit-${index}`}
                    ref={digitRefs[index]}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(index, e)}
                    onPaste={handlePaste}
                    disabled={isVerifying}
                    aria-label={`Digit ${index + 1}`}
                    className={`w-12 h-14 sm:w-14 sm:h-16 text-center text-xl sm:text-2xl font-medium rounded-xl border bg-white dark:bg-[#171214] text-[var(--primitive-near-black)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57] transition-all disabled:opacity-50 ${
                      codeError
                        ? 'border-[#B42318] text-[#B42318] dark:border-[#F29A93] dark:text-[#F29A93]'
                        : 'border-[var(--primitive-border-light)] dark:border-[#4A383C]'
                    }`}
                  />
                ))}
              </div>

              {/* Actions */}
              <div className="space-y-3">
                <button
                  id="btn-admin-verify-2fa"
                  type="submit"
                  disabled={!is2faComplete || isVerifying}
                  className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
                    is2faComplete && !isVerifying
                      ? 'bg-[#7B3F57] hover:bg-[#683348] text-white cursor-pointer'
                      : 'bg-[#C9BEC0] dark:bg-[#4A383C] text-white/80 cursor-not-allowed opacity-65'
                  }`}
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying…</span>
                    </>
                  ) : (
                    <span>Verify</span>
                  )}
                </button>

                <button
                  id="btn-admin-back-to-login"
                  type="button"
                  onClick={() => {
                    setStep('credentials');
                    setCodeError(null);
                    setPendingToken(null);
                    setDigits(['', '', '', '', '', '']);
                  }}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-[var(--color-accent-primary)] text-[var(--color-accent-primary)] dark:border-[#FFB7C5] dark:text-[#FFB7C5] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to login</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {/* Legal Links */}
      <footer className="w-full flex items-center justify-center gap-4 max-w-5xl mx-auto pt-6 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex-wrap">
        <a
          id="link-privacy"
          href="#privacy"
          className="hover:underline px-3 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
        >
          Privacy
        </a>
        <a
          id="link-terms"
          href="#terms"
          className="hover:underline px-3 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
        >
          Terms
        </a>
        <a
          id="link-security"
          href="#security"
          className="hover:underline px-3 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
        >
          Report a security issue
        </a>
      </footer>
    </div>
  );
};

