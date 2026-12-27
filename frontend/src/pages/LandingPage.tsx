import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Briefcase, CalendarDays, Check, ChevronDown, FileText, MapPin, Moon, Search, Sparkles, Sun, TrendingUp } from 'lucide-react';
import { Logo } from '@/components/Logo';
<<<<<<< Updated upstream
=======
import { SapphireIconOrb } from '@/components/NavIcons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
>>>>>>> Stashed changes
import { TiltCard } from '@/components/ui/TiltCard';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';

const features = [
  { icon: Search, title: 'Find relevant roles', description: 'Explore graduate jobs and internships by skill, location and work preference.' },
  { icon: FileText, title: 'Prepare your application', description: 'Upload your resume, review your profile and draft a cover letter for each role.' },
  { icon: Briefcase, title: 'Track your progress', description: 'Keep applications, interview stages and follow-ups together in one workspace.' },
];

const questions = [
  { question: 'Who is JobPilot for?', answer: 'JobPilot is designed for students, recent graduates and early-career candidates looking for opportunities in India.' },
  { question: 'How are jobs matched to my profile?', answer: 'Matches consider your skills, education, experience and preferences. You can see the breakdown and any eligibility requirements on each job page.' },
  { question: 'Can I review my application before applying?', answer: 'Yes. You can review your profile details and edit your cover letter before continuing to the employer’s application process.' },
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);
  const searchJobs = (event: React.FormEvent) => {
    event.preventDefault();
    navigate('/jobs' + (query.trim() ? '?q=' + encodeURIComponent(query.trim()) : ''));
  };

  return (
<<<<<<< Updated upstream
    <div className="career-site min-h-screen">
      <div className="ambient-grid pointer-events-none fixed inset-0 -z-10 opacity-65" aria-hidden="true" />
      <header className="career-header">
        <div className="career-container flex min-h-[76px] items-center justify-between gap-4">
          <Link to="/" aria-label="JobPilot home"><Logo size="md" /></Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-7 md:flex">
            <Link to="/jobs">Explore jobs</Link>
            <a href="#how-it-works">How it works</a>
            <a href="#faq">FAQs</a>
=======
    <div className="relative min-h-screen overflow-x-clip text-foreground">
      {/* Lightweight architectural grid */}
      <div className="ambient-grid pointer-events-none absolute inset-0 -z-10 opacity-60" />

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
>>>>>>> Stashed changes
          </nav>
          <div className="flex items-center gap-2 sm:gap-4">
            <button className="career-theme" onClick={toggleTheme} aria-label="Toggle color theme">
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {user ? <Link className="career-primary" to="/dashboard">Dashboard</Link> : <>
              <Link className="hidden text-sm font-semibold sm:inline" to="/login">Sign in</Link>
              <Link className="career-primary" to="/register">Create account</Link>
            </>}
          </div>
        </div>
      </header>

<<<<<<< Updated upstream
      <main>
        <section className="career-hero">
          <div className="career-aurora" aria-hidden="true" />
          <div className="career-container grid items-center gap-12 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:py-24">
            <div>
              <p className="career-eyebrow">Early careers · India</p>
              <h1>Find work that fits your <span className="career-headline-accent">skills and ambitions.</span></h1>
              <p className="career-intro">Explore graduate roles and internships, understand where you stand, and manage your applications in one place.</p>
              <form className="career-search" onSubmit={searchJobs}>
                <Search size={20} aria-hidden="true" />
                <input aria-label="Job title or skill" placeholder="Job title or skill, e.g. Python" value={query} onChange={(e) => setQuery(e.target.value)} />
                <button className="career-primary" type="submit">Search jobs <ArrowRight size={16} /></button>
              </form>
              <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
                <span className="career-muted mr-1">Popular searches</span>
                {['Software Engineer', 'Data Analyst', 'Intern'].map((role) => (
                  <Link key={role} className="career-chip" to={'/jobs?q=' + encodeURIComponent(role)}>{role}</Link>
                ))}
              </div>
            </div>
            <div className="career-preview-stage">
              <div className="career-orbit" aria-hidden="true" />
              <TiltCard maxTilt={7} className="career-preview" aria-label="Example job match preview">
              <div className="flex items-center justify-between gap-3 border-b border-current/10 pb-4">
                <span className="text-sm font-semibold">Your job workspace</span>
                <span className="career-preview-tag">Example</span>
              </div>
              <div className="mt-5 flex items-start gap-3">
                <div className="career-icon"><Briefcase size={22} /></div>
                <div><p className="text-lg font-bold">Graduate Software Engineer</p><p className="career-muted mt-1 flex items-center gap-1.5 text-sm"><MapPin size={15} /> Bengaluru · Hybrid</p></div>
              </div>
              <div className="career-match mt-6">
                <div className="flex items-center justify-between gap-2 text-sm font-semibold"><span className="flex items-center gap-2"><TrendingUp size={17} /> Profile match</span><span>84%</span></div>
                <div className="career-meter"><span /></div>
                <p className="career-muted mt-3 flex items-center gap-2 text-xs"><Check size={15} /> Example eligibility requirements met</p>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                {['Python', 'SQL', 'Git'].map((skill) => <span className="career-chip" key={skill}>{skill}</span>)}
              </div>
              <div className="career-muted mt-5 flex items-center gap-2 border-t border-current/10 pt-4 text-sm"><CalendarDays size={16} /> Track each application stage</div>
              </TiltCard>
              <div className="career-float-note" aria-hidden="true"><Sparkles size={16} /> Personalized matches</div>
            </div>
=======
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
              <span className="bg-gradient-to-r from-[#2551C2] via-[#4B82FF] to-[#536684] dark:from-[#DCE3EF] dark:via-[#80AAFF] dark:to-[#4B82FF] bg-clip-text text-transparent">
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
                <CheckCircle2 className="h-4 w-4 text-[#303D59] dark:text-[#98A9C4]" /> Official Public Job APIs
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#303D59] dark:text-[#98A9C4]" /> Zero Fabricated Resumes
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#303D59] dark:text-[#98A9C4]" /> Review-First Automation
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
                <Badge variant="default" className="gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#303D59] dark:bg-[#DCE3EF] animate-pulse" />
                  Live Engine
                </Badge>
              </div>

              {/* Layered match preview */}
              <div className="mt-5 grid gap-3 sm:grid-cols-2" style={{ transform: 'translateZ(20px)' }}>
                <div className="glass-pill rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Hybrid Match Engine</span>
                    <TrendingUp className="h-3.5 w-3.5 text-primary" />
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tracking-tight text-foreground tabular-nums">
                    92<span className="text-lg font-semibold text-primary">%</span>
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#303D59] dark:text-[#98A9C4]">
                    ✓ Eligibility Passed · 2026 Batch
                  </p>
                </div>

                <div className="glass-pill rounded-2xl p-4">
                  <p className="text-xs text-muted-foreground">Verified Pipeline</p>
                  <div className="mt-2.5 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Technical Skills</span>
                      <span className="font-semibold text-foreground tabular-nums">28 / 30</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Education Fit</span>
                      <span className="font-semibold text-foreground tabular-nums">20 / 20</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Batch Eligibility</span>
                      <span className="font-semibold text-[#1E263B] dark:text-[#DCE3EF] tabular-nums">20 / 20</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Stacked 6-Tone Sapphire -> Frost Liquid Glass Pipeline Deck */}
              <div className="mt-4 space-y-2" style={{ transform: 'translateZ(14px)' }}>
                {[
                  { icon: FileText, title: '01 · Resume Intelligence', tag: 'PDF / DOCX Grounded', bg: 'bg-[#111522] text-[#DCE3EF] border-[#536684]/45' },
                  { icon: Layers, title: '02 · Authorized Career Boards', tag: 'Greenhouse · Lever · Ashby', bg: 'bg-[#1E263B] text-[#DCE3EF] border-[#536684]/50' },
                  { icon: Target, title: '03 · Strict Batch & Skill Match', tag: '80%+ Eligibility Gate', bg: 'bg-[#303D59] text-[#DCE3EF] border-[#98A9C4]/45' },
                  { icon: Sparkles, title: '04 · Gemini Truthful Mapping', tag: 'Zero Invented Facts', bg: 'bg-[#536684] text-[#DCE3EF] border-[#DCE3EF]/40' },
                  { icon: ShieldCheck, title: '05 · Review, Verify & Submit', tag: 'Chrome + Audit Receipt', bg: 'bg-[#DCE3EF] text-[#111522] border-white/90' },
                ].map((row) => (
                  <div
                    key={row.title}
                    className={`glass-stack-pill flex items-center justify-between px-4 py-2.5 text-xs ${row.bg}`}
                  >
                    <span className="inline-flex items-center gap-2.5 font-semibold">
                      <row.icon className="h-3.5 w-3.5 opacity-90" />
                      {row.title}
                    </span>
                    <span className="text-[11px] font-medium opacity-80">{row.tag}</span>
                  </div>
                ))}
              </div>

              {/* Clean docked footer trust strip — zero overlapping floating chips */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground/85">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" /> AES-256 Encrypted Resumes
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground/85">
                  <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> Zero Portal Passwords Stored
                </span>
              </div>
            </TiltCard>
>>>>>>> Stashed changes
          </div>
        </section>

        <section id="how-it-works" className="career-container py-16 lg:py-20">
          <p className="career-eyebrow">How it works</p>
          <h2 className="career-heading">A clearer way to manage your search</h2>
          <div className="mt-9 grid gap-5 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }, index) => (
              <TiltCard key={title} maxTilt={5} className="career-feature">
                <div className="flex items-center justify-between"><div className="career-icon"><Icon size={21} /></div><span className="career-muted text-sm">0{index + 1}</span></div>
                <h3 className="mt-5 text-xl font-bold">{title}</h3>
                <p className="career-muted mt-2 leading-relaxed">{description}</p>
              </TiltCard>
            ))}
          </div>
        </section>

<<<<<<< Updated upstream
        <section id="faq" className="career-faq">
          <div className="career-container py-16 lg:py-20">
            <p className="career-eyebrow">Common questions</p>
            <h2 className="career-heading">Good to know</h2>
            <div className="mt-7 max-w-3xl">
              {questions.map(({ question, answer }, index) => (
                <div className="career-question" key={question}>
                  <button aria-expanded={openQuestion === index} onClick={() => setOpenQuestion(openQuestion === index ? null : index)}>
                    {question}<ChevronDown size={18} className={openQuestion === index ? 'rotate-180' : ''} />
                  </button>
                  {openQuestion === index && <p className="career-muted pb-5 leading-relaxed">{answer}</p>}
=======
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
            <TiltCard key={c.title} maxTilt={5} className="glass-card-3d rounded-[24px] p-6">
              <SapphireIconOrb className="mb-4 h-12 w-12" tone="indigo">
                <c.icon className="h-5 w-5" />
              </SapphireIconOrb>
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
              <SapphireIconOrb className="h-11 w-11" tone="obsidian">
                <f.icon className="h-5 w-5" />
              </SapphireIconOrb>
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
                <CheckCircle2 className="h-4 w-4 text-[#303D59] dark:text-[#98A9C4]" />
                Highlights matching vs. missing required skills
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#303D59] dark:text-[#98A9C4]" />
                Explains eligibility pass/fail rules plainly
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#303D59] dark:text-[#98A9C4]" />
                Suggests concrete improvements for your resume
              </li>
            </ul>
          </div>
          <TiltCard maxTilt={6} className="glass-panel rounded-3xl p-7">
            <h3 className="mb-5 text-sm font-semibold text-foreground">Scoring Weight Breakdown (100%)</h3>
            <div className="space-y-4">
              {[
                { label: 'Technical Skills', pct: 30, color: 'from-[#3B74EE] to-[#8FB3FF]' },
                { label: 'Education & Degree Fit', pct: 20, color: 'from-[#4B82FF] to-[#98A9C4]' },
                { label: 'Fresher & Batch Eligibility', pct: 20, color: 'from-[#303D59] to-[#669BFF]' },
                { label: 'Target Role Relevance', pct: 15, color: 'from-[#536684] to-[#DCE3EF]' },
                { label: 'City & Work Mode', pct: 10, color: 'from-[#303D59] to-[#98A9C4]' },
                { label: 'Other Preferences & Salary', pct: 5, color: 'from-[#1E263B] to-[#536684]' },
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
>>>>>>> Stashed changes
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="career-container flex flex-wrap items-center justify-between gap-4 py-7 text-sm">
        <Logo size="sm" /><span className="career-muted">© {new Date().getFullYear()} JobPilot</span>
      </footer>
    </div>
  );
}
