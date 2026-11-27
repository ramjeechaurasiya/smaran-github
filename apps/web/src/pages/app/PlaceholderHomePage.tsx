import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, ShieldCheck, User, Sparkles } from 'lucide-react';
import smaranIcon from '../../assets/smaran_icon_v3.svg';
import { api } from '../../lib/api.js';
import { Button } from '../../components/ui/Button.js';

export const PlaceholderHomePage: React.FC = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    api.auth.getMe()
      .then((data) => {
        setUser(data.user);
      })
      .catch(() => {
        // Not authenticated, redirect to login
        navigate('/auth/login');
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.auth.logout();
      navigate('/auth/login');
    } catch {
      navigate('/auth/login');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-app text-text-main flex items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-text-muted">
          <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
          <span>Loading your Smaran dashboard...</span>
        </div>
      </div>
    );
  }

  const displayName = user?.first_name || user?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || '';

  return (
    <div className="min-h-screen bg-bg-app text-text-main flex flex-col justify-between p-4 sm:p-6 transition-colors duration-200">
      {/* Header */}
      <header className="w-full max-w-4xl mx-auto flex items-center justify-between py-4 border-b border-border">
        <div className="flex items-center gap-2.5">
          <img
            src={smaranIcon}
            alt="Smaran Logo"
            className="w-8 h-8 object-contain rounded-lg"
          />
          <span className="font-display font-bold text-2xl tracking-tight text-text-main flex items-center">
            Smaran
            <span className="font-normal text-accent ml-1.5 text-xl font-display">स्मरण</span>
          </span>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleLogout}
          isLoading={loggingOut}
          leftIcon={<LogOut className="w-3.5 h-3.5" />}
        >
          Log out
        </Button>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-xl mx-auto my-auto py-8">
        <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-sm text-center space-y-6">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-accent/20 border border-accent/40 flex items-center justify-center text-text-main">
            <Sparkles className="w-7 h-7 text-[#D58C9F] dark:text-accent" />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-text-main tracking-tight">
              Welcome to Smaran, {displayName}!
            </h1>
            <p className="text-sm text-text-muted mt-1.5">
              You are successfully authenticated and your session is active.
            </p>
          </div>

          {/* Account Details Box */}
          <div className="bg-bg-app border border-border rounded-xl p-4 text-left text-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-text-muted flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" /> Logged in as:
              </span>
              <span className="font-semibold text-text-main">{user?.email}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-text-muted flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-success" /> Email verification:
              </span>
              <span className="font-semibold text-success">Verified ✓</span>
            </div>
          </div>

          {import.meta.env.DEV && (
            <div className="pt-2 text-[11px] text-text-muted/60">
              Developer environment active
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-4xl mx-auto py-4 text-center text-xs text-text-muted">
        Smaran (स्मरण) — Built for Indian students preparing for JEE, NEET, Boards, SSC & Banking.
      </footer>
    </div>
  );
};
