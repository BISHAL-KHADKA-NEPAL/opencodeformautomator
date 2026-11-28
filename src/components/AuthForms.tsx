import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { planName } from '../lib/plans';
import { Loader2, Eye, EyeOff, Mail, Lock, User, AlertCircle, CheckCircle2, Github, Chrome } from 'lucide-react';

interface AuthFormProps {
  mode: 'signin' | 'signup' | 'reset' | 'profile';
  onSwitchMode: (mode: 'signin' | 'signup' | 'reset') => void;
}

export function AuthForm({ mode, onSwitchMode }: AuthFormProps) {
  const { signUp, signIn, signInWithOAuth, signOut, resetPassword, updatePassword, user, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsLoading(true);

    try {
      let result: { error: any } = { error: null };

      if (mode === 'signin') {
        result = await signIn(email, password);
      } else if (mode === 'signup') {
        if (password !== confirmPassword) {
          setError('Passwords do not match');
          setIsLoading(false);
          return;
        }
        if (password.length < 8) {
          setError('Password must be at least 8 characters');
          setIsLoading(false);
          return;
        }
        result = await signUp(email, password, fullName);
        if (!result.error) {
          setSuccess('Account created! Please check your email to verify.');
        }
      } else if (mode === 'reset') {
        result = await resetPassword(email);
        if (!result.error) {
          setSuccess('Password reset email sent! Check your inbox.');
        }
      }

      if (result.error) {
        setError(result.error.message);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOAuthSignIn = async (provider: 'google' | 'github' | 'azure') => {
    setError(null);
    setIsLoading(true);
    const { error } = await signInWithOAuth(provider);
    if (error) setError(error.message);
    setIsLoading(false);
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setIsLoading(true);
    const { error } = await updatePassword(password);
    if (error) {
      setError(error.message);
    } else {
      setSuccess('Password updated successfully!');
      setPassword('');
      setConfirmPassword('');
    }
    setIsLoading(false);
  };

  // Only show logged-in view if explicitly in 'profile' mode or similar
  // When user explicitly opens signin/signup/reset modal, always show the form
  const showLoggedInView = user && mode === 'profile';

  if (showLoggedInView) {
    return (
      <div className="bg-white border border-[#e3e3e3] rounded-xl p-6 max-w-md w-full mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-16 h-16 bg-gradient-to-br from-[#2b3cff] to-[#6c5ce7] rounded-full flex items-center justify-center text-white font-bold text-xl">
            {user.user_metadata?.full_name?.[0] || user.email?.[0]?.toUpperCase() || 'U'}
          </div>
          <div>
            <h3 className="text-lg font-semibold text-[#111]">{user.user_metadata?.full_name || 'User'}</h3>
            <p className="text-sm text-[#888]">{user.email}</p>
          </div>
        </div>
        <div className="space-y-3">
          <button
            onClick={() => onSwitchMode('reset')}
            className="w-full px-4 py-2 text-sm font-medium text-[#2b3cff] hover:text-[#1a2bd4] transition-colors"
          >
            Change Password
          </button>
          <button
            onClick={async () => {
              const { error } = await signOut();
              if (error) setError(error.message);
            }}
            disabled={isLoading || loading}
            className="w-full px-4 py-2 text-sm font-medium text-[#dc2626] hover:text-[#b91c1c] transition-colors"
          >
            {isLoading || loading ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
        {error && <div className="mt-4 p-3 bg-[#fef2f2] border border-[#fecaca] text-[#dc2626] rounded-lg text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</div>}
        {success && <div className="mt-4 p-3 bg-[#f0fdf4] border border-[#bbf7d0] text-[#16a34a] rounded-lg text-sm flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{success}</div>}
      </div>
    );
  }

  if (mode === 'reset') {
    return (
      <form onSubmit={handleSubmit} className="bg-white border border-[#e3e3e3] rounded-xl p-6 max-w-md w-full mx-auto space-y-4">
        <div className="text-center mb-4">
          <h2 className="text-xl font-semibold text-[#111]">Reset Password</h2>
          <p className="text-sm text-[#888] mt-1">Enter your email to receive a reset link</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-[#111] mb-1">Email</label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#888]" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              className="w-full pl-10 pr-4 py-2.5 border border-[#e3e3e3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2b3cff] focus:border-transparent text-[#111] placeholder-[#aaa]"
            />
          </div>
        </div>

        {error && <div className="p-3 bg-[#fef2f2] border border-[#fecaca] text-[#dc2626] rounded-lg text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</div>}
        {success && <div className="p-3 bg-[#f0fdf4] border border-[#bbf7d0] text-[#16a34a] rounded-lg text-sm flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{success}</div>}

        <button
          type="submit"
          disabled={isLoading || loading || !email}
          className="w-full py-2.5 bg-[#2b3cff] text-white font-medium rounded-lg hover:bg-[#1a2bd4] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          {isLoading || loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Send Reset Link'}
        </button>

        <p className="text-center text-sm text-[#888]">
          <button
            type="button"
            onClick={() => onSwitchMode('signin')}
            className="text-[#2b3cff] hover:underline"
          >
            Back to Sign In
          </button>
        </p>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white border border-[#e3e3e3] rounded-xl p-6 max-w-md w-full mx-auto space-y-4">
      <div className="text-center mb-4">
        <h2 className="text-xl font-semibold text-[#111]">
          {mode === 'signin' ? 'Welcome Back' : 'Create Account'}
        </h2>
        <p className="text-sm text-[#888] mt-1">
          {mode === 'signin' ? 'Sign in to continue' : 'Start generating form responses'}
        </p>
      </div>

      {/* OAuth Buttons */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <button
          type="button"
          onClick={() => handleOAuthSignIn('google')}
          disabled={isLoading || loading}
          className="px-4 py-2.5 border border-[#e3e3e3] rounded-lg text-sm font-medium text-[#111] hover:bg-[#f7f7f5] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Chrome className="w-4 h-4" />
          Google
        </button>
        <button
          type="button"
          onClick={() => handleOAuthSignIn('github')}
          disabled={isLoading || loading}
          className="px-4 py-2.5 border border-[#e3e3e3] rounded-lg text-sm font-medium text-[#111] hover:bg-[#f7f7f5] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Github className="w-4 h-4" />
          GitHub
        </button>
      </div>

      <div className="relative mb-4">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-[#e3e3e3]" />
        </div>
        <div className="relative flex justify-center text-sm">
          <span className="px-2 bg-white text-[#888]">Or continue with email</span>
        </div>
      </div>

      {mode === 'signup' && (
        <div>
          <label className="block text-sm font-medium text-[#111] mb-1">Full Name</label>
          <div className="relative">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#888]" />
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="John Doe"
              className="w-full pl-10 pr-4 py-2.5 border border-[#e3e3e3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2b3cff] focus:border-transparent text-[#111] placeholder-[#aaa]"
            />
          </div>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-[#111] mb-1">Email</label>
        <div className="relative">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#888]" />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
            className="w-full pl-10 pr-4 py-2.5 border border-[#e3e3e3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2b3cff] focus:border-transparent text-[#111] placeholder-[#aaa]"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-[#111] mb-1">Password</label>
        <div className="relative">
          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#888]" />
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            minLength={8}
            className="w-full pl-10 pr-12 py-2.5 border border-[#e3e3e3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2b3cff] focus:border-transparent text-[#111] placeholder-[#aaa]"
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#888] hover:text-[#111]"
          >
            {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>
        {mode === 'signup' && <p className="mt-1 text-xs text-[#888]">Must be at least 8 characters</p>}
      </div>

      {mode === 'signup' && (
        <div>
          <label className="block text-sm font-medium text-[#111] mb-1">Confirm Password</label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#888]" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              required
              className="w-full pl-10 pr-4 py-2.5 border border-[#e3e3e3] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2b3cff] focus:border-transparent text-[#111] placeholder-[#aaa]"
            />
          </div>
        </div>
      )}

      {error && <div className="p-3 bg-[#fef2f2] border border-[#fecaca] text-[#dc2626] rounded-lg text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</div>}
      {success && <div className="p-3 bg-[#f0fdf4] border border-[#bbf7d0] text-[#16a34a] rounded-lg text-sm flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{success}</div>}

      <button
        type="submit"
        disabled={isLoading || loading || !email || !password || (mode === 'signup' && !confirmPassword)}
        className="w-full py-2.5 bg-[#2b3cff] text-white font-medium rounded-lg hover:bg-[#1a2bd4] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
      >
        {isLoading || loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (mode === 'signin' ? 'Sign In' : 'Create Account')}
      </button>

      <p className="text-center text-sm text-[#888]">
        {mode === 'signin' ? (
          <>
            Don't have an account?{' '}
            <button type="button" onClick={() => onSwitchMode('signup')} className="text-[#2b3cff] hover:underline font-medium">Sign Up</button>
            {' | '}
            <button type="button" onClick={() => onSwitchMode('reset')} className="text-[#2b3cff] hover:underline font-medium">Forgot Password?</button>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <button type="button" onClick={() => onSwitchMode('signin')} className="text-[#2b3cff] hover:underline font-medium">Sign In</button>
          </>
        )}
      </p>
    </form>
  );
}

// User Profile Dropdown Component
interface UserMenuProps {
  onProfileClick?: () => void;
  onSignInClick?: () => void;
}

export function UserMenu({ onProfileClick, onSignInClick }: UserMenuProps) {
  const { user, profile, quota, signOut } = useAuth();
  const [open, setOpen] = useState(false);

  // Show sign-in button when not authenticated
  if (!user) {
    return (
      <button
        onClick={onSignInClick}
        className="px-4 py-2 bg-[#2b3cff] text-white text-sm font-medium rounded-lg hover:bg-[#1a2bd4] transition-colors flex items-center gap-2"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
        </svg>
        Sign In
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-[#f7f7f5] transition-colors"
        aria-label="User menu"
      >
        <div className="w-8 h-8 bg-gradient-to-br from-[#2b3cff] to-[#6c5ce7] rounded-full flex items-center justify-center text-white font-bold text-sm">
          {user.user_metadata?.full_name?.[0] || user.email?.[0]?.toUpperCase() || 'U'}
        </div>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-2 z-50 w-56 bg-white border border-[#e3e3e3] rounded-xl shadow-lg py-2">
            <div className="px-4 py-3 border-b border-[#e3e3e3]">
              <p className="font-medium text-[#111] text-sm">{user.user_metadata?.full_name || 'User'}</p>
              <p className="text-xs text-[#888] truncate">{user.email}</p>
              {profile && (
                <>
                  <span className={`inline-block mt-1 px-2 py-0.5 text-xs font-medium rounded-full ${
                    quota.plan === 'pro'
                      ? 'bg-[#dbeafe] text-[#2563eb]'
                      : quota.plan === 'standard'
                      ? 'bg-[#f3e8ff] text-[#9333ea]'
                      : 'bg-[#f3f4f6] text-[#6b7280]'
                  }`}>
                    {planName(quota.plan).toUpperCase()}
                  </span>
                  <p className="text-[11px] text-[#888] mt-1.5">
                    {quota.unlimited
                      ? 'Unlimited submissions'
                      : `${quota.remaining ?? 0} of ${quota.limit} requests left today`}
                  </p>
                </>
              )}
            </div>
            
            <button
              onClick={() => { setOpen(false); onProfileClick?.(); }}
              className="w-full px-4 py-2 text-left text-sm text-[#111] hover:bg-[#f7f7f5] flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
              Profile
            </button>
            
            <button
              onClick={() => { setOpen(false); window.location.href = '/dashboard'; }}
              className="w-full px-4 py-2 text-left text-sm text-[#111] hover:bg-[#f7f7f5] flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg>
              Dashboard
            </button>
            
            <hr className="my-2 border-[#e3e3e3]" />
            
            <button
              onClick={async () => { await signOut(); setOpen(false); }}
              className="w-full px-4 py-2 text-left text-sm text-[#dc2626] hover:bg-[#fef2f2] flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
              Sign Out
            </button>
          </div>
        </>
      )}
    </div>
  );
}