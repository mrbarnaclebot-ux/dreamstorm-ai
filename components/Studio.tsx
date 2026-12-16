"use client";

import { useEffect, useRef, useState } from "react";
import {
  ASPECTS,
  DEFAULT_MODEL,
  MAX_IMAGES,
  MAX_PROMPT,
  MODELS,
  findModel,
  type Aspect,
} from "@/lib/models";
import { Gallery } from "./Gallery";

type Tile =
  | { state: "pending" }
  | { state: "done"; src: string }
  | { state: "error"; message: string };

type Run = {
  prompt: string;
  model: string;
  aspect: Aspect;
  tiles: Tile[];
  shared: boolean;
};

const EXAMPLES = [
  "a lighthouse dreaming of the sea, risograph print in two inks",
  "a thunderstorm made of cotton candy over a sleeping city",
  "the moon checking into a tiny roadside motel, 1970s film still",
  "a library where every book is a small window to the weather",
  "poster for a festival of clouds, bold Swiss typography",
];

const RATIO: Record<Aspect, string> = { "1:1": "1 / 1", "16:9": "16 / 9", "9:16": "9 / 16" };
const GLYPH: Record<Aspect, string> = { "1:1": "h-3.5 w-3.5", "16:9": "h-2.5 w-[1.1rem]", "9:16": "h-[1.1rem] w-2.5" };

function extOf(src: string) {
  const type = /^data:image\/([a-z0-9.+-]+)[;,]/i.exec(src)?.[1]?.toLowerCase() ?? "png";
  return type === "jpeg" ? "jpg" : type === "svg+xml" ? "svg" : type;
}

async function generateOne(
  body: { prompt: string; model: string; aspect: Aspect; share: boolean },
  signal: AbortSignal,
) {
  // The API returns one image per request (response size limit), so N tiles = N requests.
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, count: 1 }),
    signal,
  });
  const data = await res.json().catch(() => null);
  const src: unknown = data?.images?.[0]?.src;
  if (!res.ok || typeof src !== "string") {
    let message: string = data?.error ?? `Something went wrong (HTTP ${res.status}).`;
    if (data?.code === "rate_limited" && typeof data.retryAfter === "number") {
      message += ` Try again in ${Math.ceil(data.retryAfter)}s.`;
    }
    throw new Error(message);
  }
  return { src, shared: data.shared === true };
}

export function Studio() {
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [aspect, setAspect] = useState<Aspect>("1:1");
  const [count, setCount] = useState(2);
  const [share, setShare] = useState(false);

  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [copied, setCopied] = useState(false);
  const [galleryVersion, setGalleryVersion] = useState(0);

  const ctrlRef = useRef<AbortController | null>(null);
  const startRef = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setElapsed(Date.now() - startRef.current), 100);
    return () => clearInterval(id);
  }, [busy]);

  useEffect(() => () => ctrlRef.current?.abort(), []);

  const selected = findModel(model) ?? MODELS[0];
  const trimmed = prompt.trim();
  const estimate = (selected.pricePerImage * count).toFixed(3);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!trimmed || busy) return;

    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    startRef.current = Date.now();
    const body = { prompt: trimmed, model, aspect, share };
    const live = () => ctrlRef.current === ctrl;

    setRun({
      prompt: trimmed,
      model,
      aspect,
      shared: false,
      tiles: Array.from({ length: count }, () => ({ state: "pending" })),
    });
    setError(null);
    setNotice(null);
    setCopied(false);
    setElapsed(0);
    setBusy(true);

    const setTile = (i: number, tile: Tile) => {
      if (live()) setRun((r) => r && { ...r, tiles: r.tiles.map((t, j) => (j === i ? tile : t)) });
    };

    const results = await Promise.allSettled(
      Array.from({ length: count }, (_, i) =>
        generateOne(body, ctrl.signal).then(
          (r) => {
            setTile(i, { state: "done", src: r.src });
            return r;
          },
          (err: unknown) => {
            setTile(i, { state: "error", message: err instanceof Error ? err.message : String(err) });
            throw err;
          },
        ),
      ),
    );

    if (!live()) return; // cancelled, or superseded by a newer run
    ctrlRef.current = null;
    setBusy(false);
    setElapsed(Date.now() - startRef.current);

    const ok = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
    if (ok.length === 0) {
      const first = results.find((r) => r.status === "rejected");
      setError(first?.reason instanceof Error ? first.reason.message : "Generation failed.");
      setRun(null);
      return;
    }
    const anyShared = ok.some((r) => r.shared);
    setRun((r) => r && { ...r, shared: anyShared });
    if (anyShared) setGalleryVersion((v) => v + 1);
  }

  function cancel() {
    ctrlRef.current?.abort();
    ctrlRef.current = null;
    setBusy(false);
    setNotice("Cancelled.");
    setRun((r) => {
      if (!r) return r;
      const tiles = r.tiles.filter((t) => t.state === "done");
      return tiles.length ? { ...r, tiles } : null;
    });
  }

  async function copyPrompt() {
    if (!run) return;
    try {
      await navigator.clipboard.writeText(run.prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice("Couldn't copy. Select the prompt text instead.");
    }
  }

  function pickExample(text: string) {
    setPrompt(text);
    textareaRef.current?.focus();
  }

  const ready = run?.tiles.filter((t) => t.state === "done").length ?? 0;
  const status = busy
    ? `Generating ${run?.tiles.length ?? count} image${count > 1 ? "s" : ""}. ${ready} ready.`
    : run
      ? `${ready} image${ready === 1 ? "" : "s"} ready.`
      : "";
  const smCols = run ? (run.aspect === "16:9" ? 1 : Math.min(run.tiles.length, 2)) : 1;
  const lgCols = run ? Math.min(run.tiles.length, run.aspect === "16:9" ? 2 : 4) : 1;

  return (
    <>
      <form
        onSubmit={onSubmit}
        className="rise relative rounded-2xl border border-line bg-white/55 p-4 shadow-[0_1px_0_rgb(255_255_255/0.8)_inset,0_30px_60px_-30px_rgb(22_20_28/0.35)] backdrop-blur-xl sm:p-6 [animation-delay:120ms]"
      >
        <label htmlFor="prompt" className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          Describe a dream
        </label>
        <textarea
          id="prompt"
          ref={textareaRef}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          maxLength={MAX_PROMPT}
          rows={3}
          aria-describedby="prompt-hint prompt-count"
          placeholder="a lighthouse dreaming of the sea…"
          className="mt-2 block w-full resize-y bg-transparent font-display text-2xl italic leading-snug text-ink placeholder:text-muted/60 focus:outline-none sm:text-[2rem]"
        />
        <div className="mt-2 flex items-center justify-between border-b border-line pb-3 font-mono text-[0.68rem] text-muted">
          <span id="prompt-hint">
            <kbd className="font-mono">Enter</kbd> to dream · <kbd className="font-mono">Shift+Enter</kbd> new line
          </span>
          <span id="prompt-count" className={prompt.length >= MAX_PROMPT ? "text-ember" : undefined}>
            {prompt.length}/{MAX_PROMPT}
          </span>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <fieldset>
            <legend className="mb-2 font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">Model</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {MODELS.map((m) => (
                <label
                  key={m.id}
                  className="relative cursor-pointer rounded-xl border border-line bg-paper/60 p-3 transition-colors hover:border-ink/40 has-[:checked]:border-storm has-[:checked]:bg-white has-[:checked]:shadow-[inset_0_0_0_1px_var(--color-storm)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-storm"
                >
                  <input
                    type="radio"
                    name="model"
                    value={m.id}
                    checked={model === m.id}
                    onChange={() => setModel(m.id)}
                    className="sr-only"
                  />
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{m.label}</span>
                    <span className="font-mono text-[0.68rem] text-muted">${m.pricePerImage.toFixed(3)}/img</span>
                  </span>
                  <span className="mt-1 block text-sm leading-snug text-muted">{m.blurb}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-6">
            <fieldset>
              <legend className="mb-2 font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">Aspect</legend>
              <div className="flex rounded-xl border border-line bg-paper/60 p-1">
                {ASPECTS.map((a) => (
                  <label
                    key={a}
                    className="flex flex-1 cursor-pointer flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-ink/80 transition-colors has-[:checked]:bg-ink has-[:checked]:text-paper has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-storm"
                  >
                    <input
                      type="radio"
                      name="aspect"
                      value={a}
                      checked={aspect === a}
                      onChange={() => setAspect(a)}
                      className="sr-only"
                    />
                    <span aria-hidden="true" className="flex h-5 items-center">
                      <span className={`block rounded-[2px] border-[1.5px] border-current ${GLYPH[a]}`} />
                    </span>
                    <span className="font-mono text-[0.65rem]">{a}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">Images</legend>
              <div className="flex rounded-xl border border-line bg-paper/60 p-1">
                {Array.from({ length: MAX_IMAGES }, (_, i) => i + 1).map((n) => (
                  <label
                    key={n}
                    className="flex flex-1 cursor-pointer items-center justify-center rounded-lg py-3 font-mono text-sm text-ink/80 transition-colors has-[:checked]:bg-ink has-[:checked]:text-paper has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-storm"
                  >
                    <input
                      type="radio"
                      name="count"
                      value={n}
                      checked={count === n}
                      onChange={() => setCount(n)}
                      className="sr-only"
                    />
                    {n}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={share}
              onChange={(e) => setShare(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-storm"
            />
            <span>
              Share to public gallery
              <span className="block text-xs text-muted">Off by default. Shared images may be shown to anyone.</span>
            </span>
          </label>

          <div className="flex items-center gap-3">
            <span className="font-mono text-[0.68rem] text-muted" aria-label={`Estimated cost $${estimate}`}>
              ≈ ${estimate}
            </span>
            {busy ? (
              <button
                type="button"
                onClick={cancel}
                className="inline-flex h-12 items-center gap-3 rounded-full border border-ink px-6 font-medium transition-colors hover:bg-ink hover:text-paper"
              >
                <span aria-hidden="true" className="font-mono text-xs tabular-nums">
                  {(elapsed / 1000).toFixed(1)}s
                </span>
                Cancel
              </button>
            ) : (
              <button
                type="submit"
                disabled={!trimmed}
                className="group inline-flex h-12 items-center gap-2 rounded-full bg-storm px-7 font-medium text-white shadow-[0_10px_30px_-10px_var(--color-storm)] transition-[background-color,transform] hover:bg-storm-deep active:translate-y-px disabled:cursor-not-allowed disabled:bg-ink/25 disabled:shadow-none"
              >
                Dream it
                <span aria-hidden="true" className="transition-transform group-hover:rotate-90 group-disabled:rotate-0">
                  ✦
                </span>
              </button>
            )}
          </div>
        </div>
      </form>

      <div className="rise mt-5 flex flex-wrap items-center gap-2 [animation-delay:220ms]">
        <span className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">Try</span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => pickExample(ex)}
            className="rounded-full border border-line bg-white/40 px-3 py-1.5 text-left text-sm text-ink/85 transition-colors hover:border-ink/50 hover:bg-white"
          >
            {ex}
          </button>
        ))}
      </div>

      <p role="status" className="sr-only">
        {status}
      </p>

      {(error || notice) && (
        <p
          role={error ? "alert" : undefined}
          className={`mt-8 rounded-xl border px-4 py-3 text-sm ${
            error ? "border-ember/30 bg-ember/5 text-ember" : "border-line bg-white/40 text-muted"
          }`}
        >
          {error ?? notice}
        </p>
      )}

      {run && (
        <section aria-labelledby="results-heading" className="mt-14">
          <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 id="results-heading" className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">
                {busy ? "Developing" : "Your dream"}
              </h2>
              <p className="mt-1 font-display text-2xl italic leading-tight break-words sm:text-3xl">
                “{run.prompt}”
              </p>
              <p className="mt-2 font-mono text-[0.68rem] text-muted">
                {findModel(run.model)?.label ?? run.model} · {run.aspect} · {(elapsed / 1000).toFixed(1)}s
                {run.shared && " · shared to gallery"}
              </p>
            </div>
            <button
              type="button"
              onClick={copyPrompt}
              className="shrink-0 self-start rounded-full border border-line bg-white/50 px-4 py-2 text-sm transition-colors hover:border-ink/50 sm:self-auto"
            >
              {copied ? "Copied ✓" : "Copy prompt"}
            </button>
          </div>

          <ul
            className="mt-6 grid gap-4 grid-cols-[repeat(var(--sm),minmax(0,1fr))] lg:grid-cols-[repeat(var(--lg),minmax(0,1fr))]"
            style={{ "--sm": smCols, "--lg": lgCols } as React.CSSProperties}
          >
            {run.tiles.map((t, i) => (
              <li
                key={i}
                className="relative overflow-hidden rounded-xl border border-line bg-paper-2"
                style={{ aspectRatio: RATIO[run.aspect] }}
              >
                {t.state === "pending" && (
                  <div className="developing flex h-full w-full items-end p-3">
                    <span className="font-mono text-[0.65rem] text-ink/70">
                      N° {i + 1} · developing…
                    </span>
                  </div>
                )}
                {t.state === "error" && (
                  <div className="flex h-full w-full flex-col justify-end gap-1 p-3 text-sm text-ember">
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.18em]">N° {i + 1} failed</span>
                    {t.message}
                  </div>
                )}
                {t.state === "done" && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element -- data: URL, nothing to optimize */}
                    <img
                      src={t.src}
                      alt={`Image ${i + 1} for: ${run.prompt}`}
                      className="surface h-full w-full object-cover"
                    />
                    <a
                      href={t.src}
                      download={`dreamstorm-${i + 1}.${extOf(t.src)}`}
                      className="absolute right-2 bottom-2 inline-flex items-center gap-1.5 rounded-full bg-ink/80 px-3 py-1.5 text-xs font-medium text-paper backdrop-blur transition-colors hover:bg-ink"
                    >
                      <span aria-hidden="true">↓</span>
                      Download<span className="sr-only"> image {i + 1}</span>
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Gallery version={galleryVersion} />
    </>
  );
}
