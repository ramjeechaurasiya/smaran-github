import React, { useState } from 'react';
import {
  Button,
  Input,
  PasswordInput,
  OTPInput,
  Select,
  Checkbox,
  Toggle,
  Chip,
  Badge,
  HeatmapCell,
  SessionCard,
  SecurityEventRow,
  Flashcard,
  FormulaBlock,
  Modal,
  Tabs,
  Toast,
  LeftMenuItem,
  TopBar,
  NavItemKey,
} from './ui';

export const ComponentShowcase: React.FC = () => {
  // Theme state
  const [isDark, setIsDark] = useState(false);

  // Form states
  const [inputValue, setInputValue] = useState('');
  const [passwordValue, setPasswordValue] = useState('SecretP@ss123');
  const [otpValue, setOtpValue] = useState('123456');
  const [selectValue, setSelectValue] = useState('jee');
  const [checkboxChecked, setCheckboxChecked] = useState(true);
  const [toggleChecked, setToggleChecked] = useState(true);
  const [selectedChips, setSelectedChips] = useState<string[]>(['Physics', 'Calculus']);
  const [activeTab, setActiveTab] = useState('flashcards');
  const [activeNav, setActiveNav] = useState<NavItemKey>('study');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showToast, setShowToast] = useState(true);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      return next;
    });
  };

  const handleChipClick = (label: string) => {
    setSelectedChips((prev) =>
      prev.includes(label) ? prev.filter((c) => c !== label) : [...prev, label]
    );
  };

  return (
    <div className={`min-h-screen bg-[var(--color-background)] text-[var(--color-text-primary)] transition-colors duration-200`}>
      {/* Top Bar Component */}
      <TopBar
        streakDays={7}
        xp={1450}
        todayPlanProgress={{ completed: 3, total: 5 }}
        focusTimerSeconds={1425}
        isTimerRunning={true}
        isDarkMode={isDark}
        onToggleTheme={toggleTheme}
      />

      <div className="max-w-6xl mx-auto px-4 py-8 space-y-12">
        {/* Header & Mode Switcher */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-6 border-b border-[var(--color-border)] gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight">Smaran Design System & Primitives</h1>
              <Badge variant="verified">Phase 0 Ready</Badge>
            </div>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Figma tokens, semantic colors, accessible primitives, and all component variants.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={toggleTheme}
              leftIcon={
                isDark ? (
                  <svg className="w-4 h-4 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4 text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                  </svg>
                )
              }
            >
              {isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            </Button>
          </div>
        </div>

        {/* 1. Buttons */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">1. Buttons & Action Variants</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary">Primary Action</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="primary" isLoading>Loading State</Button>
              <Button variant="primary" disabled>Disabled</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-[var(--color-border)]">
              <Button variant="primary" size="sm">Small</Button>
              <Button variant="primary" size="md">Medium (Default)</Button>
              <Button variant="primary" size="lg">Large CTA</Button>
            </div>
          </div>
        </section>

        {/* 2. Inputs & Forms */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">2. Inputs & Form Fields</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] grid grid-cols-1 md:grid-cols-2 gap-6">
            <Input
              label="Student Name"
              placeholder="e.g. Aarav Sharma"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              helperText="As it appears on your admit card"
            />
            <Input
              label="Email Address (with error state)"
              placeholder="student@example.com"
              defaultValue="invalid-email@"
              error="Please enter a valid email address"
            />
            <PasswordInput
              label="Password (with OWASP Strength Meter)"
              value={passwordValue}
              onChange={(e) => setPasswordValue(e.target.value)}
              showStrengthMeter
            />
            <Select
              label="Target Exam"
              value={selectValue}
              onChange={(e) => setSelectValue(e.target.value)}
              options={[
                { value: 'jee', label: 'JEE (Main & Advanced)' },
                { value: 'neet', label: 'NEET UG' },
                { value: 'cbse12', label: 'CBSE Class 12 Boards' },
                { value: 'ssc', label: 'SSC CGL' },
                { value: 'banking', label: 'Banking / IBPS PO' },
              ]}
              helperText="Determines your personalized syllabus tree"
            />
          </div>
        </section>

        {/* 3. OTP & Two-Factor Verification */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">3. 6-Digit Email OTP & Verification</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] flex flex-col items-center">
            <OTPInput
              value={otpValue}
              onChange={setOtpValue}
              resendCooldown={45}
              onResend={() => alert('New OTP code sent to your email!')}
            />
          </div>
        </section>

        {/* 4. Controls: Checkbox, Toggle, Chips */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">4. Checkboxes, Toggles & Chips</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <Checkbox
                label="Remember this device"
                description="Keep session active for 30 days"
                checked={checkboxChecked}
                onChange={(e) => setCheckboxChecked(e.target.checked)}
              />
              <Checkbox
                label="Disabled option"
                description="Cannot be checked"
                disabled
              />
              <Toggle
                label="Two-Factor Authentication (TOTP)"
                description="Require 6-digit code on login"
                checked={toggleChecked}
                onChange={setToggleChecked}
              />
            </div>

            <div className="space-y-3">
              <label className="text-sm font-medium text-[var(--color-text-primary)]">
                Filter Topics by Subject (Selectable Chips)
              </label>
              <div className="flex flex-wrap gap-2">
                {['Physics', 'Chemistry', 'Mathematics', 'Calculus', 'Organic Chem', 'Mechanics'].map((chip) => (
                  <Chip
                    key={chip}
                    label={chip}
                    selected={selectedChips.includes(chip)}
                    onClick={() => handleChipClick(chip)}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 5. Trust Badges & Attributions */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">5. Trust, Attribution & Status Badges</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] flex flex-wrap items-center gap-3">
            <Badge variant="from-notes">From your notes (Line 14)</Badge>
            <Badge variant="verified">Verified Official Syllabus</Badge>
            <Badge variant="unverified">Unverified [Check Official]</Badge>
            <Badge variant="explain">Explain Mode (External Facts)</Badge>
            <Badge variant="success">Mastered</Badge>
            <Badge variant="warning">Daily AI Quota 80%</Badge>
            <Badge variant="error">Limit Reached</Badge>
            <Badge variant="info">Revision Due</Badge>
            <Badge variant="neutral">Draft Pack</Badge>
          </div>
        </section>

        {/* 6. Mastery Heatmap Cells */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">6. Weak-Topic Mastery Heatmap (4 Levels)</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <HeatmapCell topicName="Rotational Dynamics" level={0} />
                <span className="text-xs text-[var(--color-text-secondary)]">Level 0: Untouched</span>
              </div>
              <div className="flex items-center gap-2">
                <HeatmapCell topicName="Thermodynamics" level={1} accuracy={38} reviewsCount={2} lastRevised="Yesterday" />
                <span className="text-xs text-[var(--color-text-secondary)]">Level 1: Weak</span>
              </div>
              <div className="flex items-center gap-2">
                <HeatmapCell topicName="Definite Integration" level={2} accuracy={65} reviewsCount={4} lastRevised="3 days ago" />
                <span className="text-xs text-[var(--color-text-secondary)]">Level 2: Medium</span>
              </div>
              <div className="flex items-center gap-2">
                <HeatmapCell topicName="Electrostatics" level={3} accuracy={92} reviewsCount={8} lastRevised="Today" />
                <span className="text-xs text-[var(--color-text-secondary)]">Level 3: Strong</span>
              </div>
            </div>
            <p className="text-xs text-[var(--color-text-tertiary)]">
              Hover over any cell to see topic name, accuracy %, revision count, and last revised timestamp.
            </p>
          </div>
        </section>

        {/* 7. 3D Flashcard & KaTeX Formula Block */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">7. Flashcard (3D Flip) & KaTeX Formula Block</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] flex flex-col items-center">
              <h3 className="text-sm font-semibold mb-4 text-[var(--color-text-secondary)]">Interactive 3D Flip Card</h3>
              <Flashcard
                card={{
                  id: 'card-1',
                  topic: 'Physics • Mechanics',
                  front: 'State Newton’s Second Law in momentum form and write its vector equation.',
                  back: 'The rate of change of momentum is directly proportional to the applied force: \\vec{F} = \\frac{d\\vec{p}}{dt} = m\\vec{a}',
                  sourceLine: 8,
                }}
                onRate={(r) => alert(`Marked as ${r}`)}
              />
            </div>

            <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] space-y-4">
              <h3 className="text-sm font-semibold text-[var(--color-text-secondary)]">KaTeX Math Rendering (Untrusted Mode)</h3>
              <FormulaBlock
                name="Schrödinger Wave Equation (1D)"
                formula="i\hbar \frac{\partial}{\partial t}\Psi(x,t) = \left( -\frac{\hbar^2}{2m}\frac{\partial^2}{\partial x^2} + V(x,t) \right) \Psi(x,t)"
                sourceLine={12}
              />
              <FormulaBlock
                name="Definite Integral & Area"
                formula="\int_{a}^{b} f(x)\,dx = F(b) - F(a)"
                sourceLine={19}
              />
            </div>
          </div>
        </section>

        {/* 8. Tabs & Navigation Components */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">8. Tabs & Study Pack 6-Mode Switcher</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] space-y-6">
            <Tabs
              activeTab={activeTab}
              onChange={setActiveTab}
              tabs={[
                { id: 'mindmap', label: 'Mind Map', badge: 1 },
                { id: 'flowchart', label: 'Flowchart' },
                { id: 'formula', label: 'Formula Sheet', badge: 8 },
                { id: 'cheatsheet', label: 'Cheat Sheet' },
                { id: 'flashcards', label: 'Flashcards', badge: 12 },
                { id: 'quiz', label: 'Daily Quiz', badge: 5 },
              ]}
            />
            <p className="text-sm text-[var(--color-text-secondary)]">
              Active Study Pack Tab: <span className="font-semibold text-[var(--color-primary-base)]">{activeTab}</span>
            </p>
          </div>
        </section>

        {/* 9. Security & Account Trust (19a & 19b) */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">9. Student Trust & Safety: Login Activity & Security Events</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Session Card (19a) */}
            <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] space-y-3">
              <h3 className="text-sm font-semibold text-[var(--color-text-secondary)]">Login Activity (19a)</h3>
              <SessionCard
                session={{
                  id: 'sess-1',
                  isCurrent: true,
                  deviceType: 'desktop',
                  browser: 'Chrome 124',
                  os: 'Windows 11',
                  locationCity: 'Bengaluru',
                  locationCountry: 'India',
                  ipMasked: '103.21.***.***',
                  createdAt: 'Oct 04, 2026',
                  lastActive: 'Just now',
                }}
              />
              <SessionCard
                session={{
                  id: 'sess-2',
                  isCurrent: false,
                  deviceType: 'mobile',
                  browser: 'Mobile Safari',
                  os: 'iOS 18',
                  locationCity: 'Mumbai',
                  locationCountry: 'India',
                  ipMasked: '49.36.***.***',
                  createdAt: 'Sep 29, 2026',
                  lastActive: '5 days ago',
                }}
                onRevoke={(id) => alert(`Revoked session: ${id}`)}
              />
            </div>

            {/* Security Event Rows (19b) */}
            <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] space-y-2">
              <h3 className="text-sm font-semibold text-[var(--color-text-secondary)]">Account Security Events (19b)</h3>
              <div className="rounded-xl border border-[var(--color-border)] overflow-hidden">
                <SecurityEventRow
                  event={{
                    id: 'ev-1',
                    type: 'two_factor_enabled',
                    title: 'Two-Factor Authentication Enabled',
                    description: 'Authenticator app (TOTP) successfully configured',
                    timestamp: 'Oct 04, 2026, 14:20 IST',
                  }}
                />
                <SecurityEventRow
                  event={{
                    id: 'ev-2',
                    type: 'new_device_login',
                    title: 'New device login',
                    description: 'Chrome on Windows 11',
                    location: 'Bengaluru, India',
                    timestamp: 'Oct 04, 2026, 09:15 IST',
                  }}
                />
                <SecurityEventRow
                  event={{
                    id: 'ev-3',
                    type: 'password_changed',
                    title: 'Password changed successfully',
                    description: 'All other active sessions revoked',
                    timestamp: 'Sep 28, 2026, 19:40 IST',
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* 10. Left Menu Shell Items */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">10. 5-Item Navigation Shell (Figma Exact)</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="max-w-xs space-y-1">
              <p className="text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider mb-2">Desktop Sidebar</p>
              {(['home', 'study', 'revise', 'progress', 'profile'] as NavItemKey[]).map((key) => (
                <LeftMenuItem
                  key={key}
                  itemKey={key}
                  label={key.charAt(0).toUpperCase() + key.slice(1)}
                  isActive={activeNav === key}
                  onClick={() => setActiveNav(key)}
                  badge={key === 'revise' ? 3 : undefined}
                />
              ))}
            </div>

            <div>
              <p className="text-xs font-semibold text-[var(--color-text-tertiary)] uppercase tracking-wider mb-2">Mobile / Tablet Bottom Bar</p>
              <div className="flex items-center justify-around bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl p-1 max-w-sm">
                {(['home', 'study', 'revise', 'progress', 'profile'] as NavItemKey[]).map((key) => (
                  <LeftMenuItem
                    key={key}
                    itemKey={key}
                    label={key.charAt(0).toUpperCase() + key.slice(1)}
                    isActive={activeNav === key}
                    onClick={() => setActiveNav(key)}
                    isMobile
                    badge={key === 'revise' ? 3 : undefined}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 11. Modal Dialog & Toasts */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">11. Modal Dialogs & Toast Notifications</h2>
          <div className="p-6 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] flex flex-wrap items-center gap-4">
            <Button variant="primary" onClick={() => setIsModalOpen(true)}>
              Open Demo Modal Dialog
            </Button>

            {showToast && (
              <Toast
                id="demo-toast"
                type="success"
                title="Study Pack Approved"
                message="Your Physics notes have been organized into 6 study tabs."
                onClose={() => setShowToast(false)}
              />
            )}
          </div>
        </section>

        {/* Modal Instance */}
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="Confirm Syllabus Re-sync"
          description="Syncing updates the official syllabus without overwriting your custom notes."
          footer={
            <>
              <Button variant="ghost" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => setIsModalOpen(false)}>
                Confirm Sync
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-[var(--color-text-secondary)]">
            <p>
              We detected 2 updated subtopics in your <strong>JEE Main 2026</strong> Physics syllabus:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[var(--color-text-primary)]">
              <li>Rotational Dynamics: Added subtopic "Moment of Inertia of Composite Discs"</li>
              <li>Thermodynamics: Updated marking scheme according to NTA bulletin</li>
            </ul>
            <p className="text-xs text-[var(--color-text-tertiary)] pt-2">
              Your existing notes, flashcards, and revision logs will remain linked and completely untouched.
            </p>
          </div>
        </Modal>
      </div>
    </div>
  );
};
