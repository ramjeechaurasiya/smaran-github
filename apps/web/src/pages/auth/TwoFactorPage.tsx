import React, { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout.js';
import { OTPInput, Input, Button } from '../../components/ui/index.js';
import { api } from '../../lib/api.js';
import { sanitizeRedirectPath } from '../../lib/safeRedirect.js';

export const TwoFactorPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const pendingToken = searchParams.get('token') || '';

  const [code, setCode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async (submittedCode?: string) => {
    const finalCode = useBackup ? backupCode.trim() : (submittedCode || code);
    if (!finalCode) {
      setError(useBackup ? 'Please enter a backup code' : 'Please enter the 6-digit code');
      return;
    }

    if (!pendingToken) {
      setError('Invalid or expired login session. Please log in again.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await api.auth.verify2fa({
        pending_token: pendingToken,
        code: finalCode,
        is_backup: useBackup,
      });

      navigate(sanitizeRedirectPath(res.redirect, '/app'));
    } catch (err: any) {
      setError(err.message || 'Invalid authentication code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Two-factor verification"
      subtitle="Enter the 6-digit code from your authenticator app"
    >
      <div className="flex flex-col gap-5">
        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            data-testid="auth-error"
            className="p-3 rounded-lg bg-error/10 border border-error/30 text-error text-xs font-medium animate-fadeIn"
          >
            {error}
          </div>
        )}

        {!useBackup ? (
          <div className="flex flex-col items-center gap-2">
            <OTPInput
              value={code}
              onChange={(val) => {
                setCode(val);
                setError(null);
                if (val.length === 6) {
                  handleVerify(val);
                }
              }}
              disabled={loading}
            />
          </div>
        ) : (
          <div className="p-4 bg-app border border-border rounded-xl space-y-2">
            <span className="text-xs font-bold text-text-main block">Backup-code mode</span>
            <Input
              label="Single backup code"
              placeholder="XXXX-XXXX"
              value={backupCode}
              onChange={(e) => {
                setBackupCode(e.target.value);
                setError(null);
              }}
              autoFocus
            />
            <p className="text-[11px] text-text-muted">Each backup code works once</p>
          </div>
        )}

        <Button
          type="button"
          variant="primary"
          size="lg"
          isLoading={loading}
          disabled={(!useBackup && code.length !== 6) || (useBackup && !backupCode.trim())}
          onClick={() => handleVerify()}
          className="w-full"
        >
          {loading ? 'Verifying…' : 'Verify'}
        </Button>

        {/* Toggle between TOTP and Backup code */}
        <div className="text-center">
          <button
            type="button"
            onClick={() => {
              setUseBackup((prev) => !prev);
              setError(null);
            }}
            className="text-xs text-accent hover:underline font-medium transition-colors"
          >
            {useBackup
              ? 'Use authenticator app code instead'
              : 'Use a backup code instead'}
          </button>
        </div>

        {/* Back to Login */}
        <div className="text-center text-xs text-text-muted pt-2 border-t border-border">
          <Link to="/auth/login" className="text-text-main font-semibold hover:underline">
            ← Back to login
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
};
