import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Gauge,
  KeyRound,
  Loader2,
  LogOut,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthForm } from '../components/AuthForms';
import { RedeemCodeForm } from '../components/Pricing';
import { PLANS, formatDate, limitText, planName } from '../lib/plans';

function ProgressBar({ used, limit }: { used: number; limit: number | null }) {
  if (limit === null) {
    return (
      <div className="w-full h-2.5 bg-[#e3e3e3] overflow-hidden">
        <div className="h-full w-full bg-gradient-to-r from-[#2b3cff] to-[#6c5ce7]" />
      </div>
    );
  }
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  const tone = pct >= 100 ? 'bg-[#dc2626]' : pct >= 80 ? 'bg-[#f59e0b]' : 'bg-[#2b3cff]';
  return (
    <div className="w-full h-2.5 bg-[#e3e3e3] overflow-hidden">
      <div className={`h-full ${tone} transition-all duration-500`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function DashboardPage() {
  const { user, profile, loading, quota, refreshQuota, signOut } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');

  useEffect(() => {
    if (user) refreshQuota();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f2f2f0] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#2b3cff]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f2f2f0] flex items-center justify-center p-5">
        <div className="bg-white border border-[#cfcfcf] border-t-[3px] border-t-[var(--blue)] p-6 w-full max-w-md shadow-2xl">
          <div className="flex items-center gap-2 mb-5">
            <Gauge className="w-5 h-5 text-[#2b3cff]" />
            <h1 className="text-lg font-medium text-[#111]">Your dashboard</h1>
          </div>
          <p className="text-xs text-[#666] mb-5">
            Sign in to see how many submissions you have left today.
          </p>
          <AuthForm mode={mode} onSwitchMode={setMode} />
          <a href="/" className="mt-5 inline-flex items-center gap-1.5 text-xs text-[#888] hover:text-[#111]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to the app
          </a>
        </div>
      </div>
    );
  }

  const unlimited = quota.unlimited;
  const remaining = quota.remaining;
  const used = quota.used;
  const limit = quota.limit;
  const plan = PLANS[quota.plan];
  const atLimit = !unlimited && (remaining ?? 0) <= 0;
  const displayName = (user.user_metadata?.full_name || user.email?.split('@')[0] || 'there').trim();

  return (
    <div className="min-h-screen bg-[#f2f2f0] text-[#111]">
      <header className="bg-[#07071a] text-white">
        <div className="max-w-5xl mx-auto px-5 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Gauge className="w-5 h-5 text-[#5d6dff]" />
            <span className="font-medium text-sm tracking-tight">Dashboard</span>
            <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#8a8cff] border border-[#3340c9] px-1.5 py-0.5">
              {planName(quota.plan)}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <a href="/" className="text-xs text-[#c9cdf5] hover:text-white">Main app</a>
            <button
              onClick={() => signOut()}
              className="text-xs text-[#c9cdf5] hover:text-white flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 py-8 space-y-5">
        <div>
          <h1 className="text-2xl tracking-[-0.02em]">Hi {displayName}.</h1>
          <p className="text-xs text-[#666] mt-1">{user.email}</p>
        </div>

        {/* Remaining requests — the headline number */}
        <section className={`bg-white border p-6 ${atLimit ? 'border-[#fca5a5]' : 'border-[#cfcfcf]'}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#888]">
                Requests remaining today
              </p>
              <div className="flex items-baseline gap-2 mt-2">
                <span className={`text-[64px] leading-none tracking-[-0.04em] ${atLimit ? 'text-[#dc2626]' : 'text-[#111]'}`}>
                  {unlimited ? '∞' : remaining}
                </span>
                <span className="text-sm text-[#666]">
                  {unlimited ? 'unlimited submissions' : `of ${limit} left`}
                </span>
              </div>
              <p className="text-xs text-[#888] mt-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {unlimited
                  ? 'Pro plan — no daily cap'
                  : `Resets at midnight · ${used} used today`}
              </p>
            </div>

            <div className="text-right">
              <span className={`inline-block px-3 py-1 text-xs font-semibold uppercase tracking-wide ${
                quota.plan === 'pro'
                  ? 'bg-[#dbeafe] text-[#2563eb]'
                  : quota.plan === 'standard'
                  ? 'bg-[#f3e8ff] text-[#9333ea]'
                  : 'bg-[#f3f4f6] text-[#6b7280]'
              }`}>
                {plan.name}
              </span>
              <p className="text-[11px] text-[#888] mt-2">
                {quota.plan === 'free' ? 'Free forever' : quota.expiresAt ? `Until ${formatDate(quota.expiresAt)}` : 'No expiry set'}
              </p>
            </div>
          </div>

          <div className="mt-6">
            <div className="flex items-center justify-between text-xs text-[#555] mb-2">
              <span>Today&apos;s usage</span>
              <span className="font-medium text-[#111]">
                {used} / {unlimited ? '∞' : limit}
              </span>
            </div>
            <ProgressBar used={used} limit={limit} />
          </div>

          {atLimit && (
            <div className="mt-4 p-3 bg-[#fef2f2] border border-[#fecaca] text-[#dc2626] text-xs flex items-start gap-2">
              <Zap className="w-4 h-4 shrink-0 mt-px" />
              <span>
                You&apos;ve used all {limit} submissions for today. Upgrade for a higher limit, or come back after midnight.
              </span>
            </div>
          )}
          {!atLimit && !unlimited && remaining !== null && remaining <= 3 && (
            <div className="mt-4 p-3 bg-[#fffbeb] border border-[#fde68a] text-[#b45309] text-xs flex items-start gap-2">
              <Zap className="w-4 h-4 shrink-0 mt-px" />
              <span>Only {remaining} submission{remaining === 1 ? '' : 's'} left today on the {plan.name} plan.</span>
            </div>
          )}
        </section>

        <div className="grid md:grid-cols-2 gap-5">
          {/* Plan */}
          <section className="bg-white border border-[#cfcfcf] p-5">
            <h2 className="text-sm font-semibold flex items-center gap-2 mb-4">
              <Shield className="w-4 h-4 text-[#2b3cff]" />
              Your plan
            </h2>
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm text-[#555]">Plan</span>
              <span className="text-sm font-semibold">{plan.name}</span>
            </div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm text-[#555]">Daily limit</span>
              <span className="text-sm font-semibold">{limitText(limit)}</span>
            </div>
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm text-[#555]">Expires</span>
              <span className="text-sm font-semibold">
                {quota.plan === 'free' ? 'Never' : formatDate(quota.expiresAt)}
              </span>
            </div>

            {quota.plan === 'free' ? (
              <a
                href="/#pricing"
                className="w-full px-4 py-2.5 bg-[#2b3cff] text-white text-sm font-medium hover:bg-[#1a2bd4] transition-colors flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                Compare plans &amp; upgrade
              </a>
            ) : (
              <a
                href="/#pricing"
                className="w-full px-4 py-2.5 border border-[#d6d6d6] text-sm text-[#111] hover:bg-[#f7f7f5] transition-colors flex items-center justify-center gap-2"
              >
                Renew or change plan
                <ArrowRight className="w-4 h-4" />
              </a>
            )}
          </section>

          {/* Redeem */}
          <section className="bg-white border border-[#cfcfcf] p-5">
            <h2 className="text-sm font-semibold flex items-center gap-2 mb-1">
              <KeyRound className="w-4 h-4 text-[#2b3cff]" />
              Redeem access code
            </h2>
            <p className="text-xs text-[#666] mb-4">
              Got a Standard or Pro code by email? Activate it here.
            </p>
            <RedeemCodeForm />
            <p className="text-[11px] text-[#888] mt-4">
              Need a code? Email{' '}
              <a href="mailto:bishalbounce@gmail.com" className="text-[#2b3cff] hover:underline">
                bishalbounce@gmail.com
              </a>{' '}
              from your account address.
            </p>
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href="/"
            className="px-4 py-2 bg-[#111] text-white text-sm hover:bg-[#333] transition-colors flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" /> Back to the automator
          </a>
          {profile?.is_admin && (
            <a
              href="/admin"
              className="px-4 py-2 border border-[#d6d6d6] bg-white text-sm hover:bg-[#f7f7f5] transition-colors flex items-center gap-2"
            >
              <Shield className="w-4 h-4" /> Admin console
            </a>
          )}
          <span className="text-[11px] text-[#888] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#16a34a]" />
            Every recorded submission counts once against today&apos;s quota.
          </span>
        </div>
      </main>
    </div>
  );
}
