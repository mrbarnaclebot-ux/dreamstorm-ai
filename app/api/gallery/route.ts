import { galleryEnabled, listGallery } from "@/lib/gallery";

export async function GET() {
  if (!galleryEnabled()) return Response.json({ items: [], error: "Gallery storage isn't configured." }, { status: 503 });
  try {
    const items = await listGallery();
    // CDN-cache for a minute: Blob list() counts against the plan's operation quota.
    return Response.json({ items }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (err) {
    console.error("gallery list failed", err);
    return Response.json({ items: [], error: "Gallery is unavailable." }, { status: 503 });
  }
}
