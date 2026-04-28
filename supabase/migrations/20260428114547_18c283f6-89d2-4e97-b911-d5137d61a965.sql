-- =========================================================
-- 1) REMOVER CHAT + AMIZADES
-- =========================================================
DROP TABLE IF EXISTS public.messages CASCADE;
DROP TABLE IF EXISTS public.group_invites CASCADE;
DROP TABLE IF EXISTS public.group_members CASCADE;
DROP TABLE IF EXISTS public.chat_groups CASCADE;
DROP TABLE IF EXISTS public.friendships CASCADE;
DROP TYPE IF EXISTS public.friendship_status CASCADE;
DROP TYPE IF EXISTS public.group_invite_status CASCADE;

-- Remover trigger/função do owner-admin que dependiam de chat_groups
DROP FUNCTION IF EXISTS public.ensure_owner_admin() CASCADE;

-- A coluna can_chat de user_groups vira inútil, mas mantemos pra não quebrar código existente
-- (será simplesmente ignorada). Podemos remover depois se quisermos.

-- =========================================================
-- 2) SALÁRIOS POR GRUPO
-- =========================================================
ALTER TABLE public.salaries
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS group_id UUID;

ALTER TABLE public.salaries
  DROP CONSTRAINT IF EXISTS salaries_target_check;
ALTER TABLE public.salaries
  ADD CONSTRAINT salaries_target_check
  CHECK ((user_id IS NOT NULL) <> (group_id IS NOT NULL));

CREATE OR REPLACE FUNCTION public.process_due_salaries()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE n INT := 0; r record; m record;
BEGIN
  FOR r IN SELECT * FROM public.salaries WHERE active AND next_payout_at <= now() FOR UPDATE LOOP
    IF r.user_id IS NOT NULL THEN
      UPDATE public.profiles SET credits = credits + r.amount WHERE id = r.user_id;
      INSERT INTO public.transactions (from_user, to_user, kind, status, amount, note)
        VALUES (NULL, r.user_id, 'money', 'completed', r.amount, 'Salário automático');
      n := n + 1;
    ELSIF r.group_id IS NOT NULL THEN
      FOR m IN SELECT user_id FROM public.user_group_members WHERE group_id = r.group_id LOOP
        UPDATE public.profiles SET credits = credits + r.amount WHERE id = m.user_id;
        INSERT INTO public.transactions (from_user, to_user, kind, status, amount, note)
          VALUES (NULL, m.user_id, 'money', 'completed', r.amount, 'Salário automático (grupo)');
        n := n + 1;
      END LOOP;
    END IF;
    UPDATE public.salaries SET next_payout_at = now() + make_interval(days => r.interval_days) WHERE id = r.id;
  END LOOP;
  RETURN n;
END $$;

-- =========================================================
-- 3) PRODUTOS COM TIPO + SLOT DE EQUIPAMENTO
-- =========================================================
DO $$ BEGIN
  CREATE TYPE public.item_type AS ENUM ('normal', 'equipment');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.equip_slot AS ENUM (
    'head', 'hair', 'neck', 'shoulders',
    'torso', 'shirt', 'waist', 'legs',
    'hand_left', 'hand_right',
    'tool_1', 'tool_2'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS item_type public.item_type NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS equip_slot public.equip_slot;

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_equip_slot_check;
ALTER TABLE public.products
  ADD CONSTRAINT products_equip_slot_check
  CHECK (
    (item_type = 'normal' AND equip_slot IS NULL)
    OR (item_type = 'equipment' AND equip_slot IS NOT NULL)
  );

-- =========================================================
-- 4) TABELA DE ITENS EQUIPADOS
-- =========================================================
CREATE TABLE IF NOT EXISTS public.equipped_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  slot public.equip_slot NOT NULL,
  product_id UUID NOT NULL,
  expires_at TIMESTAMPTZ,
  equipped_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, slot)
);

ALTER TABLE public.equipped_items ENABLE ROW LEVEL SECURITY;
-- (não precisa de policy: tudo passa por server functions com service role)

CREATE INDEX IF NOT EXISTS equipped_items_user_idx ON public.equipped_items(user_id);

-- =========================================================
-- 5) RPCs PARA EQUIPAR / DESEQUIPAR
-- =========================================================
CREATE OR REPLACE FUNCTION public.equip_item(_user_id UUID, _inventory_id UUID)
RETURNS public.equipped_items
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  inv public.inventory;
  prod public.products;
  prev public.equipped_items;
  result public.equipped_items;
  existing_id UUID;
BEGIN
  SELECT * INTO inv FROM public.inventory WHERE id = _inventory_id FOR UPDATE;
  IF NOT FOUND OR inv.user_id <> _user_id THEN RAISE EXCEPTION 'Item não pertence a você'; END IF;
  SELECT * INTO prod FROM public.products WHERE id = inv.product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
  IF prod.item_type <> 'equipment' OR prod.equip_slot IS NULL THEN
    RAISE EXCEPTION 'Item não é equipável';
  END IF;

  -- Desequipar item atual no slot (volta pro inventário)
  SELECT * INTO prev FROM public.equipped_items
    WHERE user_id = _user_id AND slot = prod.equip_slot;
  IF FOUND THEN
    -- Devolve ao inventário (faz stack se sem validade)
    IF prev.expires_at IS NULL THEN
      SELECT id INTO existing_id FROM public.inventory
        WHERE user_id = _user_id AND product_id = prev.product_id AND expires_at IS NULL LIMIT 1;
      IF existing_id IS NOT NULL THEN
        UPDATE public.inventory SET quantity = quantity + 1 WHERE id = existing_id;
      ELSE
        INSERT INTO public.inventory(user_id, product_id, quantity) VALUES (_user_id, prev.product_id, 1);
      END IF;
    ELSE
      INSERT INTO public.inventory(user_id, product_id, quantity, expires_at)
        VALUES (_user_id, prev.product_id, 1, prev.expires_at);
    END IF;
    DELETE FROM public.equipped_items WHERE id = prev.id;
  END IF;

  -- Tirar 1 do inventário
  IF inv.quantity <= 1 THEN
    DELETE FROM public.inventory WHERE id = inv.id;
  ELSE
    UPDATE public.inventory SET quantity = quantity - 1 WHERE id = inv.id;
  END IF;

  INSERT INTO public.equipped_items(user_id, slot, product_id, expires_at)
    VALUES (_user_id, prod.equip_slot, inv.product_id, inv.expires_at)
    RETURNING * INTO result;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.unequip_item(_user_id UUID, _slot public.equip_slot)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  eq public.equipped_items;
  existing_id UUID;
BEGIN
  SELECT * INTO eq FROM public.equipped_items WHERE user_id = _user_id AND slot = _slot;
  IF NOT FOUND THEN RETURN; END IF;
  IF eq.expires_at IS NULL THEN
    SELECT id INTO existing_id FROM public.inventory
      WHERE user_id = _user_id AND product_id = eq.product_id AND expires_at IS NULL LIMIT 1;
    IF existing_id IS NOT NULL THEN
      UPDATE public.inventory SET quantity = quantity + 1 WHERE id = existing_id;
    ELSE
      INSERT INTO public.inventory(user_id, product_id, quantity) VALUES (_user_id, eq.product_id, 1);
    END IF;
  ELSE
    -- Se já expirou, apenas joga fora (não retorna ao inventário)
    IF eq.expires_at > now() THEN
      INSERT INTO public.inventory(user_id, product_id, quantity, expires_at)
        VALUES (_user_id, eq.product_id, 1, eq.expires_at);
    END IF;
  END IF;
  DELETE FROM public.equipped_items WHERE id = eq.id;
END $$;

-- Limpa equipados que expiraram (chamado junto com expire_old_stacks)
CREATE OR REPLACE FUNCTION public.expire_old_stacks()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE n INT; m INT;
BEGIN
  DELETE FROM public.inventory WHERE expires_at IS NOT NULL AND expires_at < now();
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM public.equipped_items WHERE expires_at IS NOT NULL AND expires_at < now();
  GET DIAGNOSTICS m = ROW_COUNT;
  RETURN n + m;
END $$;