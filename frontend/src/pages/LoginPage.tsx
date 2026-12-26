import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2, ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { TiltCard } from '@/components/ui/TiltCard';
import { useAuth } from '@/context/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = await login(email, password);
      toast.success(`Welcome back, ${user.name}`);
      if (user.role === 'admin') navigate('/admin');
      else if (!user.onboardingCompleted) navigate('/onboarding', { state: location.state });
      else {
        const destination = (location.state as { returnTo?: string } | null)?.returnTo;
        navigate(destination?.startsWith('/jobs') ? destination : '/dashboard', { replace: true });
      }
    } catch (err: any) {
      toast.error(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="ambient-grid pointer-events-none fixed inset-0 -z-10 opacity-75" />
      <div className="mb-7 flex w-full max-w-md items-center justify-between">
        <Link to="/">
          <Logo size="md" />
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Home
        </Link>
      </div>

      <TiltCard maxTilt={4} className="glass-panel w-full max-w-md rounded-3xl p-7">
        <div className="mb-6">
          <h1 className="text-xl font-bold tracking-tight">Sign in to JobPilot AI</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Access your job matches, resume intelligence, and application tracker.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              required
              placeholder="you@college.edu.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link to="/forgot-password" className="text-xs text-primary hover:underline">
                Forgot password?
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              required
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign In
          </Button>
        </form>

        <div className="mt-5 rounded-2xl border border-dashed border-border bg-foreground/5 dark:bg-white/5 p-3 text-xs text-muted-foreground">
          <p className="font-semibold text-foreground">Local Dev Quick Credentials:</p>
          <p className="mt-1">Candidate: <code>candidate.demo@jobpilot.ai</code> / <code>DemoPass@2026</code></p>
          <p>Admin: <code>admin@jobpilot.ai</code> / <code>ChangeMeAdmin@2026</code></p>
        </div>

        <p className="mt-5 text-center text-sm text-muted-foreground">
          New to JobPilot AI?{' '}
            <Link to="/register" state={location.state} className="font-medium text-primary hover:underline">
            Create free account
          </Link>
        </p>
      </TiltCard>
    </div>
  );
}
