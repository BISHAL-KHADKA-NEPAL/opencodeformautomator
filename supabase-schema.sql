-- Supabase Database Schema for Google Form Automator
-- Run this in Supabase SQL Editor (https://supabase.com/dashboard/project/tbffsfwodxcqhsjinztv/sql)

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- User profiles table
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  subscription_tier TEXT DEFAULT 'free' CHECK (subscription_tier IN ('free', 'pro', 'enterprise')),
  forms_submitted_this_month INTEGER DEFAULT 0,
  monthly_form_limit INTEGER DEFAULT 100,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  subscription_status TEXT,
  subscription_current_period_end TIMESTAMPTZ
);

-- Enable Row Level Security (RLS)
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Policies for user_profiles
-- Users can view their own profile
CREATE POLICY "Users can view own profile" ON public.user_profiles
  FOR SELECT USING (auth.uid() = id);

-- Users can insert their own profile (after signup)
CREATE POLICY "Users can insert own profile" ON public.user_profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" ON public.user_profiles
  FOR UPDATE USING (auth.uid() = id);

-- Function to automatically create profile on user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, avatar_url, created_at, updated_at)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'avatar_url',
    NOW(),
    NOW()
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to create profile on signup
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Function to increment forms submitted count
CREATE OR REPLACE FUNCTION public.increment_forms_submitted(user_id UUID)
RETURNS public.user_profiles AS $$
DECLARE
  updated_profile public.user_profiles;
BEGIN
  UPDATE public.user_profiles
  SET 
    forms_submitted_this_month = forms_submitted_this_month + 1,
    updated_at = NOW()
  WHERE id = user_id
  RETURNING * INTO updated_profile;
  
  RETURN updated_profile;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to reset monthly form count (run via cron job)
CREATE OR REPLACE FUNCTION public.reset_monthly_form_counts()
RETURNS VOID AS $$
BEGIN
  UPDATE public.user_profiles
  SET 
    forms_submitted_this_month = 0,
    updated_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Form submissions table (for tracking)
CREATE TABLE IF NOT EXISTS public.form_submissions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  form_url TEXT NOT NULL,
  form_title TEXT,
  persona_id TEXT,
  persona_name TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'failed', 'partial')),
  response_data JSONB,
  error_message TEXT,
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS for form_submissions
ALTER TABLE public.form_submissions ENABLE ROW LEVEL SECURITY;

-- Policies for form_submissions
CREATE POLICY "Users can view own submissions" ON public.form_submissions
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own submissions" ON public.form_submissions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own submissions" ON public.form_submissions
  FOR UPDATE USING (auth.uid() = user_id);

-- Index for faster queries
CREATE INDEX IF NOT EXISTS idx_form_submissions_user_id ON public.form_submissions(user_id);
CREATE INDEX IF NOT EXISTS idx_form_submissions_created_at ON public.form_submissions(created_at DESC);

-- Personas table (for saving generated personas)
CREATE TABLE IF NOT EXISTS public.saved_personas (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  archetype TEXT,
  demographics JSONB,
  behaviors TEXT,
  mindset TEXT,
  pain_points TEXT,
  answers JSONB,
  form_questions JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS for saved_personas
ALTER TABLE public.saved_personas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own personas" ON public.saved_personas
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own personas" ON public.saved_personas
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own personas" ON public.saved_personas
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own personas" ON public.saved_personas
  FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_saved_personas_user_id ON public.saved_personas(user_id);

-- Forms table (for saving extracted form structures)
CREATE TABLE IF NOT EXISTS public.saved_forms (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  form_url TEXT NOT NULL,
  form_title TEXT,
  form_description TEXT,
  sections JSONB,
  questions JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.saved_forms ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own forms" ON public.saved_forms
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own forms" ON public.saved_forms
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own forms" ON public.saved_forms
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own forms" ON public.saved_forms
  FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_saved_forms_user_id ON public.saved_forms(user_id);

-- Grant permissions
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON public.user_profiles TO authenticated;
GRANT ALL ON public.form_submissions TO authenticated;
GRANT ALL ON public.saved_personas TO authenticated;
GRANT ALL ON public.saved_forms TO authenticated;