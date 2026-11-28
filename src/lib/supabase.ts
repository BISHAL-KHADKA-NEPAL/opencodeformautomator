import { createClient } from '@supabase/supabase-js';
import { PlanId, normalizePlan } from './plans';

// Supabase configuration
const supabaseUrl = 'https://tbffsfwodxcqhsjinztv.supabase.co';
const supabaseAnonKey = 'sb_publishable_YKBvD1I41sINRnLv3d8yhg_bFaSI6q3';

// Create Supabase client
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
});

// Type definitions
export interface UserProfile {
  id: string;
  email: string;
  full_name?: string;
  avatar_url?: string;
  created_at: string;
  updated_at: string;
  /** Legacy tier column, kept in sync with `plan`. */
  subscription_tier?: 'free' | 'standard' | 'pro' | 'enterprise';
  forms_submitted_this_month?: number;
  monthly_form_limit?: number;
  /** Pricing plan. */
  plan?: PlanId;
  /** Daily submission cap; null means unlimited (Pro). */
  daily_limit?: number | null;
  submissions_today?: number;
  submissions_date?: string;
  plan_expires_at?: string | null;
  is_admin?: boolean;
}

export interface AccessCode {
  id: string;
  code: string;
  plan: 'standard' | 'pro';
  duration_days: number;
  max_redemptions: number;
  times_redeemed: number;
  note?: string | null;
  status: 'active' | 'disabled';
  expires_at?: string | null;
  redeemed_by?: string | null;
  redeemed_by_email?: string | null;
  redeemed_at?: string | null;
  created_at: string;
}

export interface NewAccessCode {
  code: string;
  plan: 'standard' | 'pro';
  duration_days: number;
  max_redemptions: number;
  note?: string | null;
  status?: 'active' | 'disabled';
  expires_at?: string | null;
  created_by?: string | null;
}

export interface QuotaSnapshot {  plan: PlanId;
  used: number;
  limit: number | null;
  plan_expires_at?: string | null;
}

export interface ConsumeResult {
  allowed: boolean;
  used: number;
  limit: number | null;
  plan: PlanId;
}

export interface RedeemResult {
  plan: PlanId;
  daily_limit: number | null;
  plan_expires_at: string;
}

export interface AuthUser {
  id: string;
  email: string;
  user_metadata?: {
    full_name?: string;
    avatar_url?: string;
  };
  created_at: string;
}

// Auth helper functions
export const auth = {
  // Sign up with email and password
  async signUp(email: string, password: string, fullName?: string) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    return { data, error };
  },

  // Sign in with email and password
  async signIn(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { data, error };
  },

  // Sign in with OAuth (Google, GitHub, etc.)
  async signInWithOAuth(provider: 'google' | 'github' | 'azure') {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    return { data, error };
  },

  // Sign out
  async signOut() {
    const { error } = await supabase.auth.signOut();
    return { error };
  },

  // Get current session
  async getSession() {
    const { data: { session }, error } = await supabase.auth.getSession();
    return { session, error };
  },

  // Get current user
  async getUser() {
    const { data: { user }, error } = await supabase.auth.getUser();
    return { user, error };
  },

  // Listen to auth changes
  onAuthStateChange(callback: (event: string, session: any) => void) {
    return supabase.auth.onAuthStateChange(callback);
  },

  // Reset password
  async resetPassword(email: string) {
    const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    });
    return { data, error };
  },

  // Update password
  async updatePassword(newPassword: string) {
    const { data, error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    return { data, error };
  },
};

// User profile helper functions
export const profiles = {
  // Get user profile
  async getProfile(userId: string): Promise<{ data: UserProfile | null; error: any }> {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', userId)
      .single();
    return { data, error };
  },

  // Create user profile (called after sign up)
  async createProfile(profile: Partial<UserProfile> & { id: string; email: string }): Promise<{ data: UserProfile | null; error: any }> {
    const { data, error } = await supabase
      .from('user_profiles')
      .insert({
        ...profile,
        subscription_tier: 'free',
        plan: 'free',
        daily_limit: 10,
        submissions_today: 0,
        forms_submitted_this_month: 0,
        monthly_form_limit: 100,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();
    return { data, error };
  },

  // Update user profile
  async updateProfile(userId: string, updates: Partial<UserProfile>): Promise<{ data: UserProfile | null; error: any }> {
    const { data, error } = await supabase
      .from('user_profiles')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId)
      .select()
      .single();
    return { data, error };
  },

  // Increment forms submitted count (legacy monthly counter)
  async incrementFormsSubmitted(userId: string): Promise<{ data: UserProfile | null; error: any }> {
    const { data, error } = await supabase.rpc('increment_forms_submitted', { user_id: userId });
    return { data, error };
  },

  // Server-side daily quota (authoritative)
  async getQuota(): Promise<{ data: QuotaSnapshot | null; error: any }> {
    const { data, error } = await supabase.rpc('get_my_quota');
    if (error) return { data: null, error };
    const row = data as any;
    return {
      data: {
        plan: normalizePlan(row?.plan),
        used: Number(row?.used ?? 0),
        limit: row?.limit === null || row?.limit === undefined ? null : Number(row.limit),
        plan_expires_at: row?.plan_expires_at ?? null,
      },
      error: null,
    };
  },

  // Atomically consume one submission from today's quota
  async consumeSubmission(): Promise<{ data: ConsumeResult | null; error: any }> {
    const { data, error } = await supabase.rpc('consume_submission');
    if (error) return { data: null, error };
    const row = data as any;
    return {
      data: {
        allowed: !!row?.allowed,
        used: Number(row?.used ?? 0),
        limit: row?.limit === null || row?.limit === undefined ? null : Number(row.limit),
        plan: normalizePlan(row?.plan),
      },
      error: null,
    };
  },

  // Redeem a paid-plan access code
  async redeemAccessCode(code: string): Promise<{ data: RedeemResult | null; error: any }> {
    const { data, error } = await supabase.rpc('redeem_access_code', { p_code: code.trim() });
    if (error) return { data: null, error };
    const row = data as any;
    return {
      data: {
        plan: normalizePlan(row?.plan),
        daily_limit: row?.daily_limit === null || row?.daily_limit === undefined ? null : Number(row.daily_limit),
        plan_expires_at: row?.plan_expires_at ?? '',
      },
      error: null,
    };
  },

  // Check if user can submit more forms today
  async canSubmitForm(userId: string): Promise<{ canSubmit: boolean; error: any }> {
    const { data, error } = await this.getQuota();
    if (!error && data) {
      return { canSubmit: data.limit === null || data.used < data.limit, error: null };
    }

    // Fallback for databases where the pricing migration has not run yet.
    const { data: profile, error: profileError } = await this.getProfile(userId);
    if (profileError || !profile) return { canSubmit: false, error: profileError };
    const used = profile.submissions_today ?? 0;
    const limit = profile.daily_limit ?? 10;
    return { canSubmit: used < limit, error: null };
  },
};

// ---------------------------------------------------------------------------
// Admin console helpers (all protected by RLS: only is_admin users succeed)
// ---------------------------------------------------------------------------
export const admin = {
  async listAccessCodes(): Promise<{ data: AccessCode[]; error: any }> {
    const { data, error } = await supabase
      .from('access_codes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    return { data: (data || []) as AccessCode[], error };
  },

  async createAccessCodes(rows: NewAccessCode[]): Promise<{ data: AccessCode[]; error: any }> {
    const { data, error } = await supabase.from('access_codes').insert(rows).select();
    return { data: (data || []) as AccessCode[], error };
  },

  async updateAccessCode(id: string, updates: Partial<AccessCode>): Promise<{ error: any }> {
    const { error } = await supabase.from('access_codes').update(updates).eq('id', id);
    return { error };
  },

  async deleteAccessCode(id: string): Promise<{ error: any }> {
    const { error } = await supabase.from('access_codes').delete().eq('id', id);
    return { error };
  },

  async listUsers(search?: string): Promise<{ data: UserProfile[]; error: any }> {
    let query = supabase
      .from('user_profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300);
    if (search && search.trim()) {
      const term = search.trim();
      query = query.or(`email.ilike.%${term}%,full_name.ilike.%${term}%`);
    }
    const { data, error } = await query;
    return { data: (data || []) as UserProfile[], error };
  },

  /** Sets a plan directly (used when an access code was handled manually). */
  async setUserPlan(userId: string, plan: PlanId, durationDays?: number, customDailyLimit?: number | null): Promise<{ error: any }> {
    const dailyLimit = plan === 'pro' ? null : (customDailyLimit ?? (plan === 'standard' ? 100 : 10));
    const updates: Record<string, any> = {
      plan,
      daily_limit: dailyLimit,
      subscription_tier: plan,
      updated_at: new Date().toISOString(),
    };
    if (plan === 'free') {
      updates.plan_expires_at = null;
    } else if (durationDays && durationDays > 0) {
      updates.plan_expires_at = new Date(Date.now() + durationDays * 86400000).toISOString();
    }
    const { error } = await supabase.from('user_profiles').update(updates).eq('id', userId);
    return { error };
  },
};

/** Human readable code, e.g. GFA-STD-7K2M-9QX4 */
export function generateAccessCode(plan: 'standard' | 'pro'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const block = (len: number) => {
    const bytes = new Uint8Array(len);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  };
  return `GFA-${plan === 'pro' ? 'PRO' : 'STD'}-${block(4)}-${block(4)}`;
}

// Database types for TypeScript
export type Database = {
  public: {
    Tables: {
      user_profiles: {
        Row: UserProfile;
        Insert: Omit<UserProfile, 'created_at' | 'updated_at'> & { created_at?: string; updated_at?: string };
        Update: Partial<UserProfile> & { updated_at?: string };
      };
    };
    Functions: {
      increment_forms_submitted: {
        Args: { user_id: string };
        Returns: UserProfile;
      };
    };
  };
};