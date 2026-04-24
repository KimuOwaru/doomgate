// Storage upload helper using a server function (uses service role).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sb } from "./sb";
import { getSessionUserId } from "./session";

export const uploadImage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      filename: z.string().min(1).max(120),
      content_type: z.string().max(80),
      // base64-encoded payload (no data: prefix)
      base64: z.string().min(8).max(8_000_000),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = getSessionUserId();
    if (!userId) throw new Error("Não autenticado");
    const buf = Buffer.from(data.base64, "base64");
    const ext = data.filename.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const key = `uploads/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await sb.storage.from("media").upload(key, buf, {
      contentType: data.content_type, upsert: false,
    });
    if (error) throw new Error(error.message);
    const { data: pub } = sb.storage.from("media").getPublicUrl(key);
    return { url: pub.publicUrl as string };
  });
