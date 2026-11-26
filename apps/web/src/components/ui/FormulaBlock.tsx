import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export interface FormulaBlockProps {
  formula: string;
  name?: string;
  displayMode?: boolean; // true for block math, false for inline
  sourceLine?: number;
  className?: string;
}

export const FormulaBlock: React.FC<FormulaBlockProps> = ({
  formula,
  name,
  displayMode = true,
  sourceLine,
  className = '',
}) => {
  // Render KaTeX with strict untrusted settings for security
  const renderedHtml = useMemo(() => {
    try {
      return katex.renderToString(formula, {
        displayMode,
        throwOnError: false,
        strict: false, // Don't crash on minor warnings
        trust: false, // Security: untrusted mode prevents arbitrary HTML/JS execution
      });
    } catch (err) {
      console.warn('KaTeX render error:', err);
      return `<code class="font-mono text-xs text-[var(--color-error)]">${formula}</code>`;
    }
  }, [formula, displayMode]);

  if (!displayMode) {
    return (
      <span
        className={`inline-math ${className}`}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  }

  return (
    <div className={`p-4 rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] my-3 ${className}`}>
      {(name || sourceLine) && (
        <div className="flex items-center justify-between mb-2 pb-2 border-b border-[var(--color-border)]">
          {name && (
            <span className="text-xs font-semibold text-[var(--color-text-primary)]">
              {name}
            </span>
          )}
          {sourceLine && (
            <span className="text-[10px] font-mono text-[var(--color-text-tertiary)] bg-[var(--color-background-subtle)] px-2 py-0.5 rounded">
              Line {sourceLine}
            </span>
          )}
        </div>
      )}

      <div
        className="overflow-x-auto py-2 text-center text-[var(--color-text-primary)]"
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    </div>
  );
};

export interface ChatFormulaProps {
  formula: string;
  id?: string;
  'data-testid'?: string;
  className?: string;
  scaleDown?: boolean;
}

/**
 * Display-only clean-up before rendering:
 * - A standalone " * " becomes \times (so "F = m * a" shows as F = m × a)
 * - Stray leading or trailing $ is removed
 * - Nothing else is rewritten
 */
export function cleanFormulaForDisplay(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let cleaned = raw.trim();
  // Strip stray leading and trailing dollar signs
  cleaned = cleaned.replace(/^\$+/, '').replace(/\$+$/, '').trim();
  // Standalone " * " becomes \times (matches * flanked by whitespace or string boundaries)
  cleaned = cleaned.replace(/(?<=\s|^)\*(?=\s|$)/g, '\\times');
  return cleaned;
}

/**
 * ChatFormula: Renders formula as typeset math via KaTeX with fallback to plain monospace
 * - Safe settings: throwOnError false, trust false, strict default, maxSize 100, maxExpand 100, display style
 * - If KaTeX fails to parse, shows exact stored text in monospace with NO error colours/text
 * - Zero scrollbars: wrapped at relations, scaled down (to ~70-88%), no horizontal/vertical scrollbars
 * - aria-label with the plain stored text
 * - Theme-aware text colour inheritance
 */
export const ChatFormula: React.FC<ChatFormulaProps> = ({
  formula,
  id,
  'data-testid': testId = 'text-formula-expr',
  className = '',
  scaleDown = true,
}) => {
  const isVeryLong = Boolean(formula && formula.length >= 65);

  const renderedHtml = useMemo(() => {
    if (!formula || typeof formula !== 'string') return null;
    const cleaned = cleanFormulaForDisplay(formula);
    try {
      const html = katex.renderToString(cleaned, {
        displayMode: true,
        throwOnError: false,
        trust: false,
        maxSize: 100,
        maxExpand: 100,
      });
      // If KaTeX could not parse, it outputs a span with class "katex-error"
      if (html.includes('katex-error')) {
        return null;
      }
      return html;
    } catch {
      return null;
    }
  }, [formula]);

  const scaleClass = scaleDown
    ? isVeryLong
      ? 'transform scale-[0.70] origin-center'
      : 'transform scale-[0.85] origin-center'
    : '';

  return (
    <div
      id={id}
      data-testid={testId}
      aria-label={formula}
      className={`overflow-hidden max-w-full py-0.5 text-[#241B1D] dark:text-[#F3EDEE] text-[0.88em] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {renderedHtml ? (
        <div
          className={`katex-rendered leading-normal text-center [&_.katex-display]:my-0 [&_.katex-display]:text-center [&_.katex-display]:overflow-visible [&_.katex]:text-inherit [&_.katex]:whitespace-normal [&_.katex-html]:inline-flex [&_.katex-html]:flex-wrap [&_.katex-html]:justify-center [&_.katex-html]:items-baseline [&_.katex-html]:max-w-full ${scaleClass}`}
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
      ) : (
        <div className="font-mono text-sm sm:text-base font-bold text-[#241B1D] dark:text-[#F3EDEE] break-words whitespace-pre-wrap leading-snug">
          {formula}
        </div>
      )}
    </div>
  );
};

const KNOWN_GREEK_LETTERS = new Set([
  'alpha', 'beta', 'gamma', 'delta', 'Delta', 'epsilon', 'zeta', 'eta',
  'theta', 'Theta', 'iota', 'kappa', 'lambda', 'Lambda', 'mu', 'nu',
  'xi', 'Xi', 'pi', 'Pi', 'rho', 'sigma', 'Sigma', 'tau', 'upsilon',
  'phi', 'Phi', 'chi', 'psi', 'Psi', 'omega', 'Omega'
]);

/**
 * Typesets variable symbols using KaTeX inline.
 * Ensures font clearly distinguishes l, 1, and I, and renders Greek/math symbols.
 * Never prints a bare backslash in visible text.
 */
export const InlineSymbol: React.FC<{ symbol: string; className?: string }> = ({
  symbol,
  className = '',
}) => {
  const rendered = useMemo(() => {
    if (!symbol || typeof symbol !== 'string') return '';
    let tex = symbol.trim();
    if (tex.startsWith('\\')) {
      // Already TeX command
    } else if (KNOWN_GREEK_LETTERS.has(tex)) {
      tex = `\\${tex}`;
    } else if (tex === 'l') {
      tex = '\\ell';
    }
    try {
      return katex.renderToString(tex, {
        displayMode: false,
        throwOnError: false,
        trust: false,
      });
    } catch {
      return null;
    }
  }, [symbol]);

  if (!rendered) {
    return <span className={`font-mono ${className}`}>{symbol.replace(/^\\/, '')}</span>;
  }

  return (
    <span
      className={`inline-symbol [&_.katex]:text-inherit ${className}`}
      aria-label={symbol}
      dangerouslySetInnerHTML={{ __html: rendered }}
    />
  );
};

/**
 * Helper to render arbitrary text strings containing LaTeX commands like \theta or \Omega
 * without displaying bare backslashes.
 */
export function renderTextWithLatex(text: string): React.ReactNode {
  if (!text || typeof text !== 'string') return text;
  // If no backslash, return plain text
  if (!text.includes('\\')) return text;

  // Split tokens like \theta, \Omega, \times, etc.
  const parts = text.split(/(\\[a-zA-Z]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('\\')) {
      const cmd = part.slice(1);
      if (KNOWN_GREEK_LETTERS.has(cmd) || cmd === 'times' || cmd === 'pm' || cmd === 'approx') {
        try {
          const html = katex.renderToString(part, {
            displayMode: false,
            throwOnError: false,
            trust: false,
          });
          return (
            <span
              key={idx}
              className="inline-symbol [&_.katex]:text-inherit"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return <span key={idx}>{cmd}</span>;
        }
      }
      return <span key={idx}>{cmd}</span>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}


