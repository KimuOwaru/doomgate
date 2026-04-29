UPDATE public.products
SET equip_slot = 'tool'::public.equip_slot,
    updated_at = now()
WHERE item_type = 'equipment'
  AND equip_slot IN ('tool_1'::public.equip_slot, 'tool_2'::public.equip_slot);

CREATE OR REPLACE FUNCTION public.equip_item(_user_id uuid, _inventory_id uuid, _target_slot public.equip_slot DEFAULT NULL)
 RETURNS public.equipped_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  inv public.inventory;
  prod public.products;
  prev public.equipped_items;
  result public.equipped_items;
  existing_id UUID;
  target_slot public.equip_slot;
  logical_slot text;
  has_t1 BOOLEAN;
  has_t2 BOOLEAN;
BEGIN
  SELECT * INTO inv FROM public.inventory WHERE id = _inventory_id FOR UPDATE;
  IF NOT FOUND OR inv.user_id <> _user_id THEN RAISE EXCEPTION 'Item não pertence a você'; END IF;
  SELECT * INTO prod FROM public.products WHERE id = inv.product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
  IF prod.item_type <> 'equipment' OR prod.equip_slot IS NULL THEN
    RAISE EXCEPTION 'Item não é equipável';
  END IF;

  logical_slot := prod.equip_slot::text;
  IF logical_slot IN ('tool', 'tool_1', 'tool_2') THEN
    logical_slot := 'tool';
  END IF;

  IF _target_slot IS NOT NULL THEN
    IF logical_slot = 'tool' THEN
      IF _target_slot NOT IN ('tool_1'::public.equip_slot, 'tool_2'::public.equip_slot) THEN
        RAISE EXCEPTION 'Slot incompatível com ferramenta';
      END IF;
    ELSE
      IF _target_slot::text <> logical_slot THEN
        RAISE EXCEPTION 'Slot incompatível com o tipo do item';
      END IF;
    END IF;
    target_slot := _target_slot;
  ELSIF logical_slot = 'tool' THEN
    SELECT EXISTS(SELECT 1 FROM public.equipped_items WHERE user_id=_user_id AND slot='tool_1'::public.equip_slot) INTO has_t1;
    SELECT EXISTS(SELECT 1 FROM public.equipped_items WHERE user_id=_user_id AND slot='tool_2'::public.equip_slot) INTO has_t2;
    IF NOT has_t1 THEN target_slot := 'tool_1'::public.equip_slot;
    ELSIF NOT has_t2 THEN target_slot := 'tool_2'::public.equip_slot;
    ELSE target_slot := 'tool_1'::public.equip_slot;
    END IF;
  ELSE
    target_slot := logical_slot::public.equip_slot;
  END IF;

  SELECT * INTO prev FROM public.equipped_items
    WHERE user_id = _user_id AND slot = target_slot;
  IF FOUND THEN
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

  IF inv.quantity <= 1 THEN
    DELETE FROM public.inventory WHERE id = inv.id;
  ELSE
    UPDATE public.inventory SET quantity = quantity - 1 WHERE id = inv.id;
  END IF;

  INSERT INTO public.equipped_items(user_id, slot, product_id, expires_at)
    VALUES (_user_id, target_slot, inv.product_id, inv.expires_at)
    RETURNING * INTO result;
  RETURN result;
END $function$;