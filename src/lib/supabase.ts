import { createClient } from '@supabase/supabase-js';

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
  subscription_tier?: 'free' | 'pro' | 'enterprise';
  forms_submitted_this_month?: number;
  monthly_form_limit?: number;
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

  // Increment forms submitted count
  async incrementFormsSubmitted(userId: string): Promise<{ data: UserProfile | null; error: any }> {
    const { data, error } = await supabase.rpc('increment_forms_submitted', { user_id: userId });
    return { data, error };
  },

  // Check if user can submit more forms
  async canSubmitForm(userId: string): Promise<{ canSubmit: boolean; error: any }> {
    const { data: profile, error } = await this.getProfile(userId);
    if (error || !profile) return { canSubmit: false, error };
    
    const canSubmit = (profile.forms_submitted_this_month || 0) < (profile.monthly_form_limit || 100);
    return { canSubmit, error: null };
  },
};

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