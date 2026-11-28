import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  Users,
  Plus,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthForm } from '../components/AuthForms';
import {
  AccessCode,
  UserProfile,
  admin,
  generateAccessCode,
} from '../lib/supabase';
import { PLANS, formatDate, limitText, planName } from '../lib/plans';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function codeStatus(code: AccessCode): { label: string; className: string } {
  if (code.status === 'disabled') return { label: 'Disabled', className: 'bg-[#f3f4f6] text-[#6b7280]' };
  if (code.expires_at && new Date(code.expires_at).getTime() < Date.now())
    return { label: 'Expired', className: 'bg-[#fef3c7] text-[#b45309]' };
  if (code.times_redeemed >= code.max_redemptions)
    return { label: 'Used', className: 'bg-[#e0e7ff] text-[#4338ca]' };
  return { label: 'Active', className: 'bg-[#f0fdf4] text-[#16a34a]' };
}

export default function AdminPage() {
  const { user, profile, loading: authLoading, signOut, refreshProfile } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');

  const [tab, setTab] = useState<'codes' | 'users'>('codes');
  const [codes, setCodes] = useState<AccessCode[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [genPlan, setGenPlan] = useState<'standard' | 'pro'>('standard');
  const [genDays, setGenDays] = useState(30);
  const [genQty, setGenQty] = useState(1);
  const [genMax, setGenMax] = useState(1);
  const [genNote, setGenNote] = useState('');
  const [generating, setGenerating] = useState(false);
  const [lastGenerated, setLastGenerated] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');

  const isAdmin = !!profile?.is_admin;

  const loadData = useCallback(async () => {
    setLoadingData(true);
    setError(null);
    const [codesRes, usersRes] = await Promise.all([admin.listAccessCodes(), admin.listUsers()]);
    setLoadingData(false);
    if (codesRes.error) {
      setError(codesRes.error.message || 'Could not load access codes.');
    } else {
      setCodes(codesRes.data);
    }
    if (usersRes.error) {
      setError((prev) => prev || usersRes.error.message || 'Could not load users.');
    } else {
      setUsers(usersRes.data);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) loadData();
  }, [isAdmin, loadData]);

  const filteredUsers = useMemo(() => {
    const term = userSearch.trim().toLowerCase();
    if (!term) return users;
    return users.filter(
      (u) => u.email?.toLowerCase().includes(term) || u.full_name?.toLowerCase().includes(term)
    );
  }, [users, userSearch]);

  const stats = useMemo(() => {
    const active = codes.filter((c) => codeStatus(c).label === 'Active').length;
    const used = codes.filter((c) => c.times_redeemed > 0).length;
    const paid = users.filter((u) => (u.plan || 'free') !== 'free').length;
    return { active, used, paid, total: codes.length };
  }, [codes, users]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setGenerating(true);
    setError(null);
    setNotice(null);
    setLastGenerated([]);

    const quantity = Math.max(1, Math.min(100, Number(genQty) || 1));
    const days = Math.max(1, Math.min(3650, Number(genDays) || 30));
    const maxRedemptions = Math.max(1, Math.min(1000, Number(genMax) || 1));

    const rows = Array.from({ length: quantity }, () => ({
      code: generateAccessCode(genPlan),
      plan: genPlan,
      duration_days: days,
      max_redemptions: maxRedemptions,
      note: genNote.trim() || null,
      status: 'active' as const,
      created_by: user.id,
    }));

    const { data, error: insertError } = await admin.createAccessCodes(rows);
    setGenerating(false);

    if (insertError) {
      setError(insertError.message || 'Could not create access codes.');
      return;
    }

    setLastGenerated(data.map((row) => row.code));
    setNotice(
      `${data.length} ${PLANS[genPlan].name} code${data.length > 1 ? 's' : ''} created (${days} days${
        maxRedemptions > 1 ? `, up to ${maxRedemptions} uses each` : ''
      }).`
    );
    setGenQty(1);
    loadData();
  };

  const handleToggleCode = async (code: AccessCode) => {
    const { error: updateError } = await admin.updateAccessCode(code.id, {
      status: code.status === 'active' ? 'disabled' : 'active',
    });
    if (updateError) setError(updateError.message);
    else loadData();
  };

  const handleDeleteCode = async (code: AccessCode) => {
    if (!window.confirm(`Delete code ${code.code}? This cannot be undone.`)) return;
    const { error: deleteError } = await admin.deleteAccessCode(code.id);
    if (deleteError) setError(deleteError.message);
    else loadData();
  };

  const handleSetPlan = async (
    target: UserProfile,
    plan: 'free' | 'standard' | 'pro',
    days = 30,
    customLimit?: number | null
  ) => {
    const { error: updateError } = await admin.setUserPlan(target.id, plan, days, customLimit);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setNotice(`${target.email} is now on ${planName(plan)}.`);
    loadData();
  };

  const handleCustomLimit = async (target: UserProfile) => {
    const raw = window.prompt(
      `Custom daily submission limit for ${target.email}.\nLeave empty to use the plan default.`,
      target.daily_limit === null || target.daily_limit === undefined ? '' : String(target.daily_limit)
    );
    if (raw === null) return;
    if (raw.trim() === '') {
      await handleSetPlan(target, (target.plan as any) || 'free', 30, null);
      return;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 1) {
      setError('Daily limit must be a positive number.');
      return;
    }
    await handleSetPlan(target, (target.plan as any) || 'free', 30, Math.floor(value));
  };

  const handleCopyCodes = async () => {
    const ok = await copyText(lastGenerated.join('\n'));
    if (ok) setNotice('Codes copied to clipboard.');
  };

  // ---------------------------------------------------------------- auth gates
  if (authLoading) {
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
            <Shield className="w-5 h-5 text-[#2b3cff]" />
            <h1 className="text-lg font-medium text-[#111]">Access console</h1>
          </div>
          <p className="text-xs text-[#666] mb-5">
            Sign in with the administrator account to manage access codes and quotas.
          </p>
          <AuthForm mode={mode} onSwitchMode={setMode} />
          <a href="/" className="mt-5 inline-flex items-center gap-1.5 text-xs text-[#888] hover:text-[#111]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to the app
          </a>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#f2f2f0] flex items-center justify-center p-5">
        <div className="bg-white border border-[#cfcfcf] p-8 max-w-md w-full text-center">
          <AlertCircle className="w-10 h-10 text-[#dc2626] mx-auto mb-3" />
          <h1 className="text-lg font-medium text-[#111] mb-2">Access denied</h1>
          <p className="text-sm text-[#666] mb-1">
            <span className="font-medium text-[#111]">{user.email}</span> is not an administrator.
          </p>
          <p className="text-xs text-[#888] mb-6">
            Run <code className="font-mono bg-[#f2f2f0] px-1">update public.user_profiles set is_admin = true where email = '…';</code> in Supabase, then refresh.
          </p>
          <div className="flex gap-2 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm border border-[#d6d6d6] hover:bg-[#f7f7f5]"
            >
              Refresh
            </button>
            <button
              onClick={() => signOut()}
              className="px-4 py-2 text-sm bg-[#111] text-white hover:bg-[#333]"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ console
  return (
    <div className="min-h-screen bg-[#f2f2f0] text-[#111]">
      <header className="bg-[#07071a] text-white">
        <div className="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#5d6dff]" />
            <span className="font-medium text-sm tracking-tight">Access Console</span>
            <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#8a8cff] border border-[#3340c9] px-1.5 py-0.5">
              Admin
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

      <main className="max-w-6xl mx-auto px-5 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl tracking-[-0.02em]">Access codes &amp; quotas</h1>
            <p className="text-xs text-[#666] mt-1">
              Signed in as <span className="font-medium text-[#111]">{user.email}</span>
            </p>
          </div>
          <button
            onClick={loadData}
            disabled={loadingData}
            className="px-3 py-2 text-xs border border-[#d6d6d6] bg-white hover:bg-[#f7f7f5] flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {(error || notice) && (
          <div className={`p-3 text-xs flex items-start gap-2 border ${
            error ? 'bg-[#fef2f2] border-[#fecaca] text-[#dc2626]' : 'bg-[#f0fdf4] border-[#bbf7d0] text-[#16a34a]'
          }`}>
            {error ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span className="flex-1">{error || notice}</span>
            <button onClick={() => { setError(null); setNotice(null); }} className="text-current/70 hover:text-current">×</button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Codes created', value: stats.total },
            { label: 'Active codes', value: stats.active },
            { label: 'Redeemed', value: stats.used },
            { label: 'Paid users', value: stats.paid },
          ].map((stat) => (
            <div key={stat.label} className="bg-white border border-[#cfcfcf] p-4">
              <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#888]">{stat.label}</p>
              <p className="text-2xl mt-1 tracking-[-0.02em]">{stat.value}</p>
            </div>
          ))}
        </div>

        {/* Generate codes */}
        <section className="bg-white border border-[#cfcfcf]">
          <div className="px-5 py-3.5 border-b border-[#e3e3e3] flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#2b3cff]" />
            <h2 className="text-sm font-semibold">Generate access codes</h2>
          </div>
          <form onSubmit={handleGenerate} className="p-5 grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <label className="text-xs text-[#555]">
              Plan
              <select
                value={genPlan}
                onChange={(e) => setGenPlan(e.target.value as 'standard' | 'pro')}
                className="mt-1 w-full px-3 py-2 border border-[#d6d6d6] bg-white text-sm text-[#111] focus:outline-none focus:border-[#2b3cff]"
              >
                <option value="standard">Standard — 100/day</option>
                <option value="pro">Pro — unlimited</option>
              </select>
            </label>
            <label className="text-xs text-[#555]">
              Duration (days)
              <input
                type="number"
                min={1}
                value={genDays}
                onChange={(e) => setGenDays(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 border border-[#d6d6d6] text-sm focus:outline-none focus:border-[#2b3cff]"
              />
            </label>
            <label className="text-xs text-[#555]">
              Quantity
              <input
                type="number"
                min={1}
                max={100}
                value={genQty}
                onChange={(e) => setGenQty(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 border border-[#d6d6d6] text-sm focus:outline-none focus:border-[#2b3cff]"
              />
            </label>
            <label className="text-xs text-[#555]">
              Max uses per code
              <input
                type="number"
                min={1}
                max={1000}
                value={genMax}
                onChange={(e) => setGenMax(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 border border-[#d6d6d6] text-sm focus:outline-none focus:border-[#2b3cff]"
              />
            </label>
            <label className="text-xs text-[#555]">
              Note (optional)
              <input
                value={genNote}
                onChange={(e) => setGenNote(e.target.value)}
                placeholder="e.g. paid via bank transfer"
                className="mt-1 w-full px-3 py-2 border border-[#d6d6d6] text-sm focus:outline-none focus:border-[#2b3cff] placeholder-[#aaa]"
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={generating}
                className="px-5 py-2.5 bg-[#2b3cff] text-white text-sm font-medium hover:bg-[#1a2bd4] disabled:opacity-60 flex items-center gap-2"
              >
                {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                {generating ? 'Generating…' : 'Generate codes'}
              </button>
              <p className="text-[11px] text-[#888]">
                {genPlan === 'pro'
                  ? 'Pro codes remove the daily cap for the chosen duration.'
                  : `Standard codes allow ${PLANS.standard.dailyLimit} submissions per day.`}
              </p>
            </div>
          </form>

          {lastGenerated.length > 0 && (
            <div className="border-t border-[#e3e3e3] p-5 bg-[#f7f7f5]">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-[#111]">Newly generated codes</p>
                <button onClick={handleCopyCodes} className="text-xs text-[#2b3cff] hover:underline flex items-center gap-1">
                  <Copy className="w-3.5 h-3.5" /> Copy all
                </button>
              </div>
              <div className="font-mono text-sm bg-white border border-[#e3e3e3] p-3 max-h-40 overflow-auto space-y-1">
                {lastGenerated.map((code) => (
                  <div key={code}>{code}</div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-[#d6d6d6]">
          {([
            ['codes', `Access codes (${codes.length})`],
            ['users', `Users (${users.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-2.5 text-sm border-b-2 -mb-px ${
                tab === key
                  ? 'border-[#2b3cff] text-[#111] font-medium'
                  : 'border-transparent text-[#777] hover:text-[#111]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'codes' ? (
          <section className="bg-white border border-[#cfcfcf] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[860px]">
              <thead className="bg-[#f7f7f5] text-[10px] font-mono uppercase tracking-[0.1em] text-[#888]">
                <tr>
                  <th className="px-4 py-3 border-b border-[#e3e3e3]">Code</th>
                  <th className="px-4 py-3 border-b border-[#e3e3e3]">Plan</th>
                  <th className="px-4 py-3 border-b border-[#e3e3e3]">Duration</th>
                  <th className="px-4 py-3 border-b border-[#e3e3e3]">Status</th>
                  <th className="px-4 py-3 border-b border-[#e3e3e3]">Redeemed by</th>
                  <th className="px-4 py-3 border-b border-[#e3e3e3]">Created</th>
                  <th className="px-4 py-3 border-b border-[#e3e3e3]">Actions</th>
                </tr>
              </thead>
              <tbody>
                {codes.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#888]">
                      No codes yet — generate the first batch above.
                    </td>
                  </tr>
                )}
                {codes.map((code) => {
                  const status = codeStatus(code);
                  return (
                    <tr key={code.id} className="border-b border-[#f0f0ee] hover:bg-[#fafaf8]">
                      <td className="px-4 py-3 font-mono text-[#111] whitespace-nowrap">
                        {code.code}
                        {code.note && <div className="text-[10px] text-[#888] font-sans">{code.note}</div>}
                      </td>
                      <td className="px-4 py-3">{planName(code.plan)}</td>
                      <td className="px-4 py-3">{code.duration_days}d</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${status.className}`}>
                          {status.label}
                        </span>
                        <div className="text-[10px] text-[#888] mt-0.5">
                          {code.times_redeemed}/{code.max_redemptions} uses
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {code.redeemed_by_email || '—'}
                        {code.redeemed_at && (
                          <div className="text-[10px] text-[#888]">{formatDate(code.redeemed_at)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#666]">{formatDate(code.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => copyText(code.code)}
                            title="Copy code"
                            className="p-1.5 border border-[#e3e3e3] hover:bg-[#f2f2f0]"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleToggleCode(code)}
                            className="px-2 py-1 border border-[#e3e3e3] hover:bg-[#f2f2f0] text-[10px]"
                          >
                            {code.status === 'active' ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            onClick={() => handleDeleteCode(code)}
                            title="Delete code"
                            className="p-1.5 border border-[#e3e3e3] text-[#dc2626] hover:bg-[#fef2f2]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ) : (
          <section className="bg-white border border-[#cfcfcf]">
            <div className="p-4 border-b border-[#e3e3e3] flex items-center gap-3">
              <Users className="w-4 h-4 text-[#2b3cff]" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by email or name…"
                className="flex-1 max-w-sm px-3 py-2 border border-[#d6d6d6] text-sm focus:outline-none focus:border-[#2b3cff] placeholder-[#aaa]"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[860px]">
                <thead className="bg-[#f7f7f5] text-[10px] font-mono uppercase tracking-[0.1em] text-[#888]">
                  <tr>
                    <th className="px-4 py-3 border-b border-[#e3e3e3]">User</th>
                    <th className="px-4 py-3 border-b border-[#e3e3e3]">Plan</th>
                    <th className="px-4 py-3 border-b border-[#e3e3e3]">Today</th>
                    <th className="px-4 py-3 border-b border-[#e3e3e3]">Expires</th>
                    <th className="px-4 py-3 border-b border-[#e3e3e3]">Set plan</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-[#888]">
                        No users found.
                      </td>
                    </tr>
                  )}
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="border-b border-[#f0f0ee] hover:bg-[#fafaf8]">
                      <td className="px-4 py-3">
                        <div className="text-[#111] font-medium">{u.email}</div>
                        <div className="text-[10px] text-[#888]">
                          {u.full_name || '—'}
                          {u.is_admin && (
                            <span className="ml-2 text-[9px] uppercase tracking-wide text-[#2b3cff]">admin</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          (u.plan || 'free') === 'pro'
                            ? 'bg-[#dbeafe] text-[#2563eb]'
                            : (u.plan || 'free') === 'standard'
                            ? 'bg-[#f3e8ff] text-[#9333ea]'
                            : 'bg-[#f3f4f6] text-[#6b7280]'
                        }`}>
                          {planName(u.plan)}
                        </span>
                        <div className="text-[10px] text-[#888] mt-0.5">{limitText(u.daily_limit)}</div>
                      </td>
                      <td className="px-4 py-3">
                        {u.submissions_today ?? 0}
                        {u.daily_limit ? ` / ${u.daily_limit}` : ' / ∞'}
                      </td>
                      <td className="px-4 py-3 text-[#666]">{formatDate(u.plan_expires_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            onClick={() => handleSetPlan(u, 'free')}
                            className="px-2 py-1 border border-[#e3e3e3] hover:bg-[#f2f2f0] text-[10px]"
                          >
                            Free
                          </button>
                          <button
                            onClick={() => handleSetPlan(u, 'standard', 30)}
                            className="px-2 py-1 border border-[#e3e3e3] hover:bg-[#f2f2f0] text-[10px]"
                          >
                            Standard 30d
                          </button>
                          <button
                            onClick={() => handleSetPlan(u, 'pro', 30)}
                            className="px-2 py-1 border border-[#e3e3e3] hover:bg-[#f2f2f0] text-[10px]"
                          >
                            Pro 30d
                          </button>
                          <button
                            onClick={() => handleCustomLimit(u)}
                            className="px-2 py-1 border border-[#e3e3e3] hover:bg-[#f2f2f0] text-[10px]"
                          >
                            Custom limit
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <p className="text-[11px] text-[#888] text-center pb-6">
          Codes are single-use by default. Users redeem them from the pricing section or their profile.
        </p>
      </main>
    </div>
  );
}
