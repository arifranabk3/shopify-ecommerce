'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';

export default function LoginPage() {
  const router = useRouter();
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const endpoint = isRegister ? '/auth/register' : '/auth/login';
    const payload = isRegister ? { name, email, password } : { email, password };

    const res = await apiFetch<any>(endpoint, {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    setLoading(false);

    if (!res.success) {
      setError(res.error?.message || 'Authentication failed');
      return;
    }

    if (res.data?.token) {
      localStorage.setItem('elvora_token', res.data.token);
      localStorage.setItem('elvora_user', JSON.stringify(res.data.user));

      const orgs = res.data.organizations || (res.data.organization ? [res.data.organization] : []);
      if (orgs.length > 0) {
        localStorage.setItem('elvora_active_org', JSON.stringify(orgs[0]));
      }

      router.push('/dashboard');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md rounded-card border border-border/80 bg-surface p-8 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
        <div className="mb-6 text-center">
          <div className="inline-flex items-center space-x-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse"></span>
            <span>Elvora AI Commerce OS</span>
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-text">
            {isRegister ? 'Create Operator Account' : 'Welcome to Command Center'}
          </h1>
          <p className="mt-1 text-xs text-muted">
            {isRegister ? 'Start with high-assurance multi-store commerce operations' : 'Sign in to access your organization workspaces and fleets'}
          </p>
        </div>

        {error && (
          <div className="mb-5">
            <Alert variant="danger" title="Authentication Error">
              {error}
            </Alert>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegister && (
            <div>
              <label className="block text-xs font-medium text-text mb-1.5">Full Name</label>
              <Input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Sarah Connor"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-text mb-1.5">Email Address</label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="operator@elvora.ai"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-text">Password</label>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-[11px] text-muted hover:text-text"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            <Input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
            />
          </div>

          <Button
            type="submit"
            disabled={loading}
            loading={loading}
            className="w-full h-10 text-xs mt-2"
          >
            {isRegister ? 'Create Account' : 'Sign In to Workspace'}
          </Button>
        </form>

        <div className="mt-6 pt-5 border-t border-border/60 text-center text-xs text-muted">
          {isRegister ? (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => setIsRegister(false)}
                className="font-medium text-text underline hover:text-primary transition-colors"
              >
                Sign in
              </button>
            </>
          ) : (
            <>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => setIsRegister(true)}
                className="font-medium text-text underline hover:text-primary transition-colors"
              >
                Create one
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
