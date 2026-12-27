import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { GraduationCap, Loader2, Sparkles, CheckSquare, Square } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/feedback';
import { InterviewsIcon } from '@/components/NavIcons';
import { formatLabel } from '@/lib/utils';

export default function InterviewsPage() {
  const qc = useQueryClient();
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('Software Engineer');
  const [skillsText, setSkillsText] = useState('React, TypeScript, Node.js, SQL');
  const [roundType, setRoundType] = useState('technical');
  const [generating, setGenerating] = useState(false);

  const { data } = useQuery({
    queryKey: ['interviews'],
    queryFn: () => api.get<{ interviews: any[] }>('/interviews'),
  });

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      await api.post('/interviews/generate', {
        company: company || 'Target Company',
        role,
        skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        roundType,
      });
      toast.success('Interview prep kit created!');
      qc.invalidateQueries({ queryKey: ['interviews'] });
      setCompany('');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const toggleCheck = async (iv: any, idx: number) => {
    const next = iv.checklist.map((c: any, i: number) => (i === idx ? { ...c, done: !c.done } : c));
    await api.patch(`/interviews/${iv._id}`, { checklist: next });
    qc.invalidateQueries({ queryKey: ['interviews'] });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3.5">
        <InterviewsIcon className="h-11 w-11" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Interview Preparation</h1>
          <p className="text-sm text-muted-foreground">
            Generate role-specific technical questions, HR answers, coding practice, and checklists.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Generate New Prep Kit</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
            <div className="space-y-1">
              <Label>Company</Label>
              <Input placeholder="e.g. Zoho" value={company} onChange={(e) => setCompany(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Role</Label>
              <Input value={role} onChange={(e) => setRole(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Focus Skills</Label>
              <Input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Round Type</Label>
              <Select value={roundType} onChange={(e) => setRoundType(e.target.value)}>
                <option value="online_assessment">Online Assessment</option>
                <option value="technical">Technical</option>
                <option value="hr">HR</option>
                <option value="managerial">Managerial</option>
                <option value="system_design">System Design</option>
              </Select>
            </div>
            <Button type="submit" disabled={generating}>
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Generate Kit
            </Button>
          </form>
        </CardContent>
      </Card>

      {!data?.interviews?.length ? (
        <EmptyState
          icon={<GraduationCap className="h-6 w-6" />}
          title="No interview prep kits yet"
          description="Create your first company-specific interview checklist and question bank above."
        />
      ) : (
        <div className="space-y-5">
          {data.interviews.map((iv) => (
            <Card key={iv._id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>{iv.company} — {iv.role}</CardTitle>
                    <CardDescription>{formatLabel(iv.roundType)} Round</CardDescription>
                  </div>
                  <Badge variant="violet">{iv.checklist.filter((c: any) => c.done).length}/{iv.checklist.length} Done</Badge>
                </div>
              </CardHeader>
              <CardContent className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Technical Practice
                    </h4>
                    <div className="space-y-2.5">
                      {iv.technicalQuestions.map((q: any, idx: number) => (
                        <div key={idx} className="rounded-lg border border-border p-3 text-xs">
                          <Badge variant="outline" className="mb-1.5">{q.topic}</Badge>
                          <p className="font-semibold text-foreground">{q.question}</p>
                          <p className="mt-1 text-muted-foreground">{q.sampleAnswer}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      HR Questions
                    </h4>
                    <div className="space-y-2">
                      {iv.hrQuestions.map((q: any, idx: number) => (
                        <div key={idx} className="rounded-lg bg-muted/40 p-3 text-xs">
                          <p className="font-semibold">{q.question}</p>
                          <p className="mt-1 text-muted-foreground">{q.sampleAnswer}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Coding Suggestions
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {iv.codingSuggestions.map((c: any, idx: number) => (
                        <Badge key={idx} variant="secondary">{c.title} · {c.difficulty}</Badge>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Preparation Checklist
                    </h4>
                    <div className="space-y-1.5">
                      {iv.checklist.map((item: any, idx: number) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleCheck(iv, idx)}
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-muted"
                        >
                          {item.done ? (
                            <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Square className="h-4 w-4 text-muted-foreground shrink-0" />
                          )}
                          <span className={item.done ? 'line-through text-muted-foreground' : ''}>
                            {item.item}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
