import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Briefcase, CalendarDays, Check, ChevronDown, FileText, MapPin, Search, Sparkles, TrendingUp } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { TiltCard } from '@/components/ui/TiltCard';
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
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);
  const searchJobs = (event: React.FormEvent) => {
    event.preventDefault();
    navigate('/jobs' + (query.trim() ? '?q=' + encodeURIComponent(query.trim()) : ''));
  };

  return (
    <div className="career-site min-h-screen">
      <div className="ambient-grid pointer-events-none fixed inset-0 -z-10 opacity-65" aria-hidden="true" />
      <header className="career-header">
        <div className="career-container flex min-h-[76px] items-center justify-between gap-4">
          <Link to="/" aria-label="JobPilot home"><Logo size="md" /></Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-7 md:flex">
            <Link to="/jobs">Explore jobs</Link>
            <a href="#how-it-works">How it works</a>
            <a href="#faq">FAQs</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-4">
            {user ? <Link className="career-primary" to="/dashboard">Dashboard</Link> : <>
              <Link className="hidden text-sm font-semibold sm:inline" to="/login">Sign in</Link>
              <Link className="career-primary" to="/register">Create account</Link>
            </>}
          </div>
        </div>
      </header>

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
              <div className="animate-float-3d-alt glass-pill pointer-events-none absolute -top-4 left-4 z-20 hidden items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-semibold text-foreground shadow-lg sm:flex">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                Verified Boards · India
              </div>
              <TiltCard
                maxTilt={11}
                lift={7}
                className="career-preview overflow-hidden before:pointer-events-none before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white/90 dark:before:via-teal-200/45 before:to-transparent"
                aria-label="Example job match preview"
              >
              <div className="flex items-center justify-between gap-3 border-b border-current/10 pb-4" style={{ transform: 'translateZ(18px)' }}>
                <span className="text-sm font-semibold">Your job workspace</span>
                <span className="career-preview-tag">Example</span>
              </div>
              <div className="mt-5 flex items-start gap-3" style={{ transform: 'translateZ(26px)' }}>
                <div className="career-icon"><Briefcase size={22} /></div>
                <div><p className="text-lg font-bold">Graduate Software Engineer</p><p className="career-muted mt-1 flex items-center gap-1.5 text-sm"><MapPin size={15} /> Bengaluru · Hybrid</p></div>
              </div>
              <div className="career-match mt-6" style={{ transform: 'translateZ(34px)' }}>
                <div className="flex items-center justify-between gap-2 text-sm font-semibold"><span className="flex items-center gap-2"><TrendingUp size={17} /> Profile match</span><span>84%</span></div>
                <div className="career-meter"><span /></div>
                <p className="career-muted mt-3 flex items-center gap-2 text-xs"><Check size={15} /> Example eligibility requirements met</p>
              </div>
              <div className="mt-5 flex flex-wrap gap-2" style={{ transform: 'translateZ(22px)' }}>
                {['Python', 'SQL', 'Git'].map((skill) => <span className="career-chip" key={skill}>{skill}</span>)}
              </div>
              <div className="career-muted mt-5 flex items-center gap-2 border-t border-current/10 pt-4 text-sm" style={{ transform: 'translateZ(14px)' }}><CalendarDays size={16} /> Track each application stage</div>
              </TiltCard>
              <div className="career-float-note" aria-hidden="true"><Sparkles size={16} /> Personalized matches</div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="career-container py-16 lg:py-20">
          <p className="career-eyebrow">How it works</p>
          <h2 className="career-heading">A clearer way to manage your search</h2>
          <div className="mt-9 grid gap-5 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }, index) => (
              <TiltCard
                key={title}
                maxTilt={5}
                className="career-feature overflow-hidden before:pointer-events-none before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white/85 dark:before:via-teal-200/35 before:to-transparent"
              >
                <div className="flex items-center justify-between"><div className="career-icon"><Icon size={21} /></div><span className="career-muted text-sm">0{index + 1}</span></div>
                <h3 className="mt-5 text-xl font-bold">{title}</h3>
                <p className="career-muted mt-2 leading-relaxed">{description}</p>
              </TiltCard>
            ))}
          </div>
        </section>

        <section id="faq" className="career-faq">
          <div className="career-container py-16 lg:py-20">
            <p className="career-eyebrow">Common questions</p>
            <h2 className="career-heading">Good to know</h2>
            <div className="mt-7 max-w-3xl">
              {questions.map(({ question, answer }, index) => (
                <div className="career-question" key={question}>
                  <button aria-expanded={openQuestion === index} onClick={() => setOpenQuestion(openQuestion === index ? null : index)}>
                    {question}
                    <span className="glass-pill inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
                      <ChevronDown size={16} className={`transition-transform duration-200 ${openQuestion === index ? 'rotate-180 text-primary' : ''}`} />
                    </span>
                  </button>
                  {openQuestion === index && <p className="career-muted pb-5 leading-relaxed">{answer}</p>}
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
