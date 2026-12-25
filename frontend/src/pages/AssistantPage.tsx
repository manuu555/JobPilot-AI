import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bot, Copy, Loader2, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import type { Job } from '@/types';

export default function AssistantPage() {
  const { data: jobsData } = useQuery({
    queryKey: ['assistant-jobs'],
    queryFn: () => api.get<{ items: Job[] }>('/jobs?limit=30'),
  });

  const [jobId, setJobId] = useState('');
  const [fieldType, setFieldType] = useState<'cover_letter' | 'why_hire' | 'tell_about_yourself' | 'custom'>('cover_letter');
  const [question, setQuestion] = useState('');
  const [output, setOutput] = useState('');
  const [mode, setMode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleGenerate = async () => {
    const selectedId = jobId || jobsData?.items?.[0]?._id;
    if (!selectedId) {
      toast.error('No job available to tailor against.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post<{ answer: string; mode: string }>('/applications/assist', {
        jobId: selectedId,
        fieldType,
        question,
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Bot className="h-6 w-6 text-primary" /> AI Application Assistant
        </h1>
        <p className="text-sm text-muted-foreground">
          Generate truthful, editable cover letters and role-specific answers grounded only in your real profile.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Configure Draft</CardTitle>
            <CardDescription>Select a target job and question type.</CardDescription>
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
              <Label>Answer Type</Label>
              <Select value={fieldType} onChange={(e) => setFieldType(e.target.value as any)}>
                <option value="cover_letter">Cover Letter</option>
                <option value="why_hire">Why should we hire you?</option>
                <option value="tell_about_yourself">Tell me about yourself</option>
                <option value="custom">Custom Application Question</option>
              </Select>
            </div>
            {fieldType === 'custom' && (
              <div className="space-y-1.5">
                <Label>Exact Question</Label>
                <Input
                  placeholder="e.g. Describe a challenging bug you fixed..."
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                />
              </div>
            )}
            <Button className="w-full" onClick={handleGenerate} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Generate Truthful Draft
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Editable Draft</CardTitle>
              <CardDescription>Review and personalize before pasting into any application.</CardDescription>
            </div>
            {mode && <Badge variant="violet">{mode}</Badge>}
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              rows={12}
              placeholder="Your generated answer will appear here..."
              value={output}
              onChange={(e) => setOutput(e.target.value)}
            />
            {output && (
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={copyText}>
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
