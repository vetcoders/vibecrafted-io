import type { APIRoute } from "astro";
import { findOGSlug, renderOGCard } from "../../lib/og-renderer";

// Keep previously shared links working at the original asset URL.
export const GET: APIRoute = async () => {
  const page = findOGSlug("landing-en");
  if (!page) throw new Error("Missing English homepage card");
  return new Response(new Uint8Array(await renderOGCard(page.card)), {
    headers: { "Content-Type": "image/png" },
  });
};
