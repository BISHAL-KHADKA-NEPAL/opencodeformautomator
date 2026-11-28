import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  CheckCircle2,
  AlertCircle,
  X,
  Mail,
  Copy,
  KeyRound,
  Loader2,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { profiles } from '../lib/supabase';
import {
  CONTACT_EMAIL,
  PLANS,
  PLAN_ORDER,
  PlanId,
  formatDate,
  planName,
  upgradeMailto,
} from '../lib/plans';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
}

interface RedeemCodeFormProps {
  onRedeemed?: () => void;
  onRequireAuth?: () => void;
  autoFocus?: boolean;
}

/** "Already have an access code?" form. Reused on the landing page and in the profile modal. */
export function RedeemCodeForm({ onRedeemed, onRequireAuth, autoFocus }: RedeemCodeFormProps) {
  const { user, refreshProfile } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!user) {
      if (onRequireAuth) onRequireAuth();
      else setError('Please sign in first, then redeem your code.');
      return;
    }
    if (!code.trim()) {
      setError('Enter the access code from your email.');
      return;
    }

    setBusy(true);
    const { data, error: rpcError } = await profiles.redeemAccessCode(code);
    setBusy(false);

    if (rpcError || !data) {
      const message = rpcError?.message || 'Could not redeem that code.';
      setError(message.replace(/^.*?:\s*/, ''));
      return;
    }

    setSuccess(
      `${planName(data.plan)} activated until ${formatDate(data.plan_expires_at)}.`
    );
    setCode('');
    await refreshProfile();
    onRedeemed?.();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#888]" />
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="GFA-STD-XXXX-XXXX"
            autoFocus={autoFocus}
            className="w-full pl-9 pr-3 py-2.5 border border-[#d6d6d6] bg-white text-[#111] font-mono text-sm tracking-wider focus:outline-none focus:border-[#2b3cff] placeholder-[#aaa]"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 bg-[#07071a] text-white text-sm font-medium hover:bg-[#1b1b38] transition-colors disabled:opacity-60 flex items-center justify-center gap-2 shrink-0"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
          {busy ? 'Activating…' : 'Activate'}
        </button>
      </div>

      {error && (
        <p className="flex items-start gap-2 text-xs text-[#dc2626]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
          {error}
        </p>
      )}
      {success && (
        <p className="flex items-start gap-2 text-xs text-[#16a34a]">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-px" />
          {success}
        </p>
      )}
    </form>
  );
}

interface UpgradeDialogProps {
  plan: PlanId;
  accountEmail?: string | null;
  onClose: () => void;
  onRequireAuth?: () => void;
}

function UpgradeDialog({ plan, accountEmail, onClose, onRequireAuth }: UpgradeDialogProps) {
  const config = PLANS[plan];
  const [copied, setCopied] = useState(false);
  const [showRedeem, setShowRedeem] = useState(false);

  const handleCopy = async () => {
    const ok = await copyText(CONTACT_EMAIL);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07071a]/75">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white border border-[#cfcfcf] border-t-[3px] border-t-[var(--blue)] p-6 max-w-lg w-full relative shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-[#888] hover:text-[#111] transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.14em] text-[#888] mb-2">
          <Sparkles className="w-3.5 h-3.5 text-[var(--blue)]" />
          Plan upgrade
        </div>
        <h3 className="text-2xl tracking-[-0.02em] text-[#111] mb-1">
          Get {config.name}
        </h3>
        <p className="text-sm text-[#666] mb-5">
          {config.priceLabel} {config.priceNote} · {config.limitLabel}
        </p>

        <ol className="space-y-4 mb-6">
          {[
            {
              title: 'Email us from your account address',
              body: (
                <>
                  Send a message to{' '}
                  <span className="font-mono text-[#111] bg-[#f2f2f0] px-1.5 py-0.5 border border-[#e3e3e3]">
                    {CONTACT_EMAIL}
                  </span>{' '}
                  with your account email{accountEmail ? <> (<span className="font-medium text-[#111]">{accountEmail}</span>)</> : null}.
                </>
              ),
            },
            {
              title: 'We reply with an access code',
              body: <>Once payment is arranged, you receive a one-time code such as <span className="font-mono">GFA-STD-7K2M-9QX4</span>.</>,
            },
            {
              title: 'Activate it here',
              body: <>Paste the code below — the plan and daily limit apply instantly.</>,
            },
          ].map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-[#eef0ff] text-[var(--blue)] text-xs font-semibold flex items-center justify-center mt-0.5">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-medium text-[#111]">{step.title}</p>
                <p className="text-xs text-[#666] leading-relaxed mt-0.5">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="flex flex-col sm:flex-row gap-2 mb-5">
          <a
            href={upgradeMailto(plan, accountEmail)}
            className="flex-1 px-4 py-2.5 bg-[#2b3cff] text-white text-sm font-medium text-center hover:bg-[#1a2bd4] transition-colors flex items-center justify-center gap-2"
          >
            <Mail className="w-4 h-4" />
            Open email app
          </a>
          <button
            onClick={handleCopy}
            className="px-4 py-2.5 border border-[#d6d6d6] text-sm text-[#111] hover:bg-[#f7f7f5] transition-colors flex items-center justify-center gap-2"
          >
            {copied ? <Check className="w-4 h-4 text-[#16a34a]" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy address'}
          </button>
        </div>

        {showRedeem ? (
          <div className="border-t border-[#e3e3e3] pt-4">
            <p className="text-xs font-medium text-[#111] mb-2">Redeem your access code</p>
            <RedeemCodeForm onRequireAuth={onRequireAuth} onRedeemed={onClose} autoFocus />
          </div>
        ) : (
          <button
            onClick={() => setShowRedeem(true)}
            className="w-full text-center text-xs text-[var(--blue)] hover:underline"
          >
            I already have an access code
          </button>
        )}
      </motion.div>
    </div>
  );
}

interface PricingProps {
  onRequireAuth: () => void;
}

export function Pricing({ onRequireAuth }: PricingProps) {
  const { user, profile, quota } = useAuth();
  const [upgradePlan, setUpgradePlan] = useState<PlanId | null>(null);
  const redeemRef = useRef<HTMLDivElement | null>(null);

  const currentPlan = quota.plan;

  const handleChoose = (plan: PlanId) => {
    if (plan === 'free') {
      if (!user) onRequireAuth();
      return;
    }
    setUpgradePlan(plan);
  };

  return (
    <section id="pricing" className="mt-16 scroll-mt-24">
      <div className="text-center mb-8">
        <div className="inline-block border border-[#c9cfff] bg-[#eef0ff] px-3 py-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--blue)] mb-4">
          Pricing
        </div>
        <h2 className="font-normal text-[clamp(28px,4vw,40px)] tracking-[-0.03em] text-[#111]">
          Pay for the volume you need.
        </h2>
        <p className="text-sm text-[#666] mt-2 max-w-[520px] mx-auto">
          Daily submission limits reset every midnight. Upgrade when a batch is bigger than your plan.
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-4 items-stretch">
        {PLAN_ORDER.map((id) => {
          const plan = PLANS[id];
          const isCurrent = user ? currentPlan === id : false;
          return (
            <div
              key={id}
              className={`relative bg-white border flex flex-col p-6 ${
                plan.highlight ? 'border-[#2b3cff] shadow-[0_0_0_1px_#2b3cff]' : 'border-[#cfcfcf]'
              }`}
            >
              {plan.badge && (
                <span className="absolute -top-3 left-6 bg-[#2b3cff] text-white text-[10px] font-mono uppercase tracking-[0.12em] px-2.5 py-1">
                  {plan.badge}
                </span>
              )}

              <div className="flex items-center justify-between mb-3">
                <h3 className="text-lg font-medium text-[#111]">{plan.name}</h3>
                {isCurrent && (
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#16a34a] bg-[#f0fdf4] border border-[#bbf7d0] px-2 py-0.5">
                    Current
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-1.5 mb-1">
                <span className="text-[38px] leading-none tracking-[-0.03em] text-[#111]">{plan.priceLabel}</span>
                <span className="text-xs text-[#888]">{plan.priceNote}</span>
              </div>
              <p className="text-xs text-[#666] mb-5 min-h-[32px]">{plan.tagline}</p>

              <div className="border-t border-[#e9e9e7] pt-4 mb-5">
                <p className="text-[13px] font-semibold text-[var(--blue)] mb-3">{plan.limitLabel}</p>
                <ul className="space-y-2">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-[13px] text-[#444]">
                      <Check className="w-4 h-4 text-[#16a34a] shrink-0 mt-px" />
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-auto">
                {isCurrent ? (
                  <button
                    disabled
                    className="w-full px-4 py-2.5 border border-[#d6d6d6] text-sm text-[#888] bg-[#f7f7f5] cursor-default"
                  >
                    Your current plan
                  </button>
                ) : (
                  <button
                    onClick={() => handleChoose(id)}
                    className={`w-full px-4 py-2.5 text-sm font-medium transition-colors ${
                      plan.highlight
                        ? 'bg-[#2b3cff] text-white hover:bg-[#1a2bd4]'
                        : 'border border-[#111] text-[#111] hover:bg-[#111] hover:text-white'
                    }`}
                  >
                    {id === 'free' ? (user ? 'Free forever' : 'Start for free') : `Upgrade to ${plan.name}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div ref={redeemRef} className="mt-4 bg-white border border-[#cfcfcf] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-[#111] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[var(--blue)]" />
              Already have an access code?
            </h3>
            <p className="text-xs text-[#666] mt-1">
              Enter the code from your email to activate Standard or Pro instantly.
            </p>
          </div>
          <div className="flex-1 sm:max-w-[420px]">
            <RedeemCodeForm onRequireAuth={onRequireAuth} />
          </div>
        </div>
        {quota.expired && (
          <p className="mt-3 text-xs text-[#b45309] flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            Your paid plan expired on {formatDate(quota.expiresAt)}. You are on Free limits until you renew.
          </p>
        )}
        {profile?.plan && profile.plan !== 'free' && !quota.expired && (
          <p className="mt-3 text-xs text-[#888]">
            Active plan: <span className="font-medium text-[#111]">{planName(profile.plan)}</span>
            {profile.plan_expires_at ? <> · renews/expires {formatDate(profile.plan_expires_at)}</> : null}
          </p>
        )}
      </div>

      <AnimatePresence>
        {upgradePlan && (
          <UpgradeDialog
            plan={upgradePlan}
            accountEmail={user?.email}
            onClose={() => setUpgradePlan(null)}
            onRequireAuth={onRequireAuth}
          />
        )}
      </AnimatePresence>
    </section>
  );
}
