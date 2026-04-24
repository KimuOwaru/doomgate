import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listProducts, listCategories, purchase } from "@/lib/api.functions";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ShoppingCart, Package2, Search } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/")({
  component: Shop,
});

type Product = {
  id: string; name: string; description: string | null; price: number;
  image_url: string | null; image_size: string; stock_enabled: boolean;
  stock: number | null; expiry_days: number | null; category_id: string | null;
  categories?: { name: string } | null;
};
type Category = { id: string; name: string; is_default: boolean };

const SIZE_CLASS: Record<string, string> = {
  small: "h-24", medium: "h-40", large: "h-56",
};

function Shop() {
  const { user, refresh } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  async function reload() {
    setLoading(true);
    try {
      const [p, c] = await Promise.all([listProducts(), listCategories()]);
      setProducts(p as Product[]);
      setCats(c as Category[]);
    } finally { setLoading(false); }
  }
  useEffect(() => { void reload(); }, []);

  async function buy(p: Product) {
    const q = qty[p.id] ?? 1;
    try {
      await purchase({ data: { product_id: p.id, quantity: q } });
      toast.success(`Comprou ${q}x ${p.name}`);
      await refresh();
      await reload();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro");
    }
  }

  const filtered = products.filter((p) => {
    if (activeCat && p.category_id !== activeCat) return false;
    if (search.trim() && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gradient">Loja</h1>
          <p className="text-muted-foreground text-sm">Saldo: <span className="text-gradient font-bold">💰 {Number(user?.credits ?? 0).toFixed(2)}</span></p>
        </div>
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input placeholder="Pesquisar produto..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant={activeCat === null ? "default" : "outline"} size="sm" onClick={() => setActiveCat(null)}>Todas</Button>
        {cats.filter((c) => user?.allowedCategoryIds?.includes(c.id) || user?.isAdmin).map((c) => (
          <Button key={c.id} variant={activeCat === c.id ? "default" : "outline"} size="sm" onClick={() => setActiveCat(c.id)}>
            {c.name}{c.is_default && " ★"}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="text-muted-foreground text-center py-12">Carregando...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Package2 className="h-12 w-12 mx-auto mb-3 opacity-50" />
          Nenhum produto disponível
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((p) => {
            const outOfStock = p.stock_enabled && (p.stock ?? 0) <= 0;
            return (
              <Card key={p.id} className="overflow-hidden flex flex-col shadow-card hover:shadow-glow transition-shadow">
                <div className={`bg-muted ${SIZE_CLASS[p.image_size] ?? "h-40"} grid place-items-center overflow-hidden`}>
                  {p.image_url ? (
                    <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                  ) : (
                    <Package2 className="h-12 w-12 text-muted-foreground/40" />
                  )}
                </div>
                <div className="p-4 space-y-3 flex-1 flex flex-col">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold leading-tight">{p.name}</h3>
                      <span className="text-gradient font-bold whitespace-nowrap">💰 {Number(p.price).toFixed(2)}</span>
                    </div>
                    {p.description && <p className="text-xs text-muted-foreground line-clamp-2">{p.description}</p>}
                    <div className="flex flex-wrap gap-1 pt-1">
                      {p.categories?.name && <Badge variant="secondary" className="text-[10px]">{p.categories.name}</Badge>}
                      {p.expiry_days && <Badge variant="outline" className="text-[10px]">⏳ {p.expiry_days}d</Badge>}
                      {p.stock_enabled && <Badge variant={outOfStock ? "destructive" : "outline"} className="text-[10px]">Estoque: {p.stock}</Badge>}
                    </div>
                  </div>
                  <div className="mt-auto flex items-center gap-2">
                    <Input
                      type="number" min={1} max={p.stock_enabled ? (p.stock ?? 1) : 999}
                      value={qty[p.id] ?? 1}
                      onChange={(e) => setQty((s) => ({ ...s, [p.id]: Math.max(1, Number(e.target.value) || 1) }))}
                      className="w-20"
                    />
                    <Button onClick={() => buy(p)} disabled={outOfStock} className="flex-1">
                      <ShoppingCart className="h-4 w-4 mr-1" /> {outOfStock ? "Sem estoque" : "Comprar"}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
