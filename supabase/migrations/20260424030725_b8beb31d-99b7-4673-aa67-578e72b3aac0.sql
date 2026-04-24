CREATE OR REPLACE FUNCTION public.admin_create_profile(
  _username text,
  _password text,
  _account_type public.account_type DEFAULT 'personal',
  _roblox_username text DEFAULT NULL,
  _credits numeric DEFAULT 0
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE _id UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = lower(_username)) THEN
    RAISE EXCEPTION 'Nome de usuário já existe';
  END IF;
  INSERT INTO public.profiles (username, password_hash, display_name, account_type, roblox_username, credits)
  VALUES (
    _username,
    crypt(_password, gen_salt('bf')),
    _username,
    _account_type,
    NULLIF(_roblox_username, ''),
    COALESCE(_credits, 0)
  )
  RETURNING id INTO _id;
  INSERT INTO public.user_roles (user_id, role) VALUES (_id, 'user');
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_password(
  _user_id uuid,
  _new_password text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
BEGIN
  UPDATE public.profiles
  SET password_hash = crypt(_new_password, gen_salt('bf')),
      updated_at = now()
  WHERE id = _user_id;
END $$;