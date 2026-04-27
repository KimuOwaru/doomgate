-- Make password optional (Discord-only accounts won't have one)
ALTER TABLE public.profiles ALTER COLUMN password_hash DROP NOT NULL;

-- Add Discord/Bloxlink fields
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS discord_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS discord_username TEXT,
  ADD COLUMN IF NOT EXISTS bloxlink_verified_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_profiles_discord_id ON public.profiles(discord_id);

-- Find profile by discord id
CREATE OR REPLACE FUNCTION public.find_profile_by_discord(_discord_id TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.profiles WHERE discord_id = _discord_id LIMIT 1;
$$;

-- Create profile linked to a discord account + roblox username
-- Auto-generates a unique username when needed
CREATE OR REPLACE FUNCTION public.create_profile_from_discord(
  _discord_id TEXT,
  _discord_username TEXT,
  _roblox_username TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  _id UUID;
  _candidate TEXT;
  _suffix INT := 0;
BEGIN
  -- pick a base username: prefer roblox, fallback to discord
  _candidate := COALESCE(NULLIF(_roblox_username, ''), NULLIF(_discord_username, ''), 'user');
  -- sanitize (alphanumeric + underscore)
  _candidate := regexp_replace(_candidate, '[^a-zA-Z0-9_]', '_', 'g');
  IF length(_candidate) < 3 THEN _candidate := _candidate || '_user'; END IF;

  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = lower(
    CASE WHEN _suffix = 0 THEN _candidate ELSE _candidate || _suffix::text END
  )) LOOP
    _suffix := _suffix + 1;
  END LOOP;

  IF _suffix > 0 THEN _candidate := _candidate || _suffix::text; END IF;

  INSERT INTO public.profiles (
    username, display_name, account_type, roblox_username,
    discord_id, discord_username, bloxlink_verified_at, credits
  ) VALUES (
    _candidate,
    COALESCE(NULLIF(_roblox_username, ''), _candidate),
    'personal',
    NULLIF(_roblox_username, ''),
    _discord_id,
    NULLIF(_discord_username, ''),
    now(),
    0
  ) RETURNING id INTO _id;

  INSERT INTO public.user_roles (user_id, role) VALUES (_id, 'user');
  RETURN _id;
END $$;

-- Re-verify / update an existing profile's roblox link
CREATE OR REPLACE FUNCTION public.reverify_bloxlink(
  _user_id UUID,
  _discord_id TEXT,
  _discord_username TEXT,
  _roblox_username TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET discord_id = _discord_id,
      discord_username = NULLIF(_discord_username, ''),
      roblox_username = NULLIF(_roblox_username, ''),
      bloxlink_verified_at = now(),
      updated_at = now()
  WHERE id = _user_id;
END $$;