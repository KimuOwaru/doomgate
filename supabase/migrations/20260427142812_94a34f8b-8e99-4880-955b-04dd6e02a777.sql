ALTER TABLE public.site_settings ADD COLUMN IF NOT EXISTS bloxlink_guild_id text;
UPDATE public.site_settings SET bloxlink_guild_id = COALESCE(bloxlink_guild_id, '1445106815728881898') WHERE id = 1;