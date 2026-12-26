import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2, ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { TiltCard } from '@/components/ui/TiltCard';
import { useAuth } from '@/context/AuthContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [graduationYear, setGraduationYear] = useState(2026);
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentAccepted) {
      toast.error('Please accept the data processing consent to continue.');
      return;
    }
    setLoading(true);
    try {
      await register({ name, email, password, graduationYear, consentAccepted });
      toast.success('Account created! Let us set up your profile.');
      navigate('/onboarding', { state: location.state });
    } catch (err: any) {
      toast.error(err.message || 'Registration failed');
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
          <h1 className="text-xl font-bold tracking-tight">Create your JobPilot AI account</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Find Jobs • Prepare Smart • Get Hired
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Full Name</Label>
            <Input
              id="name"
              required
              placeholder="e.g. Kavya Subramanian"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email Address</Label>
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
            <Label htmlFor="batch">Graduation Batch</Label>
            <Select
              id="batch"
              value={graduationYear}
              onChange={(e) => setGraduationYear(Number(e.target.value))}
            >
              {[2025, 2026, 2027, 2028, 2029].map((y) => (
                <option key={y} value={y}>
                  {y} Batch
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password (min 8 characters)</Label>
            <Input
              id="password"
              type="password"
              required
              minLength={8}
              placeholder="Create a strong password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <label className="flex items-start gap-2.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 rounded border-input accent-primary"
            />
            <span>
              I consent to JobPilot AI storing my profile and uploaded resume securely for job
              matching and application assistance. I can delete my account anytime.
            </span>
          </label>
          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Free Account
          </Button>
        </form>

        <p className="mt-5 text-center text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </TiltCard>
    </div>
  );
}
