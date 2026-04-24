ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS roblox_bank TEXT;

CREATE OR REPLACE FUNCTION public.admin_create_profile(_username text, _password text, _account_type account_type DEFAULT 'personal'::account_type, _roblox_username text DEFAULT NULL::text, _credits numeric DEFAULT 0, _roblox_bank text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE _id UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = lower(_username)) THEN
    RAISE EXCEPTION 'Nome de usuário já existe';
  END IF;
  INSERT INTO public.profiles (username, password_hash, display_name, account_type, roblox_username, roblox_bank, credits)
  VALUES (
    _username,
    crypt(_password, gen_salt('bf')),
    _username,
    _account_type,
    NULLIF(_roblox_username, ''),
    NULLIF(_roblox_bank, ''),
    COALESCE(_credits, 0)
  )
  RETURNING id INTO _id;
  INSERT INTO public.user_roles (user_id, role) VALUES (_id, 'user');
  RETURN _id;
END $function$;