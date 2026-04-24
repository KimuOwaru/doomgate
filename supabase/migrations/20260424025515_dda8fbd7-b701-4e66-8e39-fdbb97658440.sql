CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Recreate functions with extensions schema in search_path so crypt/gen_salt resolve
CREATE OR REPLACE FUNCTION public.verify_login(_username text, _password text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE _id UUID;
BEGIN
  SELECT id INTO _id
  FROM public.profiles
  WHERE lower(username) = lower(_username)
    AND password_hash = crypt(_password, password_hash)
  LIMIT 1;
  RETURN _id;
END $function$;

CREATE OR REPLACE FUNCTION public.create_profile(_username text, _password text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE _id UUID;
BEGIN
  INSERT INTO public.profiles (username, password_hash, display_name)
  VALUES (_username, crypt(_password, gen_salt('bf')), _username)
  RETURNING id INTO _id;
  INSERT INTO public.user_roles (user_id, role) VALUES (_id, 'user');
  RETURN _id;
END $function$;

-- Reset admin password so login works (user 'admin' / pass 'mmttt123')
UPDATE public.profiles
SET password_hash = crypt('mmttt123', gen_salt('bf'))
WHERE lower(username) = 'admin';