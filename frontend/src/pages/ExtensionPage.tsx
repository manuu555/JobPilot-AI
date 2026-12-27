import React from 'react';
import { toast } from 'sonner';
import { Puzzle, Copy, ShieldCheck, CheckCircle2, FileUp, Sparkles, MailCheck } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getStoredToken } from '@/lib/api';

export default function ExtensionPage() {
  const token = getStoredToken() || '';

  const copyToken = () => {
    navigator.clipboard.writeText(token);
    toast.success('Session token copied! Paste it into Extension Options.');
  };

  const copyApiUrl = () => {
    navigator.clipboard.writeText('http://localhost:5000/api');
    toast.success('API URL copied.');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Puzzle className="h-6 w-6 text-primary" /> Chrome Extension v2.1 (Auto-Apply Queue)
          </h1>
          <p className="text-sm text-muted-foreground">
            Automatically fills inputs, cover letters, dropdowns, attaches your resume PDF/DOCX, and syncs real confirmations back to JobPilot AI.
          </p>
        </div>
        <Badge variant="success">Manifest V3</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>What Runs Automatically on Every Supported Form</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 text-xs text-muted-foreground">
          <div className="glass-pill flex items-start gap-2.5 rounded-xl p-3">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <p className="font-semibold text-foreground">Auto-Fill on Page Load</p>
              <p className="mt-0.5">Name, email, phone, location, LinkedIn, GitHub, portfolio, college, degree, batch, CGPA, cover letter &amp; dropdowns fill automatically.</p>
            </div>
          </div>
          <div className="glass-pill flex items-start gap-2.5 rounded-xl p-3">
            <FileUp className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <p className="font-semibold text-foreground">Auto-Attach Resume PDF/DOCX</p>
              <p className="mt-0.5">Fetches your decrypted primary resume from JobPilot AI and attaches it directly to the form's file input.</p>
            </div>
          </div>
          <div className="glass-pill flex items-start gap-2.5 rounded-xl p-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <p className="font-semibold text-foreground">Auto-Generate Application Answers</p>
              <p className="mt-0.5">Open-ended questions ("Why join?", "Describe a project", "Skills") are drafted automatically from your real profile &amp; filled in. Legal/demographic questions stay amber for you.</p>
            </div>
          </div>
          <div className="glass-pill flex items-start gap-2.5 rounded-xl p-3">
            <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <p className="font-semibold text-foreground">Auto-Confirm Sync</p>
              <p className="mt-0.5">Detects real "Thank you for applying" receipt pages and automatically marks the application Applied in JobPilot.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Install Locally in Chrome (Takes 30 Seconds)</CardTitle>
          <CardDescription>Package folder: <code>browser-extension/</code></CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
            <li>Open <code>chrome://extensions</code> in Chrome, Edge, or Brave.</li>
            <li>Toggle <strong>Developer mode</strong> ON (top right).</li>
            <li>Click <strong>Load unpacked</strong> and select the <code>browser-extension/</code> folder.</li>
            <li>Click the extension icon → <strong>Configure API &amp; Token →</strong>, paste the API URL &amp; Session Token below, keep <strong>Auto-Fill &amp; Attach Resume on Page Load</strong> checked, and click <strong>Save Connection</strong>.</li>
            <li>Click the extension icon → toggle <strong>Permitted Auto-Submit (Opt-In)</strong> ON, and click <strong>Start Auto-Apply Queue</strong> — it opens your prepared jobs one-by-one, fills fields + exact Gemini resume answers, attaches your PDF, submits when blocker-free, and auto-advances on confirmation!</li>
          </ol>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button size="sm" onClick={copyToken}>
              <Copy className="h-4 w-4" /> Copy Session Token
            </Button>
            <Button variant="outline" size="sm" onClick={copyApiUrl}>
              <Copy className="h-4 w-4" /> Copy API URL
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Supported Live Employer Domains</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-1.5 text-xs">
          {[
            'job-boards.greenhouse.io',
            'job-boards.eu.greenhouse.io',
            'boards.greenhouse.io',
            'jobs.lever.co',
            'jobs.ashbyhq.com',
            'jobs.smartrecruiters.com',
            'mongodb.com',
            'stripe.com',
            'okta.com',
            'databricks.com',
            'rubrik.com',
            'gitlab.com',
            'razorpay.com',
            'jobs.zscaler.com',
            'careers.twilio.com',
            'jobs.elastic.co',
            'careers.airbnb.com',
            'coinbase.com',
            'careers.datadoghq.com',
          ].map((host) => (
            <span key={host} className="glass-pill rounded-full px-2.5 py-1 font-mono text-[11px] text-primary dark:text-teal-200">
              {host}
            </span>
          ))}
        </CardContent>
      </Card>

      <div className="glass-panel rounded-2xl p-4 text-xs text-muted-foreground space-y-1.5">
        <p className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-primary" /> Never stores third-party job portal passwords.</p>
        <p className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-primary" /> Never bypasses CAPTCHAs or fabricates unknown answers.</p>
      </div>
    </div>
  );
}
