"use client";

import { useEffect, useState } from "react";
import { findModel } from "@/lib/models";

type Item = { id: string; src: string; prompt: string; model: string; createdAt: string };

// `version` bumps after a shared generation so the gallery refetches.
export function Gallery({ version }: { version: number }) {
  // undefined = loading, null = unavailable (hide the section)
  const [items, setItems] = useState<Item[] | null | undefined>(undefined);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/gallery", { signal: ctrl.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setItems(Array.isArray(d?.items) ? d.items : null))
      .catch(() => {
        if (!ctrl.signal.aborted) setItems(null);
      });
    return () => ctrl.abort();
  }, [version]);

  if (items === null) return null;

  return (
    <section aria-labelledby="gallery-heading" aria-busy={items === undefined} className="mt-24">
      <div className="flex items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">Public gallery</p>
          <h2 id="gallery-heading" className="mt-1 font-display text-4xl italic sm:text-5xl">
            Other people’s dreams
          </h2>
        </div>
        {items && items.length > 0 && (
          <span className="font-mono text-[0.68rem] text-muted">{items.length} shared</span>
        )}
      </div>

      {items === undefined ? (
        <p className="mt-6 font-mono text-xs text-muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-6 text-muted">Nothing shared yet. Tick “Share to public gallery” to be the first.</p>
      ) : (
        <ul className="mt-6 columns-2 gap-4 sm:columns-3 lg:columns-4">
          {items.map((it) => (
            <li key={it.id} className="mb-4 break-inside-avoid">
              <figure className="overflow-hidden rounded-xl border border-line bg-white/50">
                {/* eslint-disable-next-line @next/next/no-img-element -- remote blob URLs, no image config here */}
                <img src={it.src} alt={it.prompt} loading="lazy" className="block w-full" />
                <figcaption className="p-3">
                  <p className="line-clamp-3 font-display text-base italic leading-snug">{it.prompt}</p>
                  <p className="mt-1.5 font-mono text-[0.62rem] text-muted">
                    {findModel(it.model)?.label ?? it.model}
                    {" · "}
                    <time dateTime={it.createdAt}>{new Date(it.createdAt).toLocaleDateString()}</time>
                  </p>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
