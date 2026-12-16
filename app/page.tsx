import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { Studio } from "@/components/Studio";

export default function Home() {
  return (
    <>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-6 sm:px-8">
        <nav className="flex items-center justify-between font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          <span>Est. 2022 · Revived 2026</span>
          <Link href="/agenc" className="hover:text-ink">
            For agents →
          </Link>
        </nav>

        <header className="rise pt-14 pb-10 sm:pt-20">
          <h1 className="font-display text-[clamp(3.6rem,15vw,11rem)] leading-[0.82] font-normal tracking-[-0.03em] italic">
            dreamstorm
            <span aria-hidden="true" className="ml-[0.06em] align-top text-[0.35em] text-storm not-italic">
              ✦
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink/80 sm:text-xl">
            Type a dream, get a picture. The 2022 DALL·E Mini toy, rebuilt on today’s image models.
          </p>
        </header>

        <Studio />
      </main>
      <SiteFooter />
    </>
  );
}
