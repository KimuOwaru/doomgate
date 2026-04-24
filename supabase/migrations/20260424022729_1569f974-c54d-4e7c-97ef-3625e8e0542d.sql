
-- Login: returns user id if password matches
CREATE OR REPLACE FUNCTION public.verify_login(_username TEXT, _password TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID;
BEGIN
  SELECT id INTO _id
  FROM public.profiles
  WHERE lower(username) = lower(_username)
    AND password_hash = crypt(_password, password_hash)
  LIMIT 1;
  RETURN _id;
END $$;

-- Create profile and return id
CREATE OR REPLACE FUNCTION public.create_profile(_username TEXT, _password TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID;
BEGIN
  INSERT INTO public.profiles (username, password_hash, display_name)
  VALUES (_username, crypt(_password, gen_salt('bf')), _username)
  RETURNING id INTO _id;
  -- new users get the basic 'user' role
  INSERT INTO public.user_roles (user_id, role) VALUES (_id, 'user');
  RETURN _id;
END $$;

-- Buy `quantity` units of product. Money & stock checked atomically.
CREATE OR REPLACE FUNCTION public.purchase_product(_user_id UUID, _product_id UUID, _quantity INT)
RETURNS public.inventory LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p public.products;
  u public.profiles;
  total NUMERIC;
  inv public.inventory;
  exp_at TIMESTAMPTZ;
  existing_id UUID;
BEGIN
  IF _quantity IS NULL OR _quantity <= 0 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  SELECT * INTO p FROM public.products WHERE id = _product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
  SELECT * INTO u FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado'; END IF;

  IF p.stock_enabled THEN
    IF p.stock IS NULL OR p.stock < _quantity THEN
      RAISE EXCEPTION 'Estoque insuficiente';
    END IF;
  END IF;

  total := p.price * _quantity;
  IF u.credits < total THEN RAISE EXCEPTION 'Créditos insuficientes'; END IF;

  UPDATE public.profiles SET credits = credits - total WHERE id = _user_id;
  IF p.stock_enabled THEN
    UPDATE public.products SET stock = stock - _quantity WHERE id = _product_id;
  END IF;

  IF p.expiry_days IS NOT NULL THEN
    exp_at := now() + make_interval(days => p.expiry_days);
    INSERT INTO public.inventory (user_id, product_id, quantity, expires_at)
    VALUES (_user_id, _product_id, _quantity, exp_at)
    RETURNING * INTO inv;
  ELSE
    SELECT id INTO existing_id FROM public.inventory
      WHERE user_id = _user_id AND product_id = _product_id AND expires_at IS NULL
      LIMIT 1;
    IF existing_id IS NOT NULL THEN
      UPDATE public.inventory SET quantity = quantity + _quantity
        WHERE id = existing_id RETURNING * INTO inv;
    ELSE
      INSERT INTO public.inventory (user_id, product_id, quantity)
      VALUES (_user_id, _product_id, _quantity) RETURNING * INTO inv;
    END IF;
  END IF;

  INSERT INTO public.transactions (from_user, to_user, kind, status, amount, product_id, quantity, expires_at, note)
  VALUES (_user_id, NULL, 'item', 'completed', total, _product_id, _quantity, exp_at, 'Compra na loja');
  RETURN inv;
END $$;

-- Money transfer between accounts (requires sufficient balance)
CREATE OR REPLACE FUNCTION public.transfer_money(_from UUID, _to UUID, _amount NUMERIC, _note TEXT DEFAULT NULL)
RETURNS public.transactions LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE bal NUMERIC; tx public.transactions;
BEGIN
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Valor inválido'; END IF;
  IF _from = _to THEN RAISE EXCEPTION 'Não pode enviar pra si mesmo'; END IF;
  SELECT credits INTO bal FROM public.profiles WHERE id = _from FOR UPDATE;
  IF bal IS NULL THEN RAISE EXCEPTION 'Conta de origem não encontrada'; END IF;
  IF bal < _amount THEN RAISE EXCEPTION 'Saldo insuficiente'; END IF;
  PERFORM 1 FROM public.profiles WHERE id = _to FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conta destino não encontrada'; END IF;
  UPDATE public.profiles SET credits = credits - _amount WHERE id = _from;
  UPDATE public.profiles SET credits = credits + _amount WHERE id = _to;
  INSERT INTO public.transactions (from_user, to_user, kind, status, amount, note)
  VALUES (_from, _to, 'money', 'completed', _amount, _note) RETURNING * INTO tx;
  RETURN tx;
END $$;

-- Item transfer (move quantity from a stack to another user, preserving expiry remaining)
CREATE OR REPLACE FUNCTION public.transfer_item(_inventory_id UUID, _to UUID, _quantity INT, _note TEXT DEFAULT NULL)
RETURNS public.transactions LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE src public.inventory; tx public.transactions; existing_id UUID;
BEGIN
  IF _quantity IS NULL OR _quantity <= 0 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  SELECT * INTO src FROM public.inventory WHERE id = _inventory_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stack não encontrado'; END IF;
  IF src.quantity < _quantity THEN RAISE EXCEPTION 'Quantidade maior que o stack'; END IF;
  PERFORM 1 FROM public.profiles WHERE id = _to;
  IF NOT FOUND THEN RAISE EXCEPTION 'Destinatário não encontrado'; END IF;

  IF src.quantity = _quantity THEN
    DELETE FROM public.inventory WHERE id = src.id;
  ELSE
    UPDATE public.inventory SET quantity = quantity - _quantity WHERE id = src.id;
  END IF;

  IF src.expires_at IS NOT NULL THEN
    INSERT INTO public.inventory (user_id, product_id, quantity, expires_at)
    VALUES (_to, src.product_id, _quantity, src.expires_at);
  ELSE
    SELECT id INTO existing_id FROM public.inventory
      WHERE user_id = _to AND product_id = src.product_id AND expires_at IS NULL LIMIT 1;
    IF existing_id IS NOT NULL THEN
      UPDATE public.inventory SET quantity = quantity + _quantity WHERE id = existing_id;
    ELSE
      INSERT INTO public.inventory (user_id, product_id, quantity) VALUES (_to, src.product_id, _quantity);
    END IF;
  END IF;

  INSERT INTO public.transactions (from_user, to_user, kind, status, amount, product_id, quantity, expires_at, note)
  VALUES (src.user_id, _to, 'item', 'completed', NULL, src.product_id, _quantity, src.expires_at, _note)
  RETURNING * INTO tx;
  RETURN tx;
END $$;

-- Admin adjust: add or remove a quantity of a product to/from a user inventory
CREATE OR REPLACE FUNCTION public.adjust_inventory(_user UUID, _product UUID, _delta INT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.products; existing_id UUID; existing_qty INT; remaining INT; row_inv public.inventory;
BEGIN
  IF _delta = 0 THEN RETURN; END IF;
  SELECT * INTO p FROM public.products WHERE id = _product;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;

  IF _delta > 0 THEN
    IF p.expiry_days IS NOT NULL THEN
      INSERT INTO public.inventory (user_id, product_id, quantity, expires_at)
      VALUES (_user, _product, _delta, now() + make_interval(days => p.expiry_days));
    ELSE
      SELECT id, quantity INTO existing_id, existing_qty FROM public.inventory
        WHERE user_id = _user AND product_id = _product AND expires_at IS NULL LIMIT 1;
      IF existing_id IS NOT NULL THEN
        UPDATE public.inventory SET quantity = quantity + _delta WHERE id = existing_id;
      ELSE
        INSERT INTO public.inventory (user_id, product_id, quantity) VALUES (_user, _product, _delta);
      END IF;
    END IF;
  ELSE
    remaining := -_delta;
    FOR row_inv IN SELECT * FROM public.inventory WHERE user_id = _user AND product_id = _product
                   ORDER BY (expires_at IS NULL), expires_at ASC LOOP
      EXIT WHEN remaining <= 0;
      IF row_inv.quantity <= remaining THEN
        remaining := remaining - row_inv.quantity;
        DELETE FROM public.inventory WHERE id = row_inv.id;
      ELSE
        UPDATE public.inventory SET quantity = quantity - remaining WHERE id = row_inv.id;
        remaining := 0;
      END IF;
    END LOOP;
  END IF;
END $$;

-- Expire old stacks (caller can run periodically)
CREATE OR REPLACE FUNCTION public.expire_old_stacks()
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INT;
BEGIN
  DELETE FROM public.inventory WHERE expires_at IS NOT NULL AND expires_at < now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Process due salaries
CREATE OR REPLACE FUNCTION public.process_due_salaries()
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INT := 0; r record;
BEGIN
  FOR r IN SELECT * FROM public.salaries WHERE active AND next_payout_at <= now() FOR UPDATE LOOP
    UPDATE public.profiles SET credits = credits + r.amount WHERE id = r.user_id;
    INSERT INTO public.transactions (from_user, to_user, kind, status, amount, note)
      VALUES (NULL, r.user_id, 'money', 'completed', r.amount, 'Salário automático');
    UPDATE public.salaries SET next_payout_at = now() + make_interval(days => r.interval_days) WHERE id = r.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
