
-- ============ TRADES ============
CREATE TYPE public.trade_status AS ENUM ('pending','accepted','declined','cancelled','locked','completed','expired');

CREATE TABLE public.trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  initiator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_id   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status public.trade_status NOT NULL DEFAULT 'pending',
  initiator_accepted BOOLEAN NOT NULL DEFAULT false,
  partner_accepted   BOOLEAN NOT NULL DEFAULT false,
  locked_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_by UUID,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (initiator_id <> partner_id)
);
CREATE INDEX idx_trades_parties ON public.trades(initiator_id, partner_id, status);
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.trade_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id UUID NOT NULL REFERENCES public.trades(id) ON DELETE CASCADE,
  user_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('money','item')),
  amount NUMERIC,
  inventory_id UUID REFERENCES public.inventory(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id),
  quantity INTEGER,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_trade_offers_trade ON public.trade_offers(trade_id);
ALTER TABLE public.trade_offers ENABLE ROW LEVEL SECURITY;

-- ============ TAXES ============
CREATE TABLE public.tax_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  interval_days INTEGER NOT NULL CHECK (interval_days >= 1), -- a cada X dias gera uma nova cobrança
  due_days INTEGER NOT NULL CHECK (due_days >= 1),           -- prazo para pagar antes de virar atrasado
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.tax_definitions ENABLE ROW LEVEL SECURITY;

-- Alvos: por grupo de permissão ou por user específico
CREATE TABLE public.tax_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_id UUID NOT NULL REFERENCES public.tax_definitions(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.user_groups(id) ON DELETE CASCADE,
  user_id  UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  CHECK ((group_id IS NOT NULL)::int + (user_id IS NOT NULL)::int = 1)
);
CREATE INDEX idx_tax_targets_tax ON public.tax_targets(tax_id);

-- Cobranças geradas
CREATE TYPE public.tax_charge_status AS ENUM ('pending','paid','overdue');

CREATE TABLE public.tax_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_id  UUID NOT NULL REFERENCES public.tax_definitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount  NUMERIC NOT NULL,
  status public.tax_charge_status NOT NULL DEFAULT 'pending',
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_at    TIMESTAMPTZ NOT NULL,
  paid_at   TIMESTAMPTZ
);
CREATE INDEX idx_tax_charges_user ON public.tax_charges(user_id, status);
CREATE INDEX idx_tax_charges_tax ON public.tax_charges(tax_id);
ALTER TABLE public.tax_charges ENABLE ROW LEVEL SECURITY;

-- ============ GROUP ROLES (chat) ============
ALTER TABLE public.group_members
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  ADD COLUMN IF NOT EXISTS muted BOOLEAN NOT NULL DEFAULT false;

-- Owner sempre é admin
UPDATE public.group_members gm
SET role = 'admin'
FROM public.chat_groups g
WHERE gm.group_id = g.id AND gm.user_id = g.owner_id;

-- Marcar owner como admin no INSERT
CREATE OR REPLACE FUNCTION public.ensure_owner_admin()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.user_id = (SELECT owner_id FROM public.chat_groups WHERE id = NEW.group_id) THEN
    NEW.role := 'admin';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_ensure_owner_admin ON public.group_members;
CREATE TRIGGER trg_ensure_owner_admin
BEFORE INSERT ON public.group_members
FOR EACH ROW EXECUTE FUNCTION public.ensure_owner_admin();

-- ============ TRADE FUNCTIONS ============
CREATE OR REPLACE FUNCTION public.execute_trade(_trade_id UUID)
RETURNS public.trades
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t public.trades;
  off public.trade_offers;
  src_inv public.inventory;
  recipient UUID;
  total_money NUMERIC;
BEGIN
  SELECT * INTO t FROM public.trades WHERE id = _trade_id FOR UPDATE;
  IF NOT FOUND OR t.status NOT IN ('locked') THEN
    RAISE EXCEPTION 'Troca não está pronta para execução';
  END IF;

  -- Validar saldos
  SELECT COALESCE(SUM(amount),0) INTO total_money FROM public.trade_offers WHERE trade_id=_trade_id AND user_id=t.initiator_id AND kind='money';
  IF total_money > 0 AND (SELECT credits FROM public.profiles WHERE id=t.initiator_id FOR UPDATE) < total_money THEN
    RAISE EXCEPTION 'Saldo insuficiente do iniciador';
  END IF;
  SELECT COALESCE(SUM(amount),0) INTO total_money FROM public.trade_offers WHERE trade_id=_trade_id AND user_id=t.partner_id AND kind='money';
  IF total_money > 0 AND (SELECT credits FROM public.profiles WHERE id=t.partner_id FOR UPDATE) < total_money THEN
    RAISE EXCEPTION 'Saldo insuficiente do parceiro';
  END IF;

  -- Aplicar ofertas
  FOR off IN SELECT * FROM public.trade_offers WHERE trade_id = _trade_id LOOP
    recipient := CASE WHEN off.user_id = t.initiator_id THEN t.partner_id ELSE t.initiator_id END;
    IF off.kind = 'money' THEN
      UPDATE public.profiles SET credits = credits - off.amount WHERE id = off.user_id;
      UPDATE public.profiles SET credits = credits + off.amount WHERE id = recipient;
      INSERT INTO public.transactions(from_user,to_user,kind,status,amount,note)
        VALUES (off.user_id, recipient, 'money','completed', off.amount, 'Troca');
    ELSIF off.kind = 'item' AND off.inventory_id IS NOT NULL THEN
      SELECT * INTO src_inv FROM public.inventory WHERE id = off.inventory_id FOR UPDATE;
      IF NOT FOUND OR src_inv.user_id <> off.user_id OR src_inv.quantity < off.quantity THEN
        RAISE EXCEPTION 'Item indisponível';
      END IF;
      IF src_inv.quantity = off.quantity THEN
        DELETE FROM public.inventory WHERE id = src_inv.id;
      ELSE
        UPDATE public.inventory SET quantity = quantity - off.quantity WHERE id = src_inv.id;
      END IF;
      -- Inserir no destinatário (stack se sem validade)
      IF src_inv.expires_at IS NULL THEN
        IF EXISTS (SELECT 1 FROM public.inventory WHERE user_id=recipient AND product_id=src_inv.product_id AND expires_at IS NULL) THEN
          UPDATE public.inventory SET quantity = quantity + off.quantity
            WHERE user_id=recipient AND product_id=src_inv.product_id AND expires_at IS NULL;
        ELSE
          INSERT INTO public.inventory(user_id,product_id,quantity) VALUES(recipient, src_inv.product_id, off.quantity);
        END IF;
      ELSE
        INSERT INTO public.inventory(user_id,product_id,quantity,expires_at) VALUES(recipient, src_inv.product_id, off.quantity, src_inv.expires_at);
      END IF;
      INSERT INTO public.transactions(from_user,to_user,kind,status,amount,product_id,quantity,expires_at,note)
        VALUES (off.user_id, recipient,'item','completed',NULL, src_inv.product_id, off.quantity, src_inv.expires_at, 'Troca');
    END IF;
  END LOOP;

  UPDATE public.trades SET status='completed', completed_at = now(), updated_at = now() WHERE id = _trade_id;
  SELECT * INTO t FROM public.trades WHERE id = _trade_id;
  RETURN t;
END $$;

-- ============ TAX FUNCTIONS ============
-- Helper: lista usuários alvo de um imposto
CREATE OR REPLACE FUNCTION public.tax_target_users(_tax_id UUID)
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT u FROM (
    SELECT user_id AS u FROM public.tax_targets WHERE tax_id = _tax_id AND user_id IS NOT NULL
    UNION
    SELECT m.user_id AS u
    FROM public.tax_targets tt
    JOIN public.user_group_members m ON m.group_id = tt.group_id
    WHERE tt.tax_id = _tax_id AND tt.group_id IS NOT NULL
  ) s;
$$;

-- Gera cobranças pendentes para impostos ativos (chamado periodicamente)
CREATE OR REPLACE FUNCTION public.process_tax_cycles()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d public.tax_definitions;
  uid UUID;
  last_charge TIMESTAMPTZ;
  n INTEGER := 0;
BEGIN
  -- Marca atrasados
  UPDATE public.tax_charges SET status='overdue'
  WHERE status='pending' AND due_at < now();

  FOR d IN SELECT * FROM public.tax_definitions WHERE active LOOP
    FOR uid IN SELECT * FROM public.tax_target_users(d.id) LOOP
      SELECT MAX(issued_at) INTO last_charge FROM public.tax_charges
        WHERE tax_id = d.id AND user_id = uid;
      -- Não criar se ainda existe pendente/atrasado
      IF EXISTS (SELECT 1 FROM public.tax_charges WHERE tax_id=d.id AND user_id=uid AND status IN ('pending','overdue')) THEN
        CONTINUE;
      END IF;
      IF last_charge IS NULL OR last_charge + make_interval(days => d.interval_days) <= now() THEN
        INSERT INTO public.tax_charges(tax_id, user_id, amount, due_at)
          VALUES (d.id, uid, d.amount, now() + make_interval(days => d.due_days));
        n := n + 1;
      END IF;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;

-- Pagar uma cobrança
CREATE OR REPLACE FUNCTION public.pay_tax_charge(_charge_id UUID, _user_id UUID)
RETURNS public.tax_charges LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.tax_charges;
  bal NUMERIC;
BEGIN
  SELECT * INTO c FROM public.tax_charges WHERE id = _charge_id FOR UPDATE;
  IF NOT FOUND OR c.user_id <> _user_id THEN RAISE EXCEPTION 'Cobrança inválida'; END IF;
  IF c.status = 'paid' THEN RAISE EXCEPTION 'Já pago'; END IF;
  SELECT credits INTO bal FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF bal < c.amount THEN RAISE EXCEPTION 'Saldo insuficiente'; END IF;
  UPDATE public.profiles SET credits = credits - c.amount WHERE id = _user_id;
  UPDATE public.tax_charges SET status='paid', paid_at = now() WHERE id = _charge_id;
  INSERT INTO public.transactions(from_user, to_user, kind, status, amount, note)
    VALUES (_user_id, NULL, 'money','completed', c.amount, 'Imposto: ' || (SELECT name FROM public.tax_definitions WHERE id=c.tax_id));
  SELECT * INTO c FROM public.tax_charges WHERE id = _charge_id;
  RETURN c;
END $$;

-- ============ Realtime publication ============
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;
ALTER PUBLICATION supabase_realtime ADD TABLE public.group_invites;
ALTER PUBLICATION supabase_realtime ADD TABLE public.group_members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.trades;
ALTER PUBLICATION supabase_realtime ADD TABLE public.trade_offers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tax_charges;
