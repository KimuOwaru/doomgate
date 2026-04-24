import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listInventory } from "@/lib/api.functions";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Countdown } from "@/components/Countdown";
import { Package2 } from "lucide-react";

export const Route = createFileRoute("/inventory")({
  component: Inventory,
});

type InvRow = {
  id: string; product_id: string; quantity: number; expires_at: string | null;
  products: { name: string; image_url: string | null; image_size: string; expiry_days: number | null } | null;
};

const SIZE: Record<string, string> = { small: "h-20", medium: "h-32", large: "h-44" };

function Inventory() {
  const [rows, setRows] = useState<InvRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listInventory({ data: {} }).then((r) => setRows(r as InvRow[])).finally(() => setLoading(false));
    const i = setInterval(() => listInventory({ data: {} }).then((r) => setRows(r as InvRow[])), 30000);
    return () => clearInterval(i);
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gradient">Inventário</h1>
        <p className="text-muted-foreground text-sm">Itens com validade ficam em stacks separados por tempo.</p>
      </div>
      {loading ? (
        <div className="text-center text-muted-foreground py-12">Carregando...</div>
      ) : rows.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Package2 className="h-12 w-12 mx-auto mb-3 opacity-50" />
          Inventário vazio
        </div>
      ) : (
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
      )}
    </div>
  );
}
