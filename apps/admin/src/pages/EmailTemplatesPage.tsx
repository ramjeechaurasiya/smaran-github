import React, { useState, useEffect } from 'react';
import {
  Mail,
  AlertCircle,
  RefreshCw,
  KeyRound,
  ShieldAlert,
  Eye,
  FileCode,
} from 'lucide-react';
import { adminFetch } from '../lib/api';

export interface EmailTemplate {
  id: string;
  name: string;
  when_sent: string;
  subject: string;
  from: string;
  preview_values: Record<string, string>;
  html: string;
  text: string;
}

export interface EmailTemplatesResponse {
  templates: EmailTemplate[];
}

const TEMPLATE_ICONS: Record<string, React.ElementType> = {
  otp_verification: KeyRound,
  password_reset: ShieldAlert,
  new_login_alert: AlertCircle,
};

export const EmailTemplatesPage: React.FC = () => {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('otp_verification');
  const [viewMode, setViewMode] = useState<'visual' | 'text'>('visual');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTemplates = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminFetch<EmailTemplatesResponse>('/email-templates');
      setTemplates(res.templates || []);
      if (res.templates && res.templates.length > 0) {
        setSelectedTemplateId((prev) =>
          res.templates.some((t) => t.id === prev) ? prev : res.templates[0].id
        );
      }
    } catch (err: any) {
      setError(err.message || 'Couldn’t load email templates');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) || templates[0];

  return (
    <div className="space-y-6 sm:space-y-8 min-w-0" id="email-templates-page">
      {/* Breadcrumbs */}
      <nav
        aria-label="Breadcrumb"
        className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5"
      >
        <span>Admin</span>
        <span aria-hidden="true" className="opacity-50">/</span>
        <span>System</span>
        <span aria-hidden="true" className="opacity-50">/</span>
        <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white" aria-current="page">
          Email templates
        </span>
      </nav>

      {/* Top Banner */}
      <div className="relative overflow-hidden p-6 sm:p-7 rounded-2xl bg-gradient-to-r from-[#FFF0F4] via-white to-[#FBF8FA] dark:from-[#2E1A22] dark:via-[#241B1D] dark:to-[#1C1517] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-sm">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/15 text-[#7B3F57] dark:text-[#FFB7C5]">
              <Mail className="w-3.5 h-3.5" />
              Transactional Mail System
            </div>
            <h2 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
              System email templates
            </h2>
            <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              Read-only inspection of transactional email layouts rendered in secure sandboxed isolation.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FEF3C7] dark:bg-[#78350F]/50 border border-[#FDE68A] dark:border-[#92400E] text-[#92400E] dark:text-[#FDE68A] shadow-xs">
              Preview with placeholder values, no email is sent
            </span>
          </div>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div id="email-templates-loading-state" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-24 p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] animate-pulse"
              />
            ))}
          </div>
          <div className="h-96 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] animate-pulse" />
        </div>
      )}

      {/* Error State with Retry */}
      {!isLoading && error && (
        <div
          id="email-templates-error-state"
          className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 shadow-sm"
        >
          <div className="flex items-center gap-3 text-[#B42318] dark:text-[#FFB7C5]">
            <AlertCircle className="w-6 h-6 flex-shrink-0" />
            <h3 className="text-xl font-medium tracking-tight">Couldn’t load email templates</h3>
          </div>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            {error}. Try again when you’re ready.
          </p>
          <div>
            <button
              id="btn-email-templates-retry"
              type="button"
              onClick={fetchTemplates}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#7B3F57] hover:bg-[#683348] text-white text-sm font-medium transition-colors inline-flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shadow-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try again</span>
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && templates.length === 0 && (
        <div
          id="email-templates-empty-state"
          className="p-10 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-center space-y-3 shadow-xs"
        >
          <div className="w-12 h-12 mx-auto rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-400">
            <Mail className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[var(--primitive-near-black)] dark:text-white">
            No email templates found.
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-md mx-auto">
            Transactional templates defined in apps/api/src/services/email.service.ts will be listed here.
          </p>
        </div>
      )}

      {/* Loaded State */}
      {!isLoading && !error && selectedTemplate && (
        <div id="email-templates-content" className="space-y-6">
          {/* Template Selection Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {templates.map((tpl) => {
              const Icon = TEMPLATE_ICONS[tpl.id] || Mail;
              const isSelected = tpl.id === selectedTemplateId;
              return (
                <button
                  key={tpl.id}
                  id={`btn-template-select-${tpl.id}`}
                  type="button"
                  onClick={() => setSelectedTemplateId(tpl.id)}
                  className={`min-h-[44px] p-4 rounded-2xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-white dark:bg-[#241B1D] border-[#7B3F57] dark:border-[#FFB7C5] ring-2 ring-[#7B3F57]/30 dark:ring-[#FFB7C5]/30 shadow-sm'
                      : 'bg-white/60 dark:bg-[#241B1D]/60 border-[var(--primitive-border-light)] dark:border-[#4A383C] hover:bg-white dark:hover:bg-[#241B1D]'
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-[#7B3F57] text-white dark:bg-[#FFB7C5] dark:text-[#241B1D]'
                        : 'bg-black/5 dark:bg-white/5 text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-[var(--primitive-near-black)] dark:text-white truncate">
                      {tpl.name}
                    </div>
                    <div className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] line-clamp-2 mt-0.5">
                      {tpl.when_sent}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Template Details & Preview Panel */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-xs space-y-6">
            {/* Header info */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--primitive-border-light)] dark:border-[#4A383C]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white">
                    {selectedTemplate.name}
                  </h3>
                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    Read-Only
                  </span>
                </div>
                <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  Trigger: {selectedTemplate.when_sent}
                </p>
              </div>

              {/* View Mode Toggle */}
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/5 dark:bg-white/5 self-start sm:self-center">
                <button
                  type="button"
                  id="btn-view-visual"
                  onClick={() => setViewMode('visual')}
                  className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                    viewMode === 'visual'
                      ? 'bg-white dark:bg-[#2E2325] text-[#7B3F57] dark:text-[#FFB7C5] shadow-xs'
                      : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Visual</span>
                </button>
                <button
                  type="button"
                  id="btn-view-text"
                  onClick={() => setViewMode('text')}
                  className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                    viewMode === 'text'
                      ? 'bg-white dark:bg-[#2E2325] text-[#7B3F57] dark:text-[#FFB7C5] shadow-xs'
                      : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]'
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5" />
                  <span>Plain text</span>
                </button>
              </div>
            </div>

            {/* Envelope Metadata Card */}
            <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#1E1719] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="w-16 font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  From:
                </span>
                <span className="font-mono text-[var(--primitive-near-black)] dark:text-white">
                  {selectedTemplate.from}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-16 font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  Subject:
                </span>
                <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                  {selectedTemplate.subject}
                </span>
              </div>
            </div>

            {/* Sandboxed Safe Preview Area */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                <span className="font-semibold">Sandboxed Preview (Scripts Disabled):</span>
                <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                  Preview with placeholder values, no email is sent
                </span>
              </div>

              {viewMode === 'visual' ? (
                <div className="w-full rounded-xl overflow-hidden border border-[var(--primitive-border-light)] dark:border-[#4A383C] bg-white shadow-inner">
                  <iframe
                    id="email-template-preview-frame"
                    title={`Preview of ${selectedTemplate.name}`}
                    srcDoc={selectedTemplate.html}
                    sandbox=""
                    className="w-full h-[520px] border-0"
                  />
                </div>
              ) : (
                <div className="w-full p-4 rounded-xl bg-gray-900 text-gray-100 font-mono text-xs overflow-x-auto h-[380px] border border-gray-800">
                  <pre className="whitespace-pre-wrap">{selectedTemplate.text}</pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
