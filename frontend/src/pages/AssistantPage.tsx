import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bot, Check, Copy, Download, FileText, Loader2, Mail, Rocket, Sparkles, Terminal } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SapphireIconOrb } from '@/components/NavIcons';
import type { Job } from '@/types';

interface DraftTemplate {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  tone: 'obsidian' | 'indigo' | 'steel' | 'frost';
  fieldType: 'cover_letter' | 'why_hire' | 'tell_about_yourself' | 'custom';
  promptQuestion: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const TEMPLATES: DraftTemplate[] = [
  {
    id: 'tpl-sde-impact',
    title: 'SDE 1 Engineering Cover Letter',
    subtitle: 'Highlights shipped full-stack systems, clean APIs & resume metrics.',
    tag: 'Structured · 220 words',
    tone: 'obsidian',
    fieldType: 'cover_letter',
    promptQuestion: 'Write a concise engineering-focused cover letter emphasizing verified software projects, backend/frontend tech stack, and readiness to deliver.',
    Icon: Terminal,
  },
  {
    id: 'tpl-fresher-track',
    title: 'Fresher & Internship Fast-Track',
    subtitle: 'Tailored for 2026/2027/2028 grads highlighting CS core & internship agility.',
    tag: 'Fresher · Quick Ramp',
    tone: 'indigo',
    fieldType: 'why_hire',
    promptQuestion: 'Explain why I am a strong fresher/intern hire grounded strictly in my B.Tech Computer Science academics, internship execution, and technical stack.',
    Icon: Rocket,
  },
  {
    id: 'tpl-founder-note',
    title: 'Concise Builder Self-Intro',
    subtitle: 'Punchy "Tell me about yourself" narrative for high-growth teams.',
    tag: 'Crisp · 120 words',
    tone: 'steel',
    fieldType: 'tell_about_yourself',
    promptQuestion: 'Draft a sharp 120-word "Tell me about yourself" narrative connecting my education, real projects, and hands-on engineering work.',
    Icon: FileText,
  },
  {
    id: 'tpl-hiring-followup',
    title: 'Recruiter & Hiring Follow-Up',
    subtitle: 'Polite post-application email referencing role fit and live portfolio.',
    tag: 'Outreach Email',
    tone: 'frost',
    fieldType: 'custom',
    promptQuestion: 'Write a brief, polite post-application follow-up note to the hiring manager reiterating interest, relevant skills from my resume, and availability for interviews.',
    Icon: Mail,
  },
];

export default function AssistantPage() {
  const { data: jobsData } = useQuery({
    queryKey: ['assistant-jobs'],
    queryFn: () => api.get<{ items: Job[] }>('/jobs?limit=30'),
  });

  const [jobId, setJobId] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('tpl-sde-impact');
  const [fieldType, setFieldType] = useState<'cover_letter' | 'why_hire' | 'tell_about_yourself' | 'custom'>('cover_letter');
  const [question, setQuestion] = useState('');
  const [output, setOutput] = useState('');
  const [mode, setMode] = useState('');
  const [loading, setLoading] = useState(false);

  const applyTemplate = (tpl: DraftTemplate) => {
    setSelectedTemplateId(tpl.id);
    setFieldType(tpl.fieldType);
    setQuestion(tpl.fieldType === 'custom' ? tpl.promptQuestion : '');
    toast.success(`Loaded "${tpl.title}" template`);
  };

  const handleGenerate = async () => {
    const selectedId = jobId || jobsData?.items?.[0]?._id;
    if (!selectedId) {
      toast.error('No job available to tailor against.');
      return;
    }
    setLoading(true);
    try {
      const tpl = TEMPLATES.find((t) => t.id === selectedTemplateId);
      const res = await api.post<{ answer: string; mode: string }>('/applications/assist', {
        jobId: selectedId,
        fieldType,
        question: question || tpl?.promptQuestion || '',
      });
      setOutput(res.answer);
      setMode(res.mode);
      toast.success('Draft generated strictly from your profile!');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const copyText = () => {
    navigator.clipboard.writeText(output);
    toast.success('Copied to clipboard');
  };

  const downloadDraft = () => {
    if (!output.trim()) return;
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jobpilot-${fieldType}-draft.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Downloaded .txt draft');
  };

  const wordCount = output.trim() ? output.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-3">
            <SapphireIconOrb className="h-10 w-10" tone="indigo">
              <Bot className="h-5 w-5" />
            </SapphireIconOrb>
            <span>Templates & Cover Letter Studio</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick a Liquid Glass template card and tailor cover letters or answers strictly from your verified resume.
          </p>
        </div>
      </div>

      {/* Curated Sapphire Liquid Glass Templates Gallery */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {TEMPLATES.map((tpl) => {
          const active = selectedTemplateId === tpl.id;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className={`glass-card-3d text-left rounded-[24px] p-4 transition-all ${
                active
                  ? 'ring-2 ring-primary/60 border-primary/50 shadow-lg dark:ring-teal-300/60 dark:border-teal-300/45'
                  : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <SapphireIconOrb className="h-10 w-10" tone={tpl.tone}>
                  <tpl.Icon className="h-4 w-4" />
                </SapphireIconOrb>
                <Badge variant={active ? 'default' : 'secondary'} className="text-[10px]">
                  {active ? (
                    <span className="inline-flex items-center gap-1">
                      <Check className="h-3 w-3" /> Selected
                    </span>
                  ) : (
                    tpl.tag
                  )}
                </Badge>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-foreground">{tpl.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{tpl.subtitle}</p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Configure Role & Personalization</CardTitle>
            <CardDescription>Select a target job from your discovered pipeline and customize prompt focus.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Target Job</Label>
              <Select value={jobId} onChange={(e) => setJobId(e.target.value)}>
                {(jobsData?.items || []).map((j) => (
                  <option key={j._id} value={j._id}>
                    {j.title} — {j.company}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Draft Format</Label>
              <Select value={fieldType} onChange={(e) => setFieldType(e.target.value as any)}>
                <option value="cover_letter">Cover Letter</option>
                <option value="why_hire">Why should we hire you?</option>
                <option value="tell_about_yourself">Tell me about yourself</option>
                <option value="custom">Custom Application Question</option>
              </Select>
            </div>
            {fieldType === 'custom' && (
              <div className="space-y-1.5">
                <Label>Custom Prompt or Follow-Up Focus</Label>
                <Input
                  placeholder="e.g. Describe a challenging system you built..."
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                />
              </div>
            )}
            <Button className="w-full" size="lg" onClick={handleGenerate} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Generate Truthful Draft
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Styled Document Preview</CardTitle>
              <CardDescription>Edit before copying or downloading for your application.</CardDescription>
            </div>
            <div className="flex items-center gap-1.5">
              {wordCount > 0 && <Badge variant="outline">{wordCount} words</Badge>}
              {mode && <Badge variant="violet">{mode}</Badge>}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              rows={12}
              placeholder="Choose a template card above and click Generate Truthful Draft..."
              value={output}
              onChange={(e) => setOutput(e.target.value)}
            />
            {output && (
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" size="sm" onClick={downloadDraft}>
                  <Download className="h-4 w-4" /> Export .TXT
                </Button>
                <Button size="sm" onClick={copyText}>
                  <Copy className="h-4 w-4" /> Copy Answer
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
