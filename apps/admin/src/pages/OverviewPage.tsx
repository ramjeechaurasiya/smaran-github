import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  AlertCircle,
  RefreshCw,
  UserCheck,
  Calendar,
  TrendingUp,
  Clock,
  BookOpen,
  ArrowRight,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { adminFetch } from '../lib/api';
import { useAdminAuth } from '../context/AdminAuthContext';

interface OverviewStats {
  total_users: number;
  verified_users: number;
  new_today: number;
  new_this_week: number;
  new_this_month: number;
}

export const OverviewPage: React.FC = () => {
  const { admin } = useAdminAuth();
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [toVerifyCount, setToVerifyCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminFetch<OverviewStats>('/overview');
      setStats(data);
    } catch (err: any) {
      setError(err.message || 'Couldn’t load user counts');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchToVerifyBadge = async () => {
    try {
      const data = await adminFetch<{ to_verify_count?: number }>('/syllabus?filter=to_verify');
      if (typeof data.to_verify_count === 'number') {
        setToVerifyCount(data.to_verify_count);
      }
    } catch {
      // Non-blocking for overview
    }
  };

  useEffect(() => {
    fetchOverview();
    fetchToVerifyBadge();
  }, []);

  const isZeroUsers = stats !== null && stats.total_users === 0;

  // Local time greeting
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const adminDisplayName = admin?.name || admin?.email?.split('@')[0] || 'Administrator';
  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const verifiedPercent =
    stats && stats.total_users > 0
      ? Math.round((stats.verified_users / stats.total_users) * 100)
      : 0;

  // SVG Donut calculations
  const donutRadius = 38;
  const donutCircumference = 2 * Math.PI * donutRadius; // ~238.76
  const donutOffset =
    donutCircumference - (Math.min(100, Math.max(0, verifiedPercent)) / 100) * donutCircumference;

  // Proportional progress widths for cards
  const totalVal = stats?.total_users || 0;
  const todayVal = stats?.new_today || 0;
  const weekVal = stats?.new_this_week || 0;
  const monthVal = stats?.new_this_month || 0;

  const maxNew = Math.max(1, todayVal, weekVal, monthVal);

  const cards = [
    {
      id: 'card-total-users',
      overline: 'Platform',
      title: 'Total users',
      value: stats?.total_users,
      icon: Users,
      caption: isZeroUsers ? 'Zero users state' : 'All registered student accounts',
      accentColor: 'text-[#7B3F57] dark:text-[#FFB7C5]',
      iconBg: 'bg-[#FFB7C5]/25 dark:bg-[#FFB7C5]/15',
      topBorder: 'border-t-[#7B3F57] dark:border-t-[#FFB7C5]',
      barColor: 'bg-[#7B3F57] dark:bg-[#FFB7C5]',
      barWidth: totalVal > 0 ? 100 : 0,
      hoverBorder: 'hover:border-[#7B3F57]/50',
    },
    {
      id: 'card-verified-users',
      overline: 'Attestation',
      title: 'Verified users',
      value: stats?.verified_users,
      icon: UserCheck,
      caption: isZeroUsers ? 'Zero users state' : `${verifiedPercent}% of total accounts verified`,
      accentColor: 'text-[#059669] dark:text-[#34D399]',
      iconBg: 'bg-[#D1FAE5] dark:bg-[#064E3B]/40',
      topBorder: 'border-t-[#059669] dark:border-t-[#34D399]',
      barColor: 'bg-[#059669] dark:bg-[#34D399]',
      barWidth: totalVal > 0 ? verifiedPercent : 0,
      hoverBorder: 'hover:border-[#059669]/50',
    },
    {
      id: 'card-new-today',
      overline: 'New sign-ups',
      title: 'Today',
      value: stats?.new_today,
      icon: Clock,
      caption: isZeroUsers ? 'Zero users state' : 'Registered since 00:00 IST',
      accentColor: 'text-[#2563EB] dark:text-[#60A5FA]',
      iconBg: 'bg-[#DBEAFE] dark:bg-[#1E3A8A]/40',
      topBorder: 'border-t-[#2563EB] dark:border-t-[#60A5FA]',
      barColor: 'bg-[#2563EB] dark:bg-[#60A5FA]',
      barWidth: maxNew > 0 ? Math.round((todayVal / maxNew) * 100) : 0,
      hoverBorder: 'hover:border-[#2563EB]/50',
    },
    {
      id: 'card-new-week',
      overline: 'New sign-ups',
      title: 'This week',
      value: stats?.new_today !== undefined ? stats?.new_this_week : undefined,
      icon: Calendar,
      caption: isZeroUsers ? 'Zero users state' : 'Past 7 calendar days',
      accentColor: 'text-[#7C3AED] dark:text-[#A78BFA]',
      iconBg: 'bg-[#EDE9FE] dark:bg-[#4C1D95]/40',
      topBorder: 'border-t-[#7C3AED] dark:border-t-[#A78BFA]',
      barColor: 'bg-[#7C3AED] dark:bg-[#A78BFA]',
      barWidth: maxNew > 0 ? Math.round((weekVal / maxNew) * 100) : 0,
      hoverBorder: 'hover:border-[#7C3AED]/50',
    },
    {
      id: 'card-new-month',
      overline: 'New sign-ups',
      title: 'This month',
      value: stats?.new_this_month,
      icon: TrendingUp,
      caption: isZeroUsers ? 'Zero users state' : 'Past 30 calendar days',
      accentColor: 'text-[#D97706] dark:text-[#FBBF24]',
      iconBg: 'bg-[#FEF3C7] dark:bg-[#78350F]/40',
      topBorder: 'border-t-[#D97706] dark:border-t-[#FBBF24]',
      barColor: 'bg-[#D97706] dark:bg-[#FBBF24]',
      barWidth: maxNew > 0 ? Math.round((monthVal / maxNew) * 100) : 0,
      hoverBorder: 'hover:border-[#D97706]/50',
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8" id="overview-page">
      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5">
        <span>Admin</span>
        <span aria-hidden="true" className="opacity-50">/</span>
        <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white" aria-current="page">Overview</span>
      </nav>

      {/* Top Welcome Banner with Gradient & Accent */}
      <div className="relative overflow-hidden p-6 sm:p-7 rounded-2xl bg-gradient-to-r from-[#FFF0F4] via-white to-[#FBF8FA] dark:from-[#2E1A22] dark:via-[#241B1D] dark:to-[#1C1517] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-sm">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/15 text-[#7B3F57] dark:text-[#FFB7C5]">
              <Sparkles className="w-3 h-3" />
              Smaran Admin Operations
            </div>
            <h2 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
              {greeting}, {adminDisplayName} · Account overview
            </h2>
            <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              {todayFormatted} · User counts only. No study content or activity charts are shown here.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white/90 dark:bg-black/30 border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] shadow-xs">
              <ShieldCheck className="w-4 h-4 text-[#059669] dark:text-[#34D399]" />
              Privacy Boundary Active
            </span>
          </div>
        </div>
      </div>

      {/* Loading Skeleton State (Frame 110:12593) */}
      {isLoading && (
        <div id="overview-loading-state" className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-44 p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] flex flex-col justify-between animate-pulse shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="h-4 w-28 bg-gray-200 dark:bg-gray-700 rounded" />
                  <div className="h-8 w-8 bg-gray-200 dark:bg-gray-700 rounded-full" />
                </div>
                <div className="h-9 w-16 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="h-3 w-32 bg-gray-200 dark:bg-gray-700 rounded" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-56 p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 animate-pulse">
              <div className="h-5 w-36 bg-gray-200 dark:bg-gray-700 rounded" />
              <div className="h-32 bg-gray-100 dark:bg-gray-800 rounded-xl" />
            </div>
            <div className="h-56 p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 animate-pulse">
              <div className="h-5 w-36 bg-gray-200 dark:bg-gray-700 rounded" />
              <div className="h-32 bg-gray-100 dark:bg-gray-800 rounded-xl" />
            </div>
          </div>
        </div>
      )}

      {/* Error State with Retry (Frame 110:12645) */}
      {!isLoading && error && (
        <div
          id="overview-error-state"
          className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 shadow-sm"
        >
          <div className="flex items-center gap-3 text-[#B42318] dark:text-[#FFB7C5]">
            <AlertCircle className="w-6 h-6 flex-shrink-0" />
            <h3 className="text-xl font-medium tracking-tight">Couldn’t load user counts</h3>
          </div>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Your data has not changed. Try again when you’re ready.
          </p>
          <div>
            <button
              id="btn-overview-retry"
              type="button"
              onClick={fetchOverview}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#7B3F57] hover:bg-[#683348] text-white text-sm font-medium transition-colors inline-flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shadow-sm"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try again</span>
            </button>
          </div>
        </div>
      )}

      {/* Default & Zero Users States (Frames 110:12505 & 110:12699) */}
      {!isLoading && !error && stats && (
        <div id="overview-content" className="space-y-8">
          {/* Stat Tiles Grid with individual top border accent lines & hover lift */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.id}
                  id={card.id}
                  className={`h-44 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] border-t-4 ${card.topBorder} flex flex-col justify-between shadow-[0px_2px_8px_rgba(36,27,29,0.04)] hover:shadow-lg transition-all duration-200 ease-out hover:-translate-y-1 ${card.hoverBorder}`}
                >
                  {/* Div 1: Header (Title span & Icon) */}
                  <div className="flex items-start justify-between gap-2 text-[var(--primitive-near-black)] dark:text-white">
                    <span className="flex flex-col min-w-0">
                      {card.overline && (
                        <span className="text-[11px] font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] tracking-wide uppercase">
                          {card.overline}
                        </span>
                      )}
                      <span className="text-sm font-semibold text-[var(--primitive-near-black)] dark:text-[#EADEDE] leading-tight break-words">
                        {card.title}
                      </span>
                    </span>
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 shadow-xs ${card.iconBg}`}
                    >
                      <Icon className={`w-4 h-4 ${card.accentColor}`} />
                    </span>
                  </div>

                  {/* Div 2: Big Number Value (Targeted by tests e.g. #card-total-users div:nth-child(2)) */}
                  <div className="text-3xl sm:text-4xl font-bold tracking-tight font-sans tabular-nums text-[var(--primitive-near-black)] dark:text-white">
                    {typeof card.value === 'number' ? card.value : '—'}
                  </div>

                  {/* Div 3: Descriptive Caption + mini CSS sparkline */}
                  <div className="space-y-1.5">
                    <div className="w-full h-1.5 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${card.barColor}`}
                        style={{ width: `${card.barWidth}%` }}
                      />
                    </div>
                    <div className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] truncate">
                      {card.caption}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Verification & Sign-up Momentum Visualizations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Verification Ratio Visual (Proper SVG Donut) */}
            <div className="p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-base font-bold text-[var(--primitive-near-black)] dark:text-white">
                    Account Verification Status
                  </h3>
                  <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Proportion of registered students with verified email
                  </p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#D1FAE5] text-[#065F46] dark:bg-[#064E3B]/50 dark:text-[#34D399] border border-[#A7F3D0] dark:border-[#065F46]">
                  {verifiedPercent}% Verified
                </span>
              </div>

              <div
                className="flex flex-col sm:flex-row items-center justify-around gap-6 pt-2"
                aria-label={`Verification summary: ${stats.verified_users} of ${stats.total_users} accounts verified (${verifiedPercent}%)`}
              >
                {/* SVG Donut Ring */}
                <div
                  className="relative w-32 h-32 sm:w-40 sm:h-40 flex-shrink-0 flex items-center justify-center"
                  style={{ minWidth: '128px', minHeight: '128px' }}
                >
                  <svg
                    width="100%"
                    height="100%"
                    viewBox="0 0 100 100"
                    role="img"
                    aria-label={`${verifiedPercent}% of students verified (${stats.verified_users} of ${stats.total_users})`}
                    className="w-full h-full transform -rotate-90 origin-center"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r={donutRadius}
                      className="text-[#E5E7EB] dark:text-[#3D2E32]"
                      strokeWidth="8"
                      stroke="currentColor"
                      fill="none"
                    />
                    {verifiedPercent > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        className="text-[#059669] dark:text-[#34D399] transition-all duration-700 ease-out"
                        strokeWidth="8"
                        strokeDasharray={donutCircumference}
                        strokeDashoffset={donutOffset}
                        strokeLinecap={verifiedPercent >= 100 ? 'butt' : 'round'}
                        stroke="currentColor"
                        fill="none"
                      />
                    )}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none p-3 sm:p-4">
                    <span className="text-xl sm:text-2xl font-bold font-sans tabular-nums text-[var(--primitive-near-black)] dark:text-white leading-none">
                      {verifiedPercent}%
                    </span>
                    <span className="text-[9px] sm:text-[10px] font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] uppercase tracking-wider mt-1">
                      Verified
                    </span>
                  </div>
                </div>

                {/* Legend & Breakdown */}
                <div className="space-y-3 w-full sm:w-auto">
                  <div className="flex items-center gap-3">
                    <span className="w-3.5 h-3.5 rounded-full bg-[#059669] dark:bg-[#34D399] shadow-xs" />
                    <span className="text-sm text-[var(--primitive-near-black)] dark:text-white">
                      Verified students:{' '}
                      <strong className="font-sans tabular-nums font-semibold">{stats.verified_users}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-3.5 h-3.5 rounded-full bg-gray-300 dark:bg-gray-600 shadow-xs" />
                    <span className="text-sm text-[var(--primitive-near-black)] dark:text-white">
                      Pending verification:{' '}
                      <strong className="font-sans tabular-nums font-semibold">
                        {Math.max(0, stats.total_users - stats.verified_users)}
                      </strong>
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[var(--primitive-border-light)] dark:border-[#4A383C] text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Total registered: <strong className="font-sans tabular-nums font-semibold">{stats.total_users}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Sign-up Momentum Comparison */}
            <div className="p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-sm space-y-5">
              <div className="space-y-0.5">
                <h3 className="text-base font-bold text-[var(--primitive-near-black)] dark:text-white">
                  Registration Momentum
                </h3>
                <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  Velocity of new accounts across day, week, and month
                </p>
              </div>

              <div
                className="space-y-4 pt-1"
                aria-label={`Registration momentum: ${stats.new_today} today, ${stats.new_this_week} this week, ${stats.new_this_month} this month`}
              >
                {/* Bar 1: Today */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[var(--primitive-near-black)] dark:text-[#EADEDE]">
                      Today
                    </span>
                    <span className="font-sans tabular-nums font-semibold text-[var(--primitive-near-black)] dark:text-white">
                      {stats.new_today}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2563EB] dark:bg-[#60A5FA] transition-all duration-500"
                      style={{
                        width: `${maxNew > 0 ? (stats.new_today / maxNew) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Bar 2: This week */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[var(--primitive-near-black)] dark:text-[#EADEDE]">
                      This week
                    </span>
                    <span className="font-sans tabular-nums font-semibold text-[var(--primitive-near-black)] dark:text-white">
                      {stats.new_this_week}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#7C3AED] dark:bg-[#A78BFA] transition-all duration-500"
                      style={{
                        width: `${maxNew > 0 ? (stats.new_this_week / maxNew) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Bar 3: This month */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[var(--primitive-near-black)] dark:text-[#EADEDE]">
                      This month
                    </span>
                    <span className="font-sans tabular-nums font-semibold text-[var(--primitive-near-black)] dark:text-white">
                      {stats.new_this_month}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D97706] dark:bg-[#FBBF24] transition-all duration-500"
                      style={{
                        width: `${maxNew > 0 ? (stats.new_this_month / maxNew) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Action Navigation Cards with Gradient Icon Tiles */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Link
              to="/users"
              className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] hover:border-[#7B3F57]/40 dark:hover:border-[#FFB7C5]/40 shadow-xs hover:shadow-md transition-all duration-200 group flex items-center justify-between"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#7B3F57] to-[#A35C7A] text-white flex items-center justify-center flex-shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                  <Users className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-semibold text-[var(--primitive-near-black)] dark:text-white group-hover:text-[#7B3F57] dark:group-hover:text-[#FFB7C5] transition-colors">
                    Manage Student Accounts
                  </h4>
                  <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Search students, inspect profiles, disable or delete accounts
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--primitive-text-secondary-light)] group-hover:translate-x-1 group-hover:text-[#7B3F57] dark:group-hover:text-[#FFB7C5] transition-all" />
            </Link>

            <Link
              to="/syllabus"
              className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] hover:border-[#0284C7]/40 dark:hover:border-[#38BDF8]/40 shadow-xs hover:shadow-md transition-all duration-200 group flex items-center justify-between"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#0284C7] to-[#0369A1] text-white flex items-center justify-center flex-shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-base font-semibold text-[var(--primitive-near-black)] dark:text-white group-hover:text-[#0284C7] dark:group-hover:text-[#38BDF8] transition-colors">
                      Syllabus Catalog Manager
                    </h4>
                    {typeof toVerifyCount === 'number' && toVerifyCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#92400E] dark:bg-[#78350F] dark:text-[#FCD34D]">
                        {toVerifyCount} to verify
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Review curriculum hierarchy, add nodes, and update official verification
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--primitive-text-secondary-light)] group-hover:translate-x-1 group-hover:text-[#0284C7] dark:group-hover:text-[#38BDF8] transition-all" />
            </Link>
          </div>

          {/* Zero Users Banner (Frame 110:12699) */}
          {isZeroUsers && (
            <div
              id="zero-users-banner"
              className="p-6 rounded-2xl bg-[#FFF8FA] dark:bg-[#3D1E22] border border-[#F2C7C7] dark:border-[#B42318] space-y-2 text-center"
            >
              <h3 className="text-lg font-semibold text-[#B42318] dark:text-[#FFB7C5]">
                Zero users
              </h3>
              <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-md mx-auto">
                No students have registered yet. Once students sign up, their accounts will appear here.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
