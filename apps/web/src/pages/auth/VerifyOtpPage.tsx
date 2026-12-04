import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { CheckCircle2, Info } from 'lucide-react';
import { AuthLayout } from '../../components/auth/AuthLayout.js';
import { OTPInput, Button } from '../../components/ui/index.js';
import { api } from '../../lib/api.js';
import { sanitizeRedirectPath } from '../../lib/safeRedirect.js';

export const VerifyOtpPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const email = searchParams.get('email') || '';

  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(30);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capacityReached, setCapacityReached] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((c) => c - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleVerify = async (codeToVerify?: string) => {
    const finalCode = codeToVerify || otp;
    if (finalCode.length < 6) {
      setError('Please enter all 6 digits of the code');
      return;
    }

    setError(null);
    setCapacityReached(false);
    setLoading(true);

    try {
      const res = await api.auth.verifyOtp({
        email,
        otp: finalCode,
      });

      try {
        Object.keys(sessionStorage).forEach((k) => {
          if (k.startsWith('smaran_onboarding_draft')) sessionStorage.removeItem(k);
        });
      } catch {}

      setSuccess('Verified! Setting up your workspace...');
      setTimeout(() => {
        navigate(sanitizeRedirectPath(res.redirect, '/onboarding/exam'));
      }, 1200);
    } catch (err: any) {
      const msg = err.message || 'Verification failed. Please try again.';
      const isCap =
        err.code === 'CAPACITY_REACHED' ||
        err.data?.code === 'CAPACITY_REACHED' ||
        Boolean(err.data?.full) ||
        msg.toLowerCase().includes('full right now');
      setCapacityReached(isCap);
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setError(null);
    setResending(true);

    try {
      await api.auth.resendOtp({ email });
      setCooldown(30);
    } catch (err: any) {
      setError(err.message || 'Failed to resend code');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Check your email"
      subtitle={
        email
          ? `Enter the 6-digit code sent to ${email}`
          : 'Enter the 6-digit code sent to your email'
      }
    >
      <div className="flex flex-col gap-6">
        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            data-testid={capacityReached ? 'state-smaran-full' : 'auth-error'}
            className="p-3.5 rounded-lg bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#F2C7C7] dark:border-[#4A383C] text-[#171214] dark:text-[#F4E9EA] text-xs font-medium animate-fadeIn flex flex-col gap-2"
          >
            <span className={capacityReached ? 'text-[#171214] dark:text-[#F4E9EA]' : 'text-[#B42318] dark:text-[#F29A93]'}>
              {error}
            </span>
            {capacityReached && (
              <div>
                <Link
                  to="/auth/login"
                  className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-[#171214] text-[#FFFFFF] dark:bg-[#FFB7C5] dark:text-[#171214] text-xs font-bold min-h-[44px]"
                >
                  Existing student? Log in &rarr;
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Success Alert */}
        {success && (
          <div className="p-3.5 rounded-lg bg-success/15 border border-success/40 text-text-main text-xs font-medium flex items-center gap-2 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 text-[#2E7D32] shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* 6-box OTP input */}
        <div className="flex flex-col items-center gap-2">
          <OTPInput
            value={otp}
            onChange={(val) => {
              setOtp(val);
              setError(null);
              if (val.length === 6) {
                handleVerify(val);
              }
            }}
            disabled={loading || Boolean(success)}
          />
        </div>

        {/* Resend Controls matching Figma Screen 3 (#80:3554) */}
        <div className="flex items-center justify-between text-xs px-1">
          {cooldown > 0 ? (
            <span className="text-[#C9BEC0] dark:text-[#5C4A4E] font-bold cursor-not-allowed select-none">
              Resend code
            </span>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="text-text-main dark:text-accent font-bold hover:underline focus:outline-none transition-colors min-h-[44px] min-w-[44px] inline-flex items-center"
            >
              {resending ? 'Sending...' : 'Resend code'}
            </button>
          )}

          <span className="text-text-muted font-normal">
            {cooldown > 0 ? `Available in 00:${cooldown < 10 ? `0${cooldown}` : cooldown}` : 'Available now'}
          </span>
        </div>

        {/* Verify Button */}
        <Button
          type="button"
          variant="primary"
          size="lg"
          isLoading={loading}
          disabled={otp.length !== 6 || Boolean(success)}
          onClick={() => handleVerify()}
          className="w-full"
        >
          Verify
        </Button>

        {/* Change email link directly under button */}
        <div className="text-center -mt-2">
          <Link
            to="/auth/signup"
            className="text-xs text-text-muted hover:text-text-main hover:underline transition-colors min-h-[44px] inline-flex items-center"
          >
            Change email
          </Link>
        </div>

        {/* OTP Note matching Figma Screen 3 */}
        <div className="p-3 bg-surface border border-border rounded-xl text-xs text-text-muted flex items-center gap-2.5">
          <Info className="w-4 h-4 text-text-muted shrink-0" />
          <span>This code expires in 10 minutes and works only once.</span>
        </div>
      </div>
    </AuthLayout>
  );
};
