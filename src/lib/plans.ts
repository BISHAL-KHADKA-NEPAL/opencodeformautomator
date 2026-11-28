// Plan catalogue and quota helpers shared by the app, the profile modal and the admin console.

export type PlanId = 'free' | 'standard' | 'pro';

export interface PlanConfig {
  id: PlanId;
  name: string;
  priceLabel: string;
  priceNote: string;
  dailyLimit: number | null; // null = unlimited
  limitLabel: string;
  tagline: string;
  features: string[];
  highlight?: boolean;
  badge?: string;
}

/** Where upgrade requests are sent. */
export const CONTACT_EMAIL = 'bishalbounce@gmail.com';

/**
 * Prices are display-only: payment is handled by email + access code.
 * Change the numbers here and they update the landing page, the upgrade
 * dialog and the profile modal in one place.
 */
export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Free',
    priceLabel: '$0',
    priceNote: 'forever',
    dailyLimit: 10,
    limitLabel: '10 submissions / day',
    tagline: 'Try the full workflow on small batches.',
    features: [
      '10 form submissions per day',
      'Unlimited form extraction',
      'Persona generator + manual tweaking',
      'Copy and share response links',
    ],
  },
  standard: {
    id: 'standard',
    name: 'Standard',
    priceLabel: '$9',
    priceNote: 'per month',
    dailyLimit: 100,
    limitLabel: '100 submissions / day',
    tagline: 'For regular survey testing and coursework.',
    features: [
      '100 form submissions per day',
      'Everything in Free',
      'Bulk submit up to 100 responses',
      'Email support',
    ],
    highlight: true,
    badge: 'Most popular',
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceLabel: '$29',
    priceNote: 'per month',
    dailyLimit: null,
    limitLabel: 'Unlimited submissions',
    tagline: 'For agencies and research teams running volume.',
    features: [
      'Unlimited form submissions',
      'Everything in Standard',
      'No daily caps or waiting',
      'Priority support',
    ],
  },
};

export const PLAN_ORDER: PlanId[] = ['free', 'standard', 'pro'];

export function normalizePlan(value?: string | null): PlanId {
  if (value === 'standard' || value === 'pro' || value === 'free') return value;
  return 'free';
}

export function planName(value?: string | null): string {
  return PLANS[normalizePlan(value)].name;
}

/** Human readable limit: "Unlimited" for null. */
export function limitText(limit?: number | null): string {
  return limit === null || limit === undefined ? 'Unlimited' : `${limit} / day`;
}

/** Local YYYY-MM-DD, used only as a display fallback before the RPC answers. */
export function todayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface QuotaInput {
  plan?: string | null;
  daily_limit?: number | null;
  submissions_today?: number | null;
  submissions_date?: string | null;
  plan_expires_at?: string | null;
}

export interface Quota {
  plan: PlanId;
  used: number;
  limit: number | null;
  remaining: number | null;
  unlimited: boolean;
  expired: boolean;
  expiresAt: string | null;
}

/** Client-side quota estimate; the authoritative value comes from get_my_quota(). */
export function computeQuota(profile?: QuotaInput | null): Quota {
  const storedPlan = normalizePlan(profile?.plan);
  const expiresAt = profile?.plan_expires_at ?? null;
  const expired = storedPlan !== 'free' && !!expiresAt && new Date(expiresAt).getTime() < Date.now();
  const plan: PlanId = expired ? 'free' : storedPlan;

  let limit: number | null;
  if (plan === 'pro') {
    limit = null;
  } else if (!expired && storedPlan === plan && typeof profile?.daily_limit === 'number') {
    limit = profile.daily_limit;
  } else {
    limit = PLANS[plan].dailyLimit;
  }

  const used =
    profile?.submissions_date === todayKey() ? Math.max(0, profile?.submissions_today ?? 0) : 0;

  return {
    plan,
    used,
    limit,
    remaining: limit === null ? null : Math.max(0, limit - used),
    unlimited: limit === null,
    expired,
    expiresAt,
  };
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Builds the pre-filled upgrade email. */
export function upgradeMailto(plan: PlanId, accountEmail?: string | null): string {
  const p = PLANS[plan];
  const subject = `Upgrade to ${p.name} plan`;
  const body = [
    'Hi,',
    '',
    `I would like to upgrade to the ${p.name} plan (${p.limitLabel}).`,
    '',
    `Account email: ${accountEmail || '(my account email)'}`,
    '',
    'Please send me an access code.',
  ].join('\n');
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
