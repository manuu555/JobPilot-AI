import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Check, Loader2, Upload } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/feedback';
import type { CandidateProfile, JobPreferences } from '@/types';

const STEPS = ['Personal', 'Education', 'Skills & Links', 'Preferences', 'Resume'];

const CITIES = ['Chennai', 'Bangalore', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi NCR', 'Coimbatore', 'Kochi', 'Remote'];
const ROLES = ['Software Engineer', 'SDE 1', 'Full Stack Developer', 'Frontend Developer', 'Backend Developer', 'Python Developer', 'Java Developer', 'Data Analyst', 'QA Engineer', 'DevOps Intern', 'AI/ML Intern', 'Technical Support Engineer'];

export default function OnboardingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshUser } = useAuth();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    city: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    college: '',
    university: '',
    degree: 'B.Tech',
    branch: 'Computer Science and Engineering',
    graduationYear: 2026,
    cgpa: '',
    skillsText: '',
    githubUrl: '',
    linkedinUrl: '',
    portfolioUrl: '',
    summary: '',
    targetRoles: [] as string[],
    preferredCities: ['Chennai', 'Bangalore', 'Remote'] as string[],
    workModes: ['remote', 'hybrid'] as Array<'remote' | 'hybrid' | 'onsite'>,
    employmentTypes: ['full-time', 'internship'] as Array<'full-time' | 'internship' | 'graduate-trainee' | 'entry-level' | 'apprenticeship'>,
    minSalaryLpa: '4',
  });
  const [resumeFile, setResumeFile] = useState<File | null>(null);

  useEffect(() => {
    api.get<{ profile: CandidateProfile; preferences: JobPreferences }>('/profile').then((res) => {
      const p = res.profile;
      const pref = res.preferences;
      setForm((prev) => ({
        ...prev,
        fullName: p.fullName || '',
        phone: p.phone || '',
        city: p.city || prev.city,
        state: p.state || prev.state,
        college: p.education?.college || '',
        university: p.education?.university || '',
        degree: p.education?.degree || 'B.Tech',
        branch: p.education?.branch || '',
        graduationYear: p.education?.graduationYear || 2026,
        cgpa: p.education?.cgpa ? String(p.education.cgpa) : '',
        skillsText: (p.technicalSkills || []).join(', '),
        githubUrl: p.githubUrl || '',
        linkedinUrl: p.linkedinUrl || '',
        portfolioUrl: p.portfolioUrl || '',
        summary: p.summary || '',
        targetRoles: pref?.targetRoles || [],
        preferredCities: pref?.preferredCities?.length ? pref.preferredCities : prev.preferredCities,
        workModes: pref?.workModes?.length ? pref.workModes : prev.workModes,
        employmentTypes: pref?.employmentTypes?.length ? pref.employmentTypes : prev.employmentTypes,
        minSalaryLpa: pref?.minSalaryLpa ? String(pref.minSalaryLpa) : '4',
      }));
    }).catch(() => {});
  }, []);

  const toggleItem = <T extends string>(arr: T[], item: T): T[] =>
    arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];

  const handleFinish = async () => {
    setSaving(true);
    try {
      await api.put('/profile', {
        fullName: form.fullName,
        phone: form.phone,
        city: form.city,
        state: form.state,
        country: form.country,
        githubUrl: form.githubUrl,
        linkedinUrl: form.linkedinUrl,
        portfolioUrl: form.portfolioUrl,
        summary: form.summary,
        technicalSkills: form.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        education: {
          college: form.college,
          university: form.university,
          degree: form.degree,
          branch: form.branch,
          graduationYear: Number(form.graduationYear),
          cgpa: form.cgpa ? Number(form.cgpa) : undefined,
        },
        markOnboardingComplete: true,
      });

      await api.put('/preferences', {
        targetRoles: form.targetRoles,
        preferredCities: form.preferredCities,
        workModes: form.workModes,
        employmentTypes: form.employmentTypes,
        minSalaryLpa: form.minSalaryLpa ? Number(form.minSalaryLpa) : undefined,
      });

      if (resumeFile) {
        const fd = new FormData();
        fd.append('resume', resumeFile);
        await api.post('/resume/upload', fd);
      }

      await refreshUser();
      toast.success('Profile saved and job matches recomputed!');
      const destination = (location.state as { returnTo?: string } | null)?.returnTo;
      navigate(destination?.startsWith('/jobs') ? destination : '/dashboard', { replace: true });
    } catch (err: any) {
      toast.error(err.message || 'Could not save onboarding data');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Candidate Onboarding</h1>
        <p className="text-sm text-muted-foreground">
          Set up your profile once to unlock eligible fresher matching and faster applications.
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-xs font-medium text-muted-foreground">
          {STEPS.map((s, i) => (
            <span key={s} className={i === step ? 'text-primary font-semibold' : i < step ? 'text-emerald-600' : ''}>
              {i < step ? '✓ ' : `${i + 1}. `}{s}
            </span>
          ))}
        </div>
        <Progress value={((step + 1) / STEPS.length) * 100} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{STEPS[step]} Details</CardTitle>
          <CardDescription>All fields are saved securely and can be edited anytime in My Profile.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Full Name</Label>
                <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Phone Number</Label>
                <Input placeholder="+91 98400 00000" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>City</Label>
                <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>State</Label>
                <Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>College Name</Label>
                <Input value={form.college} onChange={(e) => setForm({ ...form, college: e.target.value })} placeholder="e.g. PSG College of Technology" />
              </div>
              <div className="space-y-1.5">
                <Label>University</Label>
                <Input value={form.university} onChange={(e) => setForm({ ...form, university: e.target.value })} placeholder="e.g. Anna University" />
              </div>
              <div className="space-y-1.5">
                <Label>Degree</Label>
                <Select value={form.degree} onChange={(e) => setForm({ ...form, degree: e.target.value })}>
                  {['B.Tech', 'B.E', 'BCA', 'MCA', 'B.Sc', 'M.Sc', 'M.Tech', 'MBA'].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Branch / Specialization</Label>
                <Input value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Graduation Year</Label>
                  <Select value={form.graduationYear} onChange={(e) => setForm({ ...form, graduationYear: Number(e.target.value) })}>
                    {[2024, 2025, 2026, 2027, 2028, 2029].map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>CGPA (out of 10)</Label>
                  <Input type="number" step="0.01" min="0" max="10" value={form.cgpa} onChange={(e) => setForm({ ...form, cgpa: e.target.value })} />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Technical Skills (comma-separated)</Label>
                <Textarea
                  placeholder="JavaScript, TypeScript, React, Node.js, Python, SQL, Git..."
                  value={form.skillsText}
                  onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>GitHub URL</Label>
                  <Input placeholder="https://github.com/username" value={form.githubUrl} onChange={(e) => setForm({ ...form, githubUrl: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>LinkedIn URL</Label>
                  <Input placeholder="https://linkedin.com/in/username" value={form.linkedinUrl} onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Portfolio URL (optional)</Label>
                <Input placeholder="https://your-portfolio.dev" value={form.portfolioUrl} onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Short Bio / Summary</Label>
                <Textarea placeholder="Tell recruiters about your core interests and projects..." value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <Label className="mb-2 block">Target Roles</Label>
                <div className="flex flex-wrap gap-2">
                  {ROLES.map((r) => (
                    <button
                      type="button"
                      key={r}
                      onClick={() => setForm({ ...form, targetRoles: toggleItem(form.targetRoles, r) })}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        form.targetRoles.includes(r)
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label className="mb-2 block">Preferred Cities</Label>
                <div className="flex flex-wrap gap-2">
                  {CITIES.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setForm({ ...form, preferredCities: toggleItem(form.preferredCities, c) })}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        form.preferredCities.includes(c)
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="mb-2 block">Work Modes</Label>
                  <div className="flex gap-2">
                    {(['remote', 'hybrid', 'onsite'] as const).map((m) => (
                      <button
                        type="button"
                        key={m}
                        onClick={() => setForm({ ...form, workModes: toggleItem(form.workModes, m) })}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize ${
                          form.workModes.includes(m)
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card text-muted-foreground'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Minimum Expected Salary (LPA)</Label>
                  <Input type="number" min="0" value={form.minSalaryLpa} onChange={(e) => setForm({ ...form, minSalaryLpa: e.target.value })} />
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/30 p-8 text-center transition-colors hover:border-primary/60">
                <Upload className="h-8 w-8 text-primary" />
                <p className="mt-2 text-sm font-medium">
                  {resumeFile ? resumeFile.name : 'Click to upload your PDF or DOCX resume (optional)'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Max 5 MB · Stored encrypted</p>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  className="hidden"
                  onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                />
              </label>
              <p className="text-xs text-muted-foreground">
                You can also run full AI resume extraction and approval inside <strong>Resume AI</strong> after finishing onboarding.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-border pt-4">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
              Back
            </Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={() => setStep((s) => s + 1)}>Continue</Button>
            ) : (
              <Button onClick={handleFinish} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Save & Go to Dashboard
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
