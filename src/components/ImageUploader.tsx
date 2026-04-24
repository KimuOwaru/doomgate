import { useState } from "react";
import { uploadImage } from "@/lib/upload.functions";
import { Button } from "@/components/ui/button";
import { Loader2, Upload } from "lucide-react";

export function ImageUploader({ value, onChange, label = "Imagem" }: {
  value: string | null;
  onChange: (url: string | null) => void;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pick(file: File) {
    setErr(null);
    setBusy(true);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Máx 5MB");
      const buf = await file.arrayBuffer();
      const base64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
      const r = await uploadImage({
        data: { filename: file.name, content_type: file.type || "application/octet-stream", base64 },
      });
      onChange(r.url);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium">{label}</label>
      <div className="flex items-center gap-3">
        {value ? (
          <img src={value} alt="" className="h-16 w-16 rounded-lg object-cover border border-border" />
        ) : (
          <div className="h-16 w-16 rounded-lg bg-muted border border-border grid place-items-center text-muted-foreground text-xs">sem imagem</div>
        )}
        <label className="cursor-pointer">
          <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
          <Button asChild type="button" variant="secondary" size="sm" disabled={busy}>
            <span>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Enviar</span>
          </Button>
        </label>
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Remover</Button>
        )}
      </div>
      {err && <div className="text-xs text-destructive">{err}</div>}
    </div>
  );
}
