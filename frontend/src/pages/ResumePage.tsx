import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileText, Upload, Sparkles, CheckCircle2, Trash2, Loader2, AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Progress, EmptyState } from '@/components/ui/feedback';
import type { ResumeRecord } from '@/types';

export default function ResumePage() {
  const qc = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [uploadRoleTags, setUploadRoleTags] = useState('');
  const [uploadVersionLabel, setUploadVersionLabel] = useState('');
  const [uploadSetPrimary, setUploadSetPrimary] = useState(true);
  const [editable, setEditable] = useState<Record<string, any>>({});
  const [tagEdits, setTagEdits] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({
    queryKey: ['resumes'],
    queryFn: () => api.get<{ resumes: ResumeRecord[] }>('/resume'),
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('resume', file);
      if (uploadRoleTags.trim()) fd.append('roleTags', uploadRoleTags.trim());
      if (uploadVersionLabel.trim()) fd.append('versionLabel', uploadVersionLabel.trim());
      fd.append('setAsPrimary', String(uploadSetPrimary));
      await api.post('/resume/upload', fd);
      setUploadRoleTags('');
      setUploadVersionLabel('');
      toast.success('Resume uploaded securely (PDF/DOCX verified & encrypted at rest).');
      qc.invalidateQueries({ queryKey: ['resumes'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveTags = async (r: ResumeRecord) => {
    const raw = tagEdits[r._id] ?? (r.roleTags || []).join(', ');
    const roleTags = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await api.patch(`/resume/${r._id}`, { roleTags });
      toast.success('Role tags updated for smart JD matching.');
      qc.invalidateQueries({ queryKey: ['resumes'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSetPrimary = async (id: string) => {
    try {
      await api.patch(`/resume/${id}`, { isPrimary: true });
      toast.success('Primary resume updated.');
      qc.invalidateQueries({ queryKey: ['resumes'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleAnalyze = async (resumeId: string) => {
    setAnalyzingId(resumeId);
    try {
      const res = await api.post<{ parsedData: any }>('/resume/analyze', { resumeId });
      setEditable((prev) => ({
        ...prev,
        [resumeId]: {
          fullName: res.parsedData.name || '',
          phone: res.parsedData.phone || '',
          githubUrl: res.parsedData.githubUrl || '',
          linkedinUrl: res.parsedData.linkedinUrl || '',
          skillsText: (res.parsedData.skills || []).join(', '),
          degree: res.parsedData.education?.degree || '',
          branch: res.parsedData.education?.branch || '',
          graduationYear: res.parsedData.graduationYear || '',
        },
      }));
      toast.success('Resume analyzed! Review extracted fields before approving.');
      qc.invalidateQueries({ queryKey: ['resumes'] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleApprove = async (r: ResumeRecord) => {
    setApprovingId(r._id);
    const ed = editable[r._id] || {
      fullName: r.parsedData?.name || '',
      phone: r.parsedData?.phone || '',
      githubUrl: r.parsedData?.githubUrl || '',
      linkedinUrl: r.parsedData?.linkedinUrl || '',
      skillsText: (r.parsedData?.skills || []).join(', '),
      degree: r.parsedData?.education?.degree || '',
      branch: r.parsedData?.education?.branch || '',
      graduationYear: r.parsedData?.graduationYear || '',
    };
    try {
      await api.post(`/resume/${r._id}/approve`, {
        fullName: ed.fullName || undefined,
        phone: ed.phone || undefined,
        githubUrl: ed.githubUrl || undefined,
        linkedinUrl: ed.linkedinUrl || undefined,
        skills: ed.skillsText
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean),
        education: {
          degree: ed.degree || undefined,
          branch: ed.branch || undefined,
          graduationYear: ed.graduationYear ? Number(ed.graduationYear) : undefined,
        },
        projects: r.parsedData?.projects || [],
        experience: r.parsedData?.experience || [],
        certifications: r.parsedData?.certifications || [],
      });
      toast.success('Approved details merged into your profile & matches updated!');
      qc.invalidateQueries({ queryKey: ['resumes'] });
      qc.invalidateQueries({ queryKey: ['profile'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setApprovingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.del(`/resume/${id}`);
      toast.success('Resume deleted');
      qc.invalidateQueries({ queryKey: ['resumes'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Resume Intelligence</h1>
          <p className="text-sm text-muted-foreground">
            Upload multiple approved PDF/DOCX versions with role tags. Smart Auto-Apply automatically picks the closest match for each JD.
          </p>
        </div>
        <label className="cursor-pointer">
          <input type="file" accept=".pdf,.docx" className="hidden" onChange={handleUpload} />
          <Button asChild disabled={uploading}>
            <span>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Upload PDF / DOCX
            </span>
          </Button>
        </label>
      </div>

      {/* Role-tagged upload options */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3 sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="uploadRoleTags">Role Tags for Next Upload</Label>
            <Input
              id="uploadRoleTags"
              placeholder="e.g. Full Stack Developer, React"
              value={uploadRoleTags}
              onChange={(e) => setUploadRoleTags(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="uploadVersionLabel">Version Label (optional)</Label>
            <Input
              id="uploadVersionLabel"
              placeholder="e.g. Frontend-v2"
              value={uploadVersionLabel}
              onChange={(e) => setUploadVersionLabel(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 pb-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              className="accent-primary"
              checked={uploadSetPrimary}
              onChange={(e) => setUploadSetPrimary(e.target.checked)}
            />
            Set new upload as primary default
          </label>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading resumes...</p>
      ) : !data?.resumes?.length ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No resumes uploaded yet"
          description="Upload a text-selectable PDF or DOCX resume (max 5 MB). JobPilot encrypts it at rest and lets you approve every extracted field."
        />
      ) : (
        <div className="space-y-5">
          {data.resumes.map((r) => {
            const p = r.parsedData;
            const ed = editable[r._id] || {
              fullName: p?.name || '',
              phone: p?.phone || '',
              githubUrl: p?.githubUrl || '',
              linkedinUrl: p?.linkedinUrl || '',
              skillsText: (p?.skills || []).join(', '),
              degree: p?.education?.degree || '',
              branch: p?.education?.branch || '',
              graduationYear: p?.graduationYear || '',
            };
            return (
              <Card key={r._id}>
                <CardHeader>
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <CardTitle className="flex flex-wrap items-center gap-2">
                        <FileText className="h-4 w-4 text-primary" />
                        <span>{r.fileName}</span>
                        <Badge variant="outline">{r.versionLabel}</Badge>
                        {r.isPrimary && <Badge variant="secondary">Primary</Badge>}
                        {r.formatVerified !== false && <Badge variant="outline">PDF/DOCX Verified</Badge>}
                        {r.isApproved && (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" /> Approved
                          </Badge>
                        )}
                      </CardTitle>
                      <CardDescription>
                        {(r.sizeBytes / 1024).toFixed(1)} KB · Encrypted private storage (no public URL)
                      </CardDescription>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <Input
                          className="h-8 max-w-xs text-xs"
                          placeholder="Role tags: Backend, Python, Java"
                          value={tagEdits[r._id] ?? (r.roleTags || []).join(', ')}
                          onChange={(e) => setTagEdits({ ...tagEdits, [r._id]: e.target.value })}
                        />
                        <Button size="sm" variant="outline" onClick={() => handleSaveTags(r)}>
                          Save Tags
                        </Button>
                        {!r.isPrimary && (
                          <Button size="sm" variant="ghost" onClick={() => handleSetPrimary(r._id)}>
                            Set Primary
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAnalyze(r._id)}
                        disabled={analyzingId === r._id}
                      >
                        {analyzingId === r._id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        {p ? 'Re-Analyze' : 'Analyze with AI'}
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => handleDelete(r._id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                {p && (
                  <CardContent className="space-y-5 border-t border-border pt-5">
                    {p.warnings?.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                        <p className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5" /> Parser Mode: {p.parserMode}
                        </p>
                        {p.warnings.map((w, i) => (
                          <p key={i} className="mt-1">{w}</p>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs font-semibold">
                          <span>Resume Quality Score</span>
                          <span>{p.qualityScore}/100</span>
                        </div>
                        <Progress value={p.qualityScore} />
                      </div>
                      <div className="text-xs text-muted-foreground space-y-1">
                        {p.recommendations.slice(0, 3).map((rec, i) => (
                          <p key={i}>• {rec}</p>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label>Extracted Name</Label>
                        <Input
                          value={ed.fullName}
                          onChange={(e) =>
                            setEditable({ ...editable, [r._id]: { ...ed, fullName: e.target.value } })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Phone</Label>
                        <Input
                          value={ed.phone}
                          onChange={(e) =>
                            setEditable({ ...editable, [r._id]: { ...ed, phone: e.target.value } })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Degree</Label>
                        <Input
                          value={ed.degree}
                          onChange={(e) =>
                            setEditable({ ...editable, [r._id]: { ...ed, degree: e.target.value } })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Graduation Year</Label>
                        <Input
                          value={ed.graduationYear}
                          onChange={(e) =>
                            setEditable({ ...editable, [r._id]: { ...ed, graduationYear: e.target.value } })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>GitHub URL</Label>
                        <Input
                          value={ed.githubUrl}
                          onChange={(e) =>
                            setEditable({ ...editable, [r._id]: { ...ed, githubUrl: e.target.value } })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>LinkedIn URL</Label>
                        <Input
                          value={ed.linkedinUrl}
                          onChange={(e) =>
                            setEditable({ ...editable, [r._id]: { ...ed, linkedinUrl: e.target.value } })
                          }
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Extracted Skills (comma-separated — edit before approving)</Label>
                        <Textarea
                          value={ed.skillsText}
                          onChange={(e) =>
                            setEditable({ ...editable, [r._id]: { ...ed, skillsText: e.target.value } })
                          }
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <Button onClick={() => handleApprove(r)} disabled={approvingId === r._id}>
                        {approvingId === r._id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        Approve & Merge into Profile
                      </Button>
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
