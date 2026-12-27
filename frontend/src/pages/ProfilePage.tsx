import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Save, Loader2, Trash2, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ProfileIcon } from '@/components/NavIcons';
import type { CandidateProfile, JobPreferences, ProjectItem } from '@/types';

export default function ProfilePage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'personal' | 'education' | 'projects' | 'preferences' | 'privacy'>('personal');
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [prefs, setPrefs] = useState<JobPreferences | null>(null);
  const [skillsText, setSkillsText] = useState('');
  const [rolesText, setRolesText] = useState('');
  const [citiesText, setCitiesText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get<{ profile: CandidateProfile; preferences: JobPreferences }>('/profile').then((res) => {
      setProfile(res.profile);
      setPrefs(res.preferences);
      setSkillsText((res.profile.technicalSkills || []).join(', '));
      setRolesText((res.preferences?.targetRoles || []).join(', '));
      setCitiesText((res.preferences?.preferredCities || []).join(', '));
    });
  }, []);

  if (!profile) return <p className="text-sm text-muted-foreground">Loading profile...</p>;

  const saveProfile = async () => {
    setSaving(true);
    try {
      const res = await api.put<{ profile: CandidateProfile }>('/profile', {
        fullName: profile.fullName,
        phone: profile.phone,
        city: profile.city,
        state: profile.state,
        headline: profile.headline,
        summary: profile.summary,
        githubUrl: profile.githubUrl || '',
        linkedinUrl: profile.linkedinUrl || '',
        portfolioUrl: profile.portfolioUrl || '',
        currentCompany: profile.currentCompany || '',
        currentCtcLpa: profile.currentCtcLpa !== undefined && profile.currentCtcLpa !== null ? Number(profile.currentCtcLpa) : null,
        expectedCtcLpa: profile.expectedCtcLpa !== undefined && profile.expectedCtcLpa !== null ? Number(profile.expectedCtcLpa) : null,
        noticePeriodDays: profile.noticePeriodDays !== undefined && profile.noticePeriodDays !== null ? Number(profile.noticePeriodDays) : null,
        eeoPreferences: profile.eeoPreferences || {},
        workDeclarations: profile.workDeclarations || {},
        checkboxConsents: profile.checkboxConsents || {},
        codingProfiles: profile.codingProfiles || {},
        homeAddress: profile.homeAddress || '',
        technicalSkills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        education: profile.education,
        projects: profile.projects,
        experience: profile.experience,
      });
      setProfile(res.profile);
      toast.success('Profile updated & matches recomputed!');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const savePrefs = async () => {
    if (!prefs) return;
    setSaving(true);
    try {
      await api.put('/preferences', {
        ...prefs,
        targetRoles: rolesText.split(',').map((s) => s.trim()).filter(Boolean),
        preferredCities: citiesText.split(',').map((s) => s.trim()).filter(Boolean),
      });
      toast.success('Job preferences updated & matches recomputed!');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const addProject = () => {
    const newProj: ProjectItem = { title: '', description: '', techStack: [] };
    setProfile({ ...profile, projects: [...(profile.projects || []), newProj] });
  };

  const deleteAccount = async () => {
    if (!window.confirm('Permanently delete your JobPilot AI account and all personal data? This cannot be undone.')) return;
    try {
      await api.del('/auth/account');
      await logout();
      toast.success('Account deleted.');
      navigate('/');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const tabs = [
    { id: 'personal', label: 'Personal & Links' },
    { id: 'education', label: 'Education' },
    { id: 'projects', label: 'Projects & Exp' },
    { id: 'preferences', label: 'Job Preferences' },
    { id: 'privacy', label: 'Privacy & Data' },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3.5">
          <ProfileIcon className="h-11 w-11" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">My Profile</h1>
            <p className="text-sm text-muted-foreground">Manage your single source of truth for matching and autofill.</p>
          </div>
        </div>
        <Badge variant="default">{profile.profileCompletion}% Complete</Badge>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {tabs.map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={tab === t.id ? 'default' : 'ghost'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === 'personal' && (
        <Card>
          <CardHeader>
            <CardTitle>Personal, Skills & Social Links</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Full Name</Label>
                <Input value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Current Company (optional — never fabricated)</Label>
                <Input
                  placeholder="Leave blank if fresher"
                  value={profile.currentCompany || ''}
                  onChange={(e) => setProfile({ ...profile, currentCompany: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Current CTC (LPA, optional)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  placeholder="e.g. 0 or 4.5"
                  value={profile.currentCtcLpa ?? ''}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      currentCtcLpa: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Expected CTC (LPA, optional)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  placeholder="e.g. 6"
                  value={profile.expectedCtcLpa ?? ''}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      expectedCtcLpa: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Notice Period (days, 0 = Immediate)</Label>
                <Input
                  type="number"
                  min={0}
                  max={365}
                  placeholder="e.g. 0"
                  value={profile.noticePeriodDays ?? ''}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      noticePeriodDays: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>City</Label>
                <Input value={profile.city} onChange={(e) => setProfile({ ...profile, city: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>State</Label>
                <Input value={profile.state} onChange={(e) => setProfile({ ...profile, state: e.target.value })} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Home / Street Address (optional — exact address for forms asking Home Address)</Label>
                <Input
                  placeholder="House/Flat No, Street, Area, City, State, PIN Code"
                  value={profile.homeAddress || ''}
                  onChange={(e) => setProfile({ ...profile, homeAddress: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>GitHub URL</Label>
                <Input value={profile.githubUrl || ''} onChange={(e) => setProfile({ ...profile, githubUrl: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>LinkedIn URL</Label>
                <Input value={profile.linkedinUrl || ''} onChange={(e) => setProfile({ ...profile, linkedinUrl: e.target.value })} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Portfolio URL</Label>
                <Input value={profile.portfolioUrl || ''} onChange={(e) => setProfile({ ...profile, portfolioUrl: e.target.value })} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Technical Skills (comma-separated)</Label>
                <Textarea value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Headline / Summary</Label>
                <Textarea value={profile.summary || ''} onChange={(e) => setProfile({ ...profile, summary: e.target.value })} />
              </div>
              <div className="sm:col-span-2 glass-pill rounded-2xl p-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Voluntary EEO Self-Identification (Optional — You Control These)
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    JobPilot never guesses demographic fields. Leave blank to keep empty on employer forms, or pick your own explicit response (including &ldquo;Decline to self-identify&rdquo;) for auto-fill.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Gender / Sex</Label>
                    <Select
                      value={profile.eeoPreferences?.gender || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          eeoPreferences: { ...profile.eeoPreferences, gender: e.target.value },
                        })
                      }
                    >
                      <option value="">Leave empty (ask me)</option>
                      <option value="Decline to self-identify">Decline to self-identify / Prefer not to say</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Non-binary">Non-binary</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Are you Hispanic / Latino?</Label>
                    <Select
                      value={profile.eeoPreferences?.hispanicLatino || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          eeoPreferences: { ...profile.eeoPreferences, hispanicLatino: e.target.value },
                        })
                      }
                    >
                      <option value="">Leave empty (ask me)</option>
                      <option value="Decline to self-identify">Decline to self-identify / Prefer not to say</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Veteran Status</Label>
                    <Select
                      value={profile.eeoPreferences?.veteranStatus || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          eeoPreferences: { ...profile.eeoPreferences, veteranStatus: e.target.value },
                        })
                      }
                    >
                      <option value="">Leave empty (ask me)</option>
                      <option value="Decline to self-identify">Decline to self-identify / I don't wish to answer</option>
                      <option value="I am not a protected veteran">I am not a protected veteran</option>
                      <option value="I identify as one or more of the classifications of a protected veteran">I am a protected veteran</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Disability Status</Label>
                    <Select
                      value={profile.eeoPreferences?.disabilityStatus || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          eeoPreferences: { ...profile.eeoPreferences, disabilityStatus: e.target.value },
                        })
                      }
                    >
                      <option value="">Leave empty (ask me)</option>
                      <option value="Decline to self-identify">I don't wish to answer / Decline</option>
                      <option value="No, I do not have a disability">No, I do not have a disability</option>
                      <option value="Yes, I have a disability">Yes, I have a disability</option>
                    </Select>
                  </div>
                </div>
              </div>
              <div className="sm:col-span-2 glass-pill rounded-2xl p-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Work-Eligibility &amp; Recurring Declarations (Optional — Set Once)
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    JobPilot never guesses legal or visa answers. Select your own truthful answer once to auto-fill these recurring dropdowns on GitLab, Zscaler, Stripe, Lever, and Greenhouse.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs">Employment agreements / restrictions?</Label>
                    <Select
                      value={profile.workDeclarations?.hasEmploymentRestrictions || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          workDeclarations: {
                            ...profile.workDeclarations,
                            hasEmploymentRestrictions: e.target.value as 'Yes' | 'No' | '',
                          },
                        })
                      }
                    >
                      <option value="">Leave empty (ask me)</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Legal right to work in India?</Label>
                    <Select
                      value={profile.workDeclarations?.authorizedToWorkInIndia || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          workDeclarations: {
                            ...profile.workDeclarations,
                            authorizedToWorkInIndia: e.target.value as 'Yes' | 'No' | '',
                          },
                        })
                      }
                    >
                      <option value="">Leave empty (ask me)</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Require visa sponsorship in India?</Label>
                    <Select
                      value={profile.workDeclarations?.requiresVisaSponsorship || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          workDeclarations: {
                            ...profile.workDeclarations,
                            requiresVisaSponsorship: e.target.value as 'Yes' | 'No' | '',
                          },
                        })
                      }
                    >
                      <option value="">Leave empty (ask me)</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Gov. procurement / contract award involvement?</Label>
                    <Select
                      value={profile.workDeclarations?.governmentProcurementHistory || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          workDeclarations: {
                            ...profile.workDeclarations,
                            governmentProcurementHistory: e.target.value as 'Yes' | 'No' | '',
                          },
                        })
                      }
                    >
                      <option value="">Leave empty (ask me)</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </Select>
                  </div>
                </div>
              </div>
              <div className="sm:col-span-2 glass-pill rounded-2xl p-4 space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Pre-Authorized Acknowledgement Checkboxes (Optional — Explicit Opt-In)
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    All boxes start OFF. Turn on only the recurring acknowledgements you personally consent to let JobPilot tick for you during auto-apply (you can turn them off anytime). Legal penalty, non-compete, bond, and background-check boxes always stay manual.
                  </p>
                </div>
                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(profile.checkboxConsents?.privacyPolicyConsent)}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          checkboxConsents: { ...profile.checkboxConsents, privacyPolicyConsent: e.target.checked },
                        })
                      }
                    />
                    <span>I pre-authorize JobPilot to check <strong>Privacy Policy / Notice</strong> acknowledgements on my behalf.</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(profile.checkboxConsents?.confidentialInfoConsent)}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          checkboxConsents: { ...profile.checkboxConsents, confidentialInfoConsent: e.target.checked },
                        })
                      }
                    />
                    <span>I pre-authorize JobPilot to check <strong>Confidential Information</strong> acknowledgements on my behalf.</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(profile.checkboxConsents?.gdprDemographicConsent)}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          checkboxConsents: { ...profile.checkboxConsents, gdprDemographicConsent: e.target.checked },
                        })
                      }
                    />
                    <span>I pre-authorize JobPilot to check <strong>GDPR / Demographic Data</strong> survey consent boxes on my behalf.</span>
                  </label>
                </div>
              </div>

              <div className="glass-pill rounded-2xl p-4 space-y-3">
                <div>
                  <Label className="text-sm font-semibold">Competitive Programming Ratings (Optional)</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Used only when an employer asks for exact Codeforces, CodeChef, or LeetCode ratings (leave blank if unused — JobPilot never invents ratings).
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="cf-rating">Codeforces Rating / Handle</Label>
                    <Input
                      id="cf-rating"
                      placeholder="e.g., 1450 or N/A"
                      value={profile.codingProfiles?.codeforcesRating || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          codingProfiles: { ...profile.codingProfiles, codeforcesRating: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="cc-rating">CodeChef Rating / Stars</Label>
                    <Input
                      id="cc-rating"
                      placeholder="e.g., 1680 (3*)"
                      value={profile.codingProfiles?.codechefRating || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          codingProfiles: { ...profile.codingProfiles, codechefRating: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="lc-rating">LeetCode Rating</Label>
                    <Input
                      id="lc-rating"
                      placeholder="e.g., 1750"
                      value={profile.codingProfiles?.leetcodeRating || ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          codingProfiles: { ...profile.codingProfiles, leetcodeRating: e.target.value },
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
            <Button onClick={saveProfile} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Changes
            </Button>
          </CardContent>
        </Card>
      )}

      {tab === 'education' && (
        <Card>
          <CardHeader><CardTitle>Education Details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>College</Label>
                <Input
                  value={profile.education.college}
                  onChange={(e) => setProfile({ ...profile, education: { ...profile.education, college: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>University</Label>
                <Input
                  value={profile.education.university}
                  onChange={(e) => setProfile({ ...profile, education: { ...profile.education, university: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Degree</Label>
                <Input
                  value={profile.education.degree}
                  onChange={(e) => setProfile({ ...profile, education: { ...profile.education, degree: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Branch</Label>
                <Input
                  value={profile.education.branch}
                  onChange={(e) => setProfile({ ...profile, education: { ...profile.education, branch: e.target.value } })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Graduation Year</Label>
                  <Select
                    value={profile.education.graduationYear}
                    onChange={(e) =>
                      setProfile({ ...profile, education: { ...profile.education, graduationYear: Number(e.target.value) } })
                    }
                  >
                    {[2024, 2025, 2026, 2027, 2028, 2029].map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>CGPA</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={profile.education.cgpa ?? ''}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        education: { ...profile.education, cgpa: e.target.value ? Number(e.target.value) : undefined },
                      })
                    }
                  />
                </div>
              </div>
            </div>
            <Button onClick={saveProfile} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Education
            </Button>
          </CardContent>
        </Card>
      )}

      {tab === 'projects' && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Projects</CardTitle>
              <CardDescription>Strong projects improve fresher match explanations.</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={addProject}>
              <Plus className="h-4 w-4" /> Add Project
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {profile.projects.map((p, idx) => (
              <div key={idx} className="rounded-lg border border-border p-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    placeholder="Project title"
                    value={p.title}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = { ...p, title: e.target.value };
                      setProfile({ ...profile, projects: next });
                    }}
                  />
                  <Input
                    placeholder="Tech stack (comma-separated)"
                    value={(p.techStack || []).join(', ')}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = {
                        ...p,
                        techStack: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      };
                      setProfile({ ...profile, projects: next });
                    }}
                  />
                </div>
                <Textarea
                  placeholder="Describe what you built and verified outcomes..."
                  value={p.description}
                  onChange={(e) => {
                    const next = [...profile.projects];
                    next[idx] = { ...p, description: e.target.value };
                    setProfile({ ...profile, projects: next });
                  }}
                />
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() =>
                      setProfile({ ...profile, projects: profile.projects.filter((_, i) => i !== idx) })
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </Button>
                </div>
              </div>
            ))}
            <Button onClick={saveProfile} disabled={saving}>
              <Save className="h-4 w-4" /> Save Projects
            </Button>
          </CardContent>
        </Card>
      )}

      {tab === 'preferences' && prefs && (
        <Card>
          <CardHeader><CardTitle>Job Preferences</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Target Job Roles (comma-separated)</Label>
              <Input value={rolesText} onChange={(e) => setRolesText(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Preferred Cities (comma-separated)</Label>
              <Input value={citiesText} onChange={(e) => setCitiesText(e.target.value)} />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <Label>Minimum Expected Salary (LPA)</Label>
              <Input
                type="number"
                value={prefs.minSalaryLpa ?? ''}
                onChange={(e) =>
                  setPrefs({ ...prefs, minSalaryLpa: e.target.value ? Number(e.target.value) : undefined })
                }
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={prefs.openToRelocation}
                onChange={(e) => setPrefs({ ...prefs, openToRelocation: e.target.checked })}
              />
              Open to relocating across India
            </label>
            <Button onClick={savePrefs} disabled={saving}>
              <Save className="h-4 w-4" /> Save Preferences
            </Button>
          </CardContent>
        </Card>
      )}

      {tab === 'privacy' && (
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle>Privacy, Consent & Account Deletion</CardTitle>
            <CardDescription>
              JobPilot AI never stores third-party job portal passwords and encrypts uploaded resumes at rest.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Under applicable data protection standards, you can permanently erase your account, profile, resumes, applications, and logs at any time.
            </p>
            <Button variant="destructive" onClick={deleteAccount}>
              <Trash2 className="h-4 w-4" /> Permanently Delete My Account
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
