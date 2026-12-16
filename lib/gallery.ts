import { list, put } from "@vercel/blob";

export type GalleryItem = { id: string; src: string; prompt: string; model: string; createdAt: string };

export const galleryEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

export async function addToGallery(img: { base64: string; mediaType: string }, prompt: string, model: string) {
  const id = crypto.randomUUID();
  const ext = img.mediaType.split("/")[1] ?? "png";
  const blob = await put(`gallery/${id}.${ext}`, Buffer.from(img.base64, "base64"), {
    access: "public",
    contentType: img.mediaType,
    addRandomSuffix: false,
  });
  const item: GalleryItem = { id, src: blob.url, prompt, model, createdAt: new Date().toISOString() };
  await put(`gallery/${id}.json`, JSON.stringify(item), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
  });
  return item;
}

export async function listGallery(limit = 24): Promise<GalleryItem[]> {
  const { blobs } = await list({ prefix: "gallery/", limit: 1000 });
  const meta = blobs
    .filter((b) => b.pathname.endsWith(".json"))
    .sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt))
    .slice(0, limit);
  const items = await Promise.all(
    meta.map((b) => fetch(b.url).then((r) => (r.ok ? (r.json() as Promise<GalleryItem>) : null)).catch(() => null)),
  );
  return items.filter((i): i is GalleryItem => i !== null);
}
