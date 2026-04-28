-- Add 'tool' to equip_slot enum (kept tool_1/tool_2 as physical slots on avatar)
ALTER TYPE public.equip_slot ADD VALUE IF NOT EXISTS 'tool';

-- Update equip_item to support generic 'tool' slot: pick tool_1 if free, else tool_2, else replace tool_1
CREATE OR REPLACE FUNCTION public.equip_item(_user_id uuid, _inventory_id uuid)
 RETURNS equipped_items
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

  -- Resolve target slot. For generic 'tool', allocate first free of tool_1/tool_2.
  IF prod.equip_slot = 'tool' THEN
    SELECT EXISTS(SELECT 1 FROM public.equipped_items WHERE user_id=_user_id AND slot='tool_1') INTO has_t1;
    SELECT EXISTS(SELECT 1 FROM public.equipped_items WHERE user_id=_user_id AND slot='tool_2') INTO has_t2;
    IF NOT has_t1 THEN target_slot := 'tool_1';
    ELSIF NOT has_t2 THEN target_slot := 'tool_2';
    ELSE target_slot := 'tool_1'; -- both full, replace tool_1
    END IF;
  ELSE
    target_slot := prod.equip_slot;
  END IF;

  -- Desequipar item atual no slot (volta pro inventário)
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