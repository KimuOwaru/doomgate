import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { listInventory, listEquipped, equipItem, unequipItem, type EquipSlot, type ProductEquipSlot } from "@/lib/api.functions";
import { SLOT_LABELS, SLOT_LAYOUT, PRODUCT_SLOT_LABELS, physicalSlotsFor } from "@/lib/equip";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Countdown } from "@/components/Countdown";
import { Package2, Shirt } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/inventory")({
  component: Inventory,
});

type InvRow = {
  id: string; product_id: string; quantity: number; expires_at: string | null;
  products: {
    name: string; image_url: string | null; image_size: string;
    expiry_days: number | null; item_type?: "normal" | "equipment"; equip_slot?: ProductEquipSlot | null;
  } | null;
};
type EquippedRow = {
  id: string; slot: EquipSlot; product_id: string; expires_at: string | null;
  products: { name: string; image_url: string | null; image_size: string; equip_slot: ProductEquipSlot | null } | null;
};

const SIZE: Record<string, string> = { small: "h-20", medium: "h-32", large: "h-44" };

function Inventory() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gradient">Inventário</h1>
        <p className="text-muted-foreground text-sm">Itens com validade ficam em stacks separados por tempo.</p>
      </div>
      <Tabs defaultValue="pocket">
        <TabsList>
          <TabsTrigger value="pocket"><Package2 className="h-4 w-4 mr-1" /> Bolso</TabsTrigger>
          <TabsTrigger value="equip"><Shirt className="h-4 w-4 mr-1" /> Equipamentos</TabsTrigger>
        </TabsList>
        <TabsContent value="pocket"><PocketTab /></TabsContent>
        <TabsContent value="equip"><EquipmentTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function PocketTab() {
  const [rows, setRows] = useState<InvRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listInventory({ data: {} }).then((r) => setRows(r as InvRow[])).finally(() => setLoading(false));
    const i = setInterval(() => listInventory({ data: {} }).then((r) => setRows(r as InvRow[])), 30000);
    return () => clearInterval(i);
  }, []);

  if (loading) return <div className="text-center text-muted-foreground py-12">Carregando...</div>;
  if (rows.length === 0) return (
    <div className="text-center py-16 text-muted-foreground">
      <Package2 className="h-12 w-12 mx-auto mb-3 opacity-50" />
      Inventário vazio
    </div>
  );

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {rows.map((r) => (
        <Card key={r.id} className="overflow-hidden shadow-card">
          <div className={`bg-muted ${SIZE[r.products?.image_size ?? "medium"]} grid place-items-center overflow-hidden`}>
            {r.products?.image_url ? (
              <img src={r.products.image_url} alt={r.products.name} className="w-full h-full object-cover" />
            ) : (
              <Package2 className="h-10 w-10 text-muted-foreground/40" />
            )}
          </div>
          <div className="p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium leading-tight">{r.products?.name ?? "Item"}</span>
              <Badge variant="secondary">x{r.quantity}</Badge>
            </div>
            {r.expires_at && <Countdown to={r.expires_at} />}
          </div>
        </Card>
      ))}
    </div>
  );
}

type DragState =
  | { source: "pocket"; inventory_id: string; productSlot: ProductEquipSlot; targets: EquipSlot[] }
  | { source: "slot"; fromSlot: EquipSlot; productSlot: ProductEquipSlot; targets: EquipSlot[] }
  | null;

function EquipmentTab() {
  const [pocket, setPocket] = useState<InvRow[]>([]);
  const [equipped, setEquipped] = useState<EquippedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState<DragState>(null);

  const reload = useCallback(async () => {
    const [p, e] = await Promise.all([
      listInventory({ data: {} }),
      listEquipped({ data: {} }),
    ]);
    setPocket(p as InvRow[]);
    setEquipped(e as EquippedRow[]);
    setLoading(false);
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const equippable = pocket.filter((r) => r.products?.item_type === "equipment" && r.products?.equip_slot);
  const equippedBySlot = new Map<EquipSlot, EquippedRow>();
  equipped.forEach((e) => equippedBySlot.set(e.slot, e));

  async function doEquip(inventory_id: string, target_slot?: EquipSlot) {
    try { await equipItem({ data: { inventory_id, target_slot: target_slot ?? null } }); await reload(); }
    catch (err: unknown) { toast.error(err instanceof Error ? err.message : "Erro"); }
  }
  async function doUnequip(slot: EquipSlot) {
    try { await unequipItem({ data: { slot } }); await reload(); }
    catch (err: unknown) { toast.error(err instanceof Error ? err.message : "Erro"); }
  }
  // Mover de um slot para outro: desequipa origem e equipa o que veio dela em destino
  async function moveEquipped(fromSlot: EquipSlot, toSlot: EquipSlot) {
    if (fromSlot === toSlot) return;
    const src = equipped.find((e) => e.slot === fromSlot);
    if (!src) return;
    try {
      await unequipItem({ data: { slot: fromSlot } });
      // Após desequipar, o item vai pro inventário; achar o stack mais recente desse produto.
      const refreshed = (await listInventory({ data: {} })) as InvRow[];
      const stack = refreshed.find((r) => r.product_id === src.product_id);
      if (!stack) throw new Error("Item desapareceu");
      await equipItem({ data: { inventory_id: stack.id, target_slot: toSlot } });
      await reload();
    } catch (err: unknown) { toast.error(err instanceof Error ? err.message : "Erro"); }
  }

  if (loading) return <div className="text-center text-muted-foreground py-12">Carregando...</div>;

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-4">
      {/* Bolso (só itens equipáveis) — também aceita drop para desequipar */}
      <Card
        className="p-4 space-y-3"
        onDragOver={(e) => { if (dragging?.source === "slot") { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } }}
        onDrop={(e) => {
          if (dragging?.source === "slot") {
            e.preventDefault();
            doUnequip(dragging.fromSlot);
          }
          setDragging(null);
        }}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Bolso — equipamentos</h3>
          <Badge variant="outline">{equippable.length}</Badge>
        </div>
        {equippable.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Nenhum equipamento no bolso. Compre na loja.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {equippable.map((r) => {
              const productSlot = r.products!.equip_slot!;
              const targets = physicalSlotsFor(productSlot);
              return (
                <button
                  key={r.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", r.id);
                    setDragging({ source: "pocket", inventory_id: r.id, productSlot, targets });
                  }}
                  onDragEnd={() => setDragging(null)}
                  onDoubleClick={() => doEquip(r.id)}
                  className="group border border-border rounded-lg p-2 bg-card hover:border-primary transition cursor-grab active:cursor-grabbing text-left"
                  title="Arraste para um slot ou dê duplo-clique"
                >
                  <div className="bg-muted h-20 rounded grid place-items-center overflow-hidden mb-1">
                    {r.products?.image_url
                      ? <img src={r.products.image_url} alt="" className="w-full h-full object-cover pointer-events-none" />
                      : <Package2 className="h-6 w-6 text-muted-foreground/40" />}
                  </div>
                  <div className="text-xs font-medium truncate">{r.products?.name}</div>
                  <div className="text-[10px] text-muted-foreground">{PRODUCT_SLOT_LABELS[productSlot]} · x{r.quantity}</div>
                </button>
              );
            })}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Dica: arraste para o slot do avatar. Para desequipar, arraste o item de volta para o bolso (ou clique no slot).</p>
      </Card>

      {/* Avatar */}
      <Card className="p-4">
        <h3 className="font-semibold mb-3">Avatar</h3>
        <AvatarGrid
          equippedBySlot={equippedBySlot}
          dragging={dragging}
          onSlotDragStart={(slot, eq) => {
            const productSlot = (eq.products?.equip_slot ?? slot) as ProductEquipSlot;
            const targets = physicalSlotsFor(productSlot);
            setDragging({ source: "slot", fromSlot: slot, productSlot, targets });
          }}
          onSlotDragEnd={() => setDragging(null)}
          onDrop={(slot) => {
            if (!dragging) return;
            if (dragging.source === "pocket" && dragging.targets.includes(slot)) {
              doEquip(dragging.inventory_id, slot);
            } else if (dragging.source === "slot" && dragging.targets.includes(slot) && dragging.fromSlot !== slot) {
              moveEquipped(dragging.fromSlot, slot);
            }
            setDragging(null);
          }}
          onUnequip={doUnequip}
        />
      </Card>
    </div>
  );
}

function AvatarGrid({
  equippedBySlot, dragging, onDrop, onUnequip, onSlotDragStart, onSlotDragEnd,
}: {
  equippedBySlot: Map<EquipSlot, EquippedRow>;
  dragging: DragState;
  onDrop: (slot: EquipSlot) => void;
  onUnequip: (slot: EquipSlot) => void;
  onSlotDragStart: (slot: EquipSlot, eq: EquippedRow) => void;
  onSlotDragEnd: () => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {SLOT_LAYOUT.map(({ slot, row, col }) => {
        const eq = equippedBySlot.get(slot);
        const isHighlighted = !!dragging && dragging.targets.includes(slot) &&
          !(dragging.source === "slot" && dragging.fromSlot === slot);
        return (
          <div
            key={slot}
            style={{ gridRow: row + 1, gridColumn: col + 1 }}
            onDragOver={(e) => { if (isHighlighted) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } }}
            onDrop={(e) => { e.preventDefault(); onDrop(slot); }}
            className={`relative border-2 border-dashed rounded-lg aspect-square flex flex-col items-center justify-center text-center p-1 transition ${
              isHighlighted ? "border-primary bg-primary/15 ring-2 ring-primary/40" :
              eq ? "border-primary/40 bg-card" : "border-border bg-muted/20"
            }`}
          >
            {eq ? (
              <div
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", slot);
                  onSlotDragStart(slot, eq);
                }}
                onDragEnd={onSlotDragEnd}
                onDoubleClick={() => onUnequip(slot)}
                title={`${eq.products?.name ?? "Item"} — arraste para mover ou para o bolso, ou clique 2x para desequipar`}
                className="w-full h-full flex flex-col items-center justify-center cursor-grab active:cursor-grabbing"
              >
                {eq.products?.image_url
                  ? <img src={eq.products.image_url} alt={eq.products.name} className="w-full h-full object-cover rounded pointer-events-none" />
                  : <Package2 className="h-6 w-6 text-muted-foreground/60" />}
              </div>
            ) : (
              <span className="text-[10px] text-muted-foreground leading-tight pointer-events-none">{SLOT_LABELS[slot]}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
