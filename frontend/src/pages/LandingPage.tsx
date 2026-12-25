import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  FileText,
  Filter,
  Layers,
  ShieldCheck,
  Sparkles,
  Target,
  Zap,
  Moon,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TiltCard } from '@/components/ui/TiltCard';
import { CompanyLogo } from '@/components/CompanyLogo';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';

const FAQS = [
  {
    q: 'Does JobPilot AI scrape restricted job portals or bypass CAPTCHAs?',
    a: 'No. JobPilot AI connects exclusively to authorized public job board APIs (Greenhouse, Lever, Ashby, SmartRecruiters) and permitted career feeds. For portals without API access, we provide clean external apply links and a review-first Manifest V3 Chrome Extension.',
  },
  {
    q: 'Will JobPilot AI ever invent skills or fake experience on my resume?',
    a: 'Never. Both resume parsing and application answer generation are grounded strictly in your verified profile facts, and every draft requires your review and approval before use.',
  },
  {
    q: 'How does eligibility gating work for Indian freshers?',
    a: 'Eligibility is evaluated separately from skill relevance. If a job mandates 2+ years experience or restricts graduation batch years (e.g., 2024 only), a high skill overlap score will never override that mandatory failure.',
  },
  {
    q: 'Are third-party job portal passwords ever stored?',
    a: 'Never. JobPilot AI only stores your hashed JobPilot account password and never collects or stores credentials for external job portals.',
  },
];

const CATEGORIES = [
  'Software Engineer / SDE 1',
  'Full Stack Developer',
  'Python & FastAPI Developer',
  'Java & Spring Boot',
  'React / Frontend Developer',
  'Node.js / Backend Developer',
  'Data Analyst',
  'AI / ML Intern',
  'QA / Automation Engineer',
  'DevOps Intern',
  'Technical Support Engineer',
  'Graduate Trainee (GET)',
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="relative min-h-screen overflow-x-clip text-foreground">
      {/* Subtle atmospheric glow accents */}
      <div className="ambient-grid pointer-events-none fixed inset-0 -z-10 opacity-65" />

      {/* Floating Liquid Glass Navbar */}
      <header className="sticky top-3 z-40 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="glass-surface flex h-16 items-center justify-between rounded-full border px-4 sm:px-6">
          <Link to="/" className="flex items-center">
            <Logo size="sm" />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
            <a href="#how-it-works" className="hover:text-foreground transition-colors">
              How it Works
            </a>
            <a href="#features" className="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#matching" className="hover:text-foreground transition-colors">
              AI Matching
            </a>
            <a href="#faq" className="hover:text-foreground transition-colors">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            {user ? (
              <Button asChild size="sm">
                <Link to="/dashboard">Open Dashboard</Link>
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/login">Sign In</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link to="/register">Get Started Free</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section with 3D Glass Showcase */}
      <section className="relative mx-auto max-w-7xl px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          {/* Left column */}
          <div className="text-center lg:col-span-6 lg:text-left">
            <div className="mb-6 flex justify-center lg:justify-start">
              <Badge variant="violet" className="glass-pill px-3.5 py-1.5 text-xs">
                <Sparkles className="h-3.5 w-3.5" /> Built for Indian Freshers · 2026 / 2027 / 2028
              </Badge>
            </div>
            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl">
              Your Next Job Starts{' '}
              <span className="bg-gradient-to-r from-sky-700 via-teal-600 to-emerald-600 dark:from-teal-200 dark:via-cyan-200 dark:to-emerald-300 bg-clip-text text-transparent">
                With AI.
              </span>
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg lg:mx-0">
              Discover fresher opportunities across India, match your verified skills transparently,
              and accelerate every application inside one 3D workspace.
            </p>
            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              Find Jobs • Prepare Smart • Get Hired
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
              <Button size="lg" asChild className="w-full sm:w-auto">
                <Link to={user ? '/dashboard' : '/register'}>
                  Get Started Free <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild className="w-full sm:w-auto">
                <a href="#features">Explore Features</a>
              </Button>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground lg:justify-start">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Official Public Job APIs
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Zero Fabricated Resumes
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Review-First Automation
              </span>
            </div>
          </div>

          {/* Right column: Interactive 3D Glass Hero Stage */}
          <div className="stage-3d relative lg:col-span-6">
            <TiltCard
              maxTilt={7}
              className="glass-panel rounded-[28px] p-6 sm:p-7"
            >
              {/* Brand plate inside the Liquid Glass deck */}
              <div className="flex items-center justify-between border-b border-border/70 pb-4">
                <Logo size="md" />
                <Badge variant="success">Live Engine</Badge>
              </div>

              {/* Layered match preview */}
              <div className="mt-5 grid gap-3 sm:grid-cols-2" style={{ transform: 'translateZ(20px)' }}>
                <div className="glass-pill rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Hybrid Match Engine</span>
                    <TrendingUp className="h-3.5 w-3.5 text-primary" />
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tracking-tight text-foreground">
                    92<span className="text-lg font-semibold text-primary">%</span>
                  </p>
                  <p className="mt-1 text-[11px] text-emerald-500 font-medium">
                    ✓ Eligibility Passed · 2026 Batch
                  </p>
                </div>

                <div className="glass-pill rounded-2xl p-4">
                  <p className="text-xs text-muted-foreground">Verified Pipeline</p>
                  <div className="mt-2.5 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Technical Skills</span>
                      <span className="font-semibold text-foreground">28 / 30</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Education Fit</span>
                      <span className="font-semibold text-foreground">20 / 20</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Batch Eligibility</span>
                      <span className="font-semibold text-emerald-500">20 / 20</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Glass workflow strip */}
              <div className="mt-4 space-y-2.5" style={{ transform: 'translateZ(14px)' }}>
                {[
                  { icon: FileText, title: 'Resume Intelligence', tag: 'PDF / DOCX Parsed' },
                  { icon: Layers, title: 'Multi-Source Connectors', tag: 'Greenhouse · Lever · Ashby' },
                  { icon: ShieldCheck, title: 'Review & Apply Workflow', tag: 'Chrome Ext. Ready' },
                ].map((row) => (
                  <div
                    key={row.title}
                    className="glass-pill flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium text-foreground">
                      <row.icon className="h-4 w-4 text-primary" />
                      {row.title}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{row.tag}</span>
                  </div>
                ))}
              </div>
            </TiltCard>

            {/* Floating Z-depth brand badge */}
            <div className="animate-float-3d glass-pill pointer-events-none absolute -bottom-5 -left-4 hidden items-center gap-2.5 rounded-2xl px-4 py-2.5 sm:flex">
              <Logo variant="mark" size="sm" />
              <div className="text-left">
                <p className="text-xs font-bold text-foreground">Official Workspace</p>
                <p className="text-[10px] text-muted-foreground">AES-256 Encrypted Resumes</p>
              </div>
            </div>

            <div className="animate-float-3d-alt glass-pill pointer-events-none absolute -right-3 -top-4 hidden items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              Zero Portal Passwords Stored
            </div>
          </div>
        </div>

        {/* 5-step Glass Pipeline Strip */}
        <div className="mt-16 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { step: '01', label: 'One Profile', desc: 'Upload resume once' },
            { step: '02', label: 'Job Sources', desc: 'Authorized public APIs' },
            { step: '03', label: 'AI Matching', desc: 'Weighted 30/20/20/15/10/5' },
            { step: '04', label: 'Assist Apply', desc: 'Review & Chrome Ext.' },
            { step: '05', label: 'Track Progress', desc: 'Alerts & Interviews' },
          ].map((item) => (
            <div key={item.step} className="glass-card-3d rounded-2xl p-4">
              <span className="text-xs font-bold text-primary">{item.step}</span>
              <h3 className="mt-1 text-sm font-semibold text-foreground">{item.label}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Verified India Employers Real Logo Strip */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="glass-panel rounded-3xl px-6 py-7">
          <p className="text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
            Verified Live India Career Boards Connected Directly
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-4 sm:gap-5">
            {[
              { name: 'Razorpay', domain: 'razorpay.com' },
              { name: 'Meesho', domain: 'meesho.com' },
              { name: 'CRED', domain: 'cred.club' },
              { name: 'Zeta', domain: 'zeta.tech' },
              { name: 'Hevo Data', domain: 'hevodata.com' },
              { name: 'MongoDB', domain: 'mongodb.com' },
              { name: 'Stripe', domain: 'stripe.com' },
              { name: 'Okta', domain: 'okta.com' },
              { name: 'Databricks', domain: 'databricks.com' },
              { name: 'GitLab', domain: 'gitlab.com' },
              { name: 'Twilio', domain: 'twilio.com' },
              { name: 'Zscaler', domain: 'zscaler.com' },
              { name: 'Greenhouse', domain: 'greenhouse.io' },
              { name: 'Lever', domain: 'lever.co' },
              { name: 'Ashby', domain: 'ashbyhq.com' },
            ].map((co) => (
              <div
                key={co.name}
                className="glass-pill flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-foreground"
              >
                <CompanyLogo company={co.name} companyDomain={co.domain} size="sm" />
                <span>{co.name}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight">How JobPilot AI Works</h2>
          <p className="mt-3 text-muted-foreground">
            Create your profile once and turn fragmented job hunting into a calm, transparent pipeline.
          </p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            {
              icon: FileText,
              title: '1. Upload & Verify Resume',
              desc: 'Upload your PDF or DOCX resume. JobPilot parses skills, education, projects, and graduation batch into editable JSON you explicitly approve.',
            },
            {
              icon: Filter,
              title: '2. Discover Eligible Fresher Roles',
              desc: 'Authorized API connectors normalize listings across Chennai, Bangalore, Hyderabad, Pune, Mumbai, Delhi NCR, Kochi, Coimbatore, and Remote India.',
            },
            {
              icon: Zap,
              title: '3. Apply Smarter & Track Everything',
              desc: 'Generate truthful cover letters and answers, autofill permitted forms with our Manifest V3 extension, confirm submissions, and prep for interviews.',
            },
          ].map((c) => (
            <TiltCard key={c.title} maxTilt={5} className="glass-card-3d rounded-2xl p-6">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/15 text-primary">
                <c.icon className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-semibold">{c.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.desc}</p>
            </TiltCard>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight">Everything Freshers Need in One SaaS</h2>
          <p className="mt-3 text-muted-foreground">
            Purpose-built workflows without spam, scraping risks, or fake "1-click" claims.
          </p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Target, title: 'Strict Eligibility Gating', desc: 'Checks graduation batch, degree family, and minimum experience separately from skill score.' },
            { icon: Layers, title: 'Unified Multi-Source Connectors', desc: 'Modular integrations for Greenhouse, Lever, Ashby, SmartRecruiters, and custom JSON feeds.' },
            { icon: Bot, title: 'Truthful AI Application Assistant', desc: 'Drafts cover letters, "Why hire you?", and self-introductions solely from verified profile facts.' },
            { icon: Briefcase, title: 'Full Application Tracker', desc: 'Saved, Ready to Apply, Pending Review, Applied, Assessment, Interview, Selected, and Rejected.' },
            { icon: Sparkles, title: 'Interview Prep Kits', desc: 'Role-specific technical questions, HR answers, DSA suggestions, and interactive checklists.' },
            { icon: ShieldCheck, title: 'Privacy & Consent First', desc: 'AES-256 encrypted resume storage, role-based access, audit logs, and full account deletion.' },
          ].map((f) => (
            <div key={f.title} className="glass-card-3d rounded-[24px] p-6">
              <div className="glass-pill flex h-10 w-10 items-center justify-center rounded-2xl text-primary">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* AI Matching Weights */}
      <section id="matching" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <Badge variant="violet" className="mb-3">Explainable Hybrid Matching</Badge>
            <h2 className="text-3xl font-bold tracking-tight">
              Understand Exactly Why a Job Matches You
            </h2>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              Unlike black-box scores, JobPilot AI breaks down every recommendation across six
              transparent weights—and never hides a batch or experience mismatch behind a high skill
              overlap percentage.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Highlights matching vs. missing required skills
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Explains eligibility pass/fail rules plainly
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Suggests concrete improvements for your resume
              </li>
            </ul>
          </div>
          <TiltCard maxTilt={6} className="glass-panel rounded-3xl p-7">
            <h3 className="mb-5 text-sm font-semibold text-foreground">Scoring Weight Breakdown (100%)</h3>
            <div className="space-y-4">
              {[
                { label: 'Technical Skills', pct: 30, color: 'from-sky-500 to-blue-600' },
                { label: 'Education & Degree Fit', pct: 20, color: 'from-teal-500 to-sky-600' },
                { label: 'Fresher & Batch Eligibility', pct: 20, color: 'from-emerald-500 to-teal-600' },
                { label: 'Target Role Relevance', pct: 15, color: 'from-indigo-400 to-blue-600' },
                { label: 'City & Work Mode', pct: 10, color: 'from-amber-400 to-orange-500' },
                { label: 'Other Preferences & Salary', pct: 5, color: 'from-slate-400 to-slate-600' },
              ].map((w) => (
                <div key={w.label}>
                  <div className="mb-1.5 flex justify-between text-xs font-medium">
                    <span>{w.label}</span>
                    <span className="text-muted-foreground">{w.pct}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary/80 shadow-inner">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${w.color}`}
                      style={{ width: `${Math.min(100, w.pct * 3.1)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </TiltCard>
        </div>
      </section>

      {/* Supported Categories */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <h2 className="text-center text-2xl font-bold tracking-tight">Supported Fresher & Internship Roles</h2>
        <div className="mt-8 flex flex-wrap justify-center gap-2.5">
          {CATEGORIES.map((cat) => (
            <span
              key={cat}
              className="glass-pill rounded-full px-4 py-2 text-xs font-medium text-foreground sm:text-sm"
            >
              {cat}
            </span>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
        <h2 className="text-center text-3xl font-bold tracking-tight">Frequently Asked Questions</h2>
        <div className="glass-panel mt-10 divide-y divide-border/70 overflow-hidden rounded-2xl">
          {FAQS.map((item, idx) => (
            <div key={item.q} className="p-5">
              <button
                type="button"
                className="flex w-full items-center justify-between text-left text-sm font-semibold text-foreground"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                    openFaq === idx ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openFaq === idx && (
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 lg:px-8">
        <div className="glass-panel flex flex-col items-center justify-between gap-5 rounded-2xl px-6 py-8 sm:flex-row">
          <div>
            <Logo size="md" />
          </div>
          <div className="flex gap-6 text-xs text-muted-foreground">
            <Link to="/login" className="hover:text-foreground">Sign In</Link>
            <Link to="/register" className="hover:text-foreground">Register</Link>
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#faq" className="hover:text-foreground">FAQ</a>
          </div>
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} JobPilot AI. Built with privacy-first standards.
          </p>
        </div>
      </footer>
    </div>
  );
}
