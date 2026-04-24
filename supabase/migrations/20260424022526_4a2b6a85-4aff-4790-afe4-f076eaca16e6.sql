
-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Enums
CREATE TYPE public.app_role AS ENUM ('admin','user');
CREATE TYPE public.account_type AS ENUM ('personal','corporate');
CREATE TYPE public.tx_kind AS ENUM ('money','item','trade_request');
CREATE TYPE public.tx_status AS ENUM ('pending','accepted','declined','completed','cancelled');
CREATE TYPE public.friendship_status AS ENUM ('pending','accepted','declined','blocked');
CREATE TYPE public.group_invite_status AS ENUM ('pending','accepted','declined');

-- =========================
-- PROFILES (custom auth: username + password hash)
-- =========================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  credits NUMERIC(14,2) NOT NULL DEFAULT 0,
  account_type public.account_type NOT NULL DEFAULT 'personal',
  roblox_username TEXT,
  theme TEXT NOT NULL DEFAULT 'dark',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_profiles_username_lower ON public.profiles (lower(username));
CREATE INDEX idx_profiles_roblox ON public.profiles (lower(roblox_username));

-- =========================
-- ROLES (separate table to avoid privilege escalation)
-- =========================
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);

-- Security definer helper (avoids RLS recursion)
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role);
$$;

-- =========================
-- CATEGORIES + per-user permissions
-- =========================
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A "user category/group" — a label that bundles permissions for many users
CREATE TABLE public.user_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  -- which product categories this user-group can access
  allowed_category_ids UUID[] NOT NULL DEFAULT '{}',
  -- which product categories this user-group can CREATE products into (subset)
  manage_category_ids UUID[] NOT NULL DEFAULT '{}',
  can_chat BOOLEAN NOT NULL DEFAULT true,
  can_buy BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.user_group_members (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.user_groups(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, group_id)
);

-- Aggregate: list of category ids a user is allowed to view/buy
CREATE OR REPLACE FUNCTION public.allowed_categories_for(_user_id UUID)
RETURNS UUID[] LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT cid), '{}')::UUID[]
  FROM (
    SELECT id AS cid FROM public.categories WHERE is_default = true
    UNION
    SELECT unnest(g.allowed_category_ids) AS cid
    FROM public.user_groups g
    JOIN public.user_group_members m ON m.group_id = g.id
    WHERE m.user_id = _user_id
  ) s;
$$;

CREATE OR REPLACE FUNCTION public.manage_categories_for(_user_id UUID)
RETURNS UUID[] LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT cid), '{}')::UUID[]
  FROM (
    SELECT unnest(g.manage_category_ids) AS cid
    FROM public.user_groups g
    JOIN public.user_group_members m ON m.group_id = g.id
    WHERE m.user_id = _user_id
  ) s;
$$;

-- =========================
-- PRODUCTS
-- =========================
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(14,2) NOT NULL DEFAULT 0,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  image_url TEXT,
  image_size TEXT NOT NULL DEFAULT 'medium', -- small | medium | large
  stock_enabled BOOLEAN NOT NULL DEFAULT false,
  stock INTEGER, -- NULL means unlimited
  expiry_days INTEGER, -- NULL means no expiry
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================
-- INVENTORY (stacks)
-- =========================
CREATE TABLE public.inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  expires_at TIMESTAMPTZ, -- when whole stack expires (NULL = never)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_inv_user ON public.inventory(user_id);
CREATE INDEX idx_inv_expires ON public.inventory(expires_at);

-- =========================
-- TRANSACTIONS
-- =========================
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_user UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  kind public.tx_kind NOT NULL,
  status public.tx_status NOT NULL DEFAULT 'completed',
  amount NUMERIC(14,2),
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  quantity INTEGER,
  expires_at TIMESTAMPTZ,
  -- For trade requests: what the requester offers and asks
  offer JSONB,
  request JSONB,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================
-- FRIENDSHIPS
-- =========================
CREATE TABLE public.friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addressee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status public.friendship_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (requester_id, addressee_id)
);

-- =========================
-- CHAT GROUPS + MEMBERS + INVITES + MESSAGES
-- =========================
CREATE TABLE public.chat_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.group_members (
  group_id UUID NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE public.group_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  invited_user UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status public.group_invite_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (group_id, invited_user)
);

CREATE TABLE public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- direct: recipient_id; group: group_id
  recipient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  body TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ( (recipient_id IS NOT NULL) <> (group_id IS NOT NULL) )
);
CREATE INDEX idx_msg_dm ON public.messages(sender_id, recipient_id, created_at DESC);
CREATE INDEX idx_msg_group ON public.messages(group_id, created_at DESC);

-- =========================
-- SITE SETTINGS (branding)
-- =========================
CREATE TABLE public.site_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name TEXT NOT NULL DEFAULT 'Anything',
  logo_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.site_settings (id, site_name) VALUES (1, 'Anything');

-- =========================
-- SALARIES
-- =========================
CREATE TABLE public.salaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL,
  interval_days INTEGER NOT NULL CHECK (interval_days > 0),
  next_payout_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '1 day'),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================
-- ENABLE RLS
-- =========================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salaries ENABLE ROW LEVEL SECURITY;

-- This app uses CUSTOM auth (username/password) handled in server functions
-- with the service-role key. RLS policies below intentionally lock down direct
-- anon access; ALL data flows through server functions / supabaseAdmin.

-- Public-readable settings (used by the public site shell)
CREATE POLICY "settings readable by all"
ON public.site_settings FOR SELECT
USING (true);

-- =========================
-- SEED: admin user + default category + default user group
-- =========================
INSERT INTO public.profiles (username, password_hash, display_name, account_type)
VALUES ('admin', crypt('mmttt123', gen_salt('bf')), 'Administrador', 'corporate')
ON CONFLICT (username) DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin' FROM public.profiles WHERE username = 'admin'
ON CONFLICT DO NOTHING;

INSERT INTO public.categories (name, is_default) VALUES ('Geral', true)
ON CONFLICT (name) DO NOTHING;

-- Storage bucket for product images, avatars, chat attachments
INSERT INTO storage.buckets (id, name, public)
VALUES ('media','media', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "media public read" ON storage.objects
FOR SELECT USING (bucket_id = 'media');

CREATE POLICY "media public write" ON storage.objects
FOR INSERT WITH CHECK (bucket_id = 'media');

CREATE POLICY "media public update" ON storage.objects
FOR UPDATE USING (bucket_id = 'media');

CREATE POLICY "media public delete" ON storage.objects
FOR DELETE USING (bucket_id = 'media');
