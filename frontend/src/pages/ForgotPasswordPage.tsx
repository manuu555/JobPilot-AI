import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { TiltCard } from '@/components/ui/TiltCard';
import { api } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [done, setDone] = useState(false);

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      toast.success(res.message);
      if (res.devResetToken) {
        setDevToken(res.devResetToken);
        setToken(res.devResetToken);
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const confirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword });
      toast.success('Password reset successfully.');
      setDone(true);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="ambient-grid pointer-events-none fixed inset-0 -z-10 opacity-75" />
      <Link to="/" className="mb-7">
        <Logo size="md" />
      </Link>
      <TiltCard maxTilt={4} className="glass-panel w-full max-w-md rounded-3xl p-7 space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Reset your password</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Request a reset token and choose a new password.
          </p>
        </div>
        {done ? (
          <div className="space-y-3 text-center">
            <p className="text-sm font-medium text-emerald-500">Your password has been updated.</p>
            <Button asChild className="w-full" size="lg">
              <Link to="/login">Return to Sign In</Link>
            </Button>
          </div>
        ) : !devToken ? (
          <form onSubmit={requestReset} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Registered Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Send Reset Instructions
            </Button>
          </form>
        ) : (
          <form onSubmit={confirmReset} className="space-y-4">
            <div className="rounded-2xl border border-amber-600/30 bg-amber-500/15 p-3 text-xs text-amber-900 dark:border-amber-300/35 dark:text-amber-100">
              Dev mode token pre-filled (configure SMTP for email delivery in production).
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="token">Reset Token</Label>
              <Input id="token" value={token} onChange={(e) => setToken(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">New Password</Label>
              <Input
                id="newPassword"
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </Button>
          </form>
        )}
        <p className="text-center text-xs text-muted-foreground">
          <Link to="/login" className="text-primary hover:underline">
            Back to Sign In
          </Link>
        </p>
      </TiltCard>
    </div>
  );
}
