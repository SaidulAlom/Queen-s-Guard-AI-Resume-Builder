-- QueensGuard Resume AI — migration 02: profiles, templates, resumes and ownership data.

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  locale text NOT NULL DEFAULT 'en-IN',
  country text NOT NULL DEFAULT 'IN',
  age_confirmed boolean NOT NULL DEFAULT false,
  referral_code text NOT NULL UNIQUE,
  referred_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deletion_pending', 'deleted')),
  ai_provider_preference text NOT NULL DEFAULT 'gemini' CHECK (ai_provider_preference IN ('gemini', 'openai', 'anthropic')),
  marketing_opt_in boolean NOT NULL DEFAULT false,
  onboarding_completed_at timestamptz,
  deletion_requested_at timestamptz,
  scheduled_deletion_at timestamptz,
  guest_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'support', 'admin', 'org_admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
CREATE INDEX user_roles_user_idx ON public.user_roles (user_id);

CREATE TABLE public.consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('ai_processing', 'marketing', 'analytics', 'terms_acceptance')),
  provider text CHECK (provider IS NULL OR provider IN ('gemini', 'openai', 'anthropic')),
  policy_version text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consents_user_purpose_idx ON public.consents (user_id, purpose, provider, withdrawn_at);

CREATE TABLE public.resume_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  class text NOT NULL CHECK (class IN ('ATS', 'Visual')),
  layout text NOT NULL DEFAULT 'single' CHECK (layout IN ('single', 'sidebar-left', 'sidebar-right', 'two-column')),
  tier text NOT NULL DEFAULT 'pro' CHECK (tier IN ('free', 'pro')),
  tagline text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  best_for text[] NOT NULL DEFAULT '{}',
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_mvp boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX resume_templates_active_sort_idx ON public.resume_templates (active, sort_order);

CREATE TABLE public.resumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Untitled resume',
  template_id uuid NOT NULL REFERENCES public.resume_templates(id),
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  design jsonb NOT NULL DEFAULT '{}'::jsonb,
  paper text NOT NULL DEFAULT 'A4' CHECK (paper IN ('A4', 'Letter')),
  language text NOT NULL DEFAULT 'en',
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  parent_id uuid REFERENCES public.resumes(id) ON DELETE SET NULL,
  is_primary boolean NOT NULL DEFAULT false,
  last_downloaded_at timestamptz,
  last_edited_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX resumes_user_active_idx ON public.resumes (user_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX resumes_user_deleted_idx ON public.resumes (user_id, deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE public.resume_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resume_id uuid NOT NULL REFERENCES public.resumes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  version integer NOT NULL,
  title text NOT NULL,
  content jsonb NOT NULL,
  design jsonb NOT NULL,
  label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resume_id, version)
);
CREATE INDEX resume_versions_resume_idx ON public.resume_versions (resume_id, version DESC);

CREATE TABLE public.facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resume_id uuid NOT NULL REFERENCES public.resumes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fact_key text NOT NULL,
  type text NOT NULL,
  value jsonb NOT NULL,
  source text NOT NULL CHECK (source IN ('typed', 'imported', 'confirmed')),
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resume_id, fact_key)
);
CREATE INDEX facts_resume_idx ON public.facts (resume_id);

CREATE TABLE public.uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket text NOT NULL DEFAULT 'resume-imports',
  path text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime text NOT NULL,
  size integer NOT NULL CHECK (size >= 0 AND size <= 5242880),
  pages integer,
  pages_estimated boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'extracting', 'ready', 'reviewed', 'failed', 'deleted')),
  extracted_text text,
  draft_content jsonb,
  consent_id uuid REFERENCES public.consents(id) ON DELETE SET NULL,
  method text,
  error_code text,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  cleaned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX uploads_user_idx ON public.uploads (user_id, created_at DESC);
CREATE INDEX uploads_expiry_idx ON public.uploads (expires_at) WHERE cleaned_at IS NULL;
