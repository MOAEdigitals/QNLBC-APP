import { PasswordVisibilityIcon, LoadingIcon as Loader2 } from './AnimatedIcons';
import React, { useRef, useState } from 'react';
import type { UserAccount } from '../types';
import { isSupabaseConfigured } from '../supabase';
import { signInWithUsername } from '../services/accountAccess';
import { Lock, AlertCircle, ArrowRight, User } from 'lucide-react';
import { ChurchLogo } from './ChurchLogo';

interface AuthScreenProps {
  onSignInSuccess: (user: UserAccount) => void | Promise<void>;
  notice?: string;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSignInSuccess, notice }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [useCode, setUseCode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    setErrorMsg('');
    const handle = username.trim().toLowerCase();
    const code = accessCode.trim().toLowerCase();
    if (!handle || !password) {
      setErrorMsg('Enter your username and password.');
      return;
    }
    if (useCode && !/^[a-f0-9]{48}$/.test(code)) {
      setErrorMsg('Paste the full setup or reset code from your church administrator.');
      return;
    }
    if (!isSupabaseConfigured()) {
      setErrorMsg('Sign-in is unavailable because the app is not configured.');
      return;
    }
    submitting.current = true;
    setIsSubmitting(true);
    try {
      const profile = await signInWithUsername(handle, password, useCode ? code : undefined);
      setPassword('');
      setAccessCode('');
      await onSignInSuccess(profile);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Sign-in could not be completed.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8 transition-colors">
      <div className="sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="auth-brand flex flex-col items-center text-center">
          <div className="auth-logo size-[72px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 shadow-sm flex items-center justify-center mb-4 overflow-hidden">
            <ChurchLogo className="w-full h-full object-contain" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            New Life Baptist Church
          </h2>
          <p className="auth-tagline mt-1 font-medium text-slate-600 dark:text-slate-400">
            Reach the Lost · Teach the Brethren · Preach Christ to all
          </p>
        </div>
      </div>

      <div className="auth-form-section mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="auth-card bg-white dark:bg-slate-900 py-8 px-6 sm:px-10 shadow-sm border border-slate-200 dark:border-slate-800 rounded-2xl">
          <form className="space-y-4" autoComplete="off" onSubmit={handleSubmit}>
            {(errorMsg || notice) && (
              <div role="alert" className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs flex items-start space-x-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg || notice}</span>
              </div>
            )}

            <div>
              <label htmlFor="sign-in-username" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Username
              </label>
              <div className="relative rounded-xl shadow-2xs">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="h-4 w-4" />
                </div>
                <input
                  id="sign-in-username"
                  type="text"
                  required
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  data-form-type="other"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  autoCapitalize="none"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  className="block w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                />
              </div>
            </div>

            {useCode && <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Setup or reset code
              <input type="text" value={accessCode} onChange={event => setAccessCode(event.target.value)} spellCheck={false}
                autoCorrect="off" autoCapitalize="none" autoComplete="off" required maxLength={50} disabled={isSubmitting}
                className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-transparent px-3 text-base dark:border-slate-700" />
            </label>}

            <div>
              <label htmlFor="sign-in-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {useCode ? 'New password' : 'Password'}
              </label>
              <div className="relative rounded-xl shadow-2xs">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  id="sign-in-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={useCode ? 'new-password' : 'off'}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  data-form-type="other"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={useCode ? 'At least 10 characters' : 'Enter password'}
                  className="block w-full pl-9 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <PasswordVisibilityIcon active={showPassword} className="h-4 w-4" />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 flex items-center justify-center py-2.5 px-4 border border-transparent rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 shadow-sm transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {useCode ? 'Saving password…' : 'Signing in…'}
                </>
              ) : (
                <>
                  <span>{useCode ? 'Set password and sign in' : 'Sign in'}</span>
                  <ArrowRight className="w-4 h-4 ml-1.5" />
                </>
              )}
            </button>
            <button type="button" className="min-h-11 w-full text-sm font-medium text-emerald-700 dark:text-emerald-300"
              disabled={isSubmitting} onClick={() => { setUseCode(value => !value); setPassword(''); setAccessCode(''); setShowPassword(false); setErrorMsg(''); }}>
              {useCode ? 'Use an existing password' : 'Use a setup or reset code'}
            </button>
            {useCode && <p className="text-xs text-slate-600 dark:text-slate-400">Ask a church administrator for a new code if yours has expired.</p>}
          </form>

          <div className="auth-footer mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-center">
            <p className="auth-footer-copy text-slate-500 dark:text-slate-400">
              Church ministry portal for Quezon New Life Baptist Church.
            </p>
            <a href="./privacy.html" className="mt-2 inline-flex min-h-11 items-center text-sm underline">Privacy and account requests</a>
          </div>
        </div>
      </div>
    </div>
  );
};
