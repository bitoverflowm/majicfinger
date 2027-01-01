'use client'

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useUser, mutateUser } from '@/lib/hooks';
import { Magic } from 'magic-sdk';
import { useRouter } from 'next/navigation';
import { useMyStateV2 } from '@/context/stateContextV2';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Progress } from '../ui/progress';
import {
  DEV_LOGIN_BYPASS_EMAIL,
  DEV_LOGIN_BYPASS_NAME,
  isDevMagicLinkBypassEmail,
} from '@/lib/devLoginBypass';
import { handleLoginJourney } from '@/lib/analytics/journeyClient';
import { WORKSPACE_ENTRY_PATH } from '@/lib/workspaceEntry';

const isDev = process.env.NODE_ENV !== 'production';

const Login = ({ fromHome, redirectTo }) => {
  const router = useRouter();
  const contextStateV2 = useMyStateV2();
  const setViewing = contextStateV2?.setViewing;
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const afterLoginPath = typeof redirectTo === 'string' && redirectTo.startsWith('/') ? redirectTo : '';

  // Dev: pre-fill main bypass user (magic link skipped) for local sign-in.
  useEffect(() => {
    if (isDev) {
      setEmail(DEV_LOGIN_BYPASS_EMAIL);
      setName(DEV_LOGIN_BYPASS_NAME);
    }
  }, []);
  const [progress, setProgress] = useState(0);
  const user = useUser();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setProgress(0);
    const timer = setInterval(() => setProgress((prev) => Math.min(prev + 10, 90)), 3000);
    const body = { email, name, signupSource: fromHome ? 'homepage signup' : 'login page' };
    const isDevBypass = process.env.NODE_ENV !== 'production' && isDevMagicLinkBypassEmail(email);
    if (isDevBypass) body.devBypass = true;

    let res;
    if (isDevBypass) {
      res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } else {
      const magic = new Magic(process.env.NEXT_PUBLIC_MAGIC_PUBLISHABLE_KEY);
      const didToken = await magic.auth.loginWithMagicLink({ email });
      res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + didToken },
        body: JSON.stringify(body),
      });
    }
    if (res.status === 200) {
      const data = await res.json().catch(() => ({}));
      handleLoginJourney(data, {
        email,
        name,
        signupSource: fromHome ? 'homepage signup' : 'login page',
        method: isDevBypass ? 'dev bypass' : 'magic link',
      });
      mutateUser();
      setLoading(false);
      clearInterval(timer);
      setProgress(100);
      if (afterLoginPath) {
        router.replace(afterLoginPath);
        return;
      }
      if (fromHome) {
        router.replace(WORKSPACE_ENTRY_PATH);
        return;
      }
    } else {
      console.error('Magic Login Failed', await res.text());
      alert('There was an issue with login. Please message @misterrpink1 on Twitter.');
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh w-full flex-1 flex-col items-center justify-center md:grid lg:max-w-none lg:grid-cols-2 lg:px-0">
      <div className="relative hidden h-full min-h-screen flex-col p-10 text-white lg:flex dark:border-r">
        <div className="absolute inset-0 bg-black" />
        <Link
          href="/"
          aria-label="Lychee home"
          className="relative z-20 flex w-fit items-center text-lg font-medium transition-opacity hover:opacity-80"
        >
          <img src="/fruit.png" alt="" className="mr-2 h-8 w-6 brightness-0 invert" />
          <span className="text-white">Lychee</span>
        </Link>
        <div className="relative z-20 mt-auto">
          <blockquote className="leading-normal text-balance text-white/90">
            &ldquo;Discover something great.&rdquo;
          </blockquote>
        </div>
      </div>
      <div className="flex flex-col items-center justify-center p-8 lg:p-8">
        <div className="mx-auto flex w-full flex-col justify-center gap-6 sm:w-[350px]">
          <div className="flex flex-col gap-2 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
            <p className="text-sm text-muted-foreground">Enter your email below to receive a magic link</p>
          </div>
          {loading ? (
            <Progress value={progress} className="w-full" />
          ) : user ? (
            <div className="space-y-4 rounded-lg border p-4">
              <p className="text-sm">Welcome, {user.email}</p>
              <Button
                onClick={() => {
                  if (afterLoginPath) return router.push(afterLoginPath);
                  if (fromHome) return router.push(WORKSPACE_ENTRY_PATH);
                  setViewing?.('dashboard');
                }}
                className="w-full"
              >
                {afterLoginPath ? 'Continue' : 'Go to dashboard'}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  type="text"
                  placeholder={isDev ? DEV_LOGIN_BYPASS_NAME : 'Your name'}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder={isDev ? DEV_LOGIN_BYPASS_EMAIL : 'name@example.com'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-10"
                />
              </div>
              <Button type="submit" className="w-full">
                Continue with Email
              </Button>
            </form>
          )}
          <p className="px-6 text-center text-xs text-muted-foreground">
            By continuing, you agree to our <Link href="/terms" className="underline hover:text-primary">Terms of Service</Link> and <Link href="/privacy" className="underline hover:text-primary">Privacy Policy</Link>.
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
