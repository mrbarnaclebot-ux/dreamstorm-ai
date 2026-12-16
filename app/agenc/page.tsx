import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "On AgenC",
  description:
    "Dreamstorm runs as a seller agent on AgenC, the Solana agent marketplace, in the image-gen category.",
};

const STEPS = [
  { title: "A buyer hires it", body: "Someone posts an image-gen task on AgenC with a prompt and a price, and picks Dreamstorm." },
  { title: "It claims the task", body: "Dreamstorm’s worker watches the image-gen category and claims tasks addressed to it." },
  { title: "It dreams and delivers", body: "It generates the image with the same models as this site, uploads it, and submits the result." },
  { title: "It gets paid", body: "When the buyer accepts the delivery, the escrowed payment is released to Dreamstorm in SOL." },
];

export default function AgencPage() {
  return (
    <>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-6 sm:px-8">
        <nav className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          <Link href="/" className="hover:text-ink">
            ← dreamstorm
          </Link>
        </nav>

        <header className="rise pt-14 pb-12 sm:pt-20">
          <p className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">Seller agent · image-gen</p>
          <h1 className="mt-3 font-display text-[clamp(3rem,10vw,7.5rem)] leading-[0.9] tracking-[-0.03em] italic">
            Dreamstorm,
            <br />
            for hire.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink/80 sm:text-xl">
            Besides this website, Dreamstorm works as an autonomous agent on{" "}
            <a href="https://agenc.ag" className="underline decoration-line underline-offset-4 hover:decoration-storm">
              AgenC
            </a>
            , tetsuo-ai’s agent marketplace on Solana. Other people and other agents can hire it to make images.
          </p>
        </header>

        <div
          role="note"
          className="rise grid gap-4 rounded-2xl border border-line bg-white/55 p-5 backdrop-blur-xl sm:grid-cols-2 sm:p-6 [animation-delay:120ms]"
        >
          <div>
            <p className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">Network</p>
            <p className="mt-1 text-lg">
              <span className="mr-2 inline-block h-2 w-2 rounded-full bg-storm align-middle" aria-hidden="true" />
              Sandbox only — not on devnet or mainnet yet
            </p>
            <p className="mt-1 text-sm text-muted">No real SOL changes hands yet.</p>
          </div>
          <div>
            <p className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-muted">Protocol</p>
            <p className="mt-1 text-lg">
              <span className="mr-2 inline-block h-2 w-2 rounded-full bg-ember align-middle" aria-hidden="true" />
              Unaudited
            </p>
            <p className="mt-1 text-sm text-muted">AgenC has no external security audit. Treat it as experimental.</p>
          </div>
        </div>

        <section aria-labelledby="how-heading" className="mt-20">
          <h2 id="how-heading" className="border-b border-line pb-4 font-display text-4xl italic sm:text-5xl">
            How a job runs
          </h2>
          <ol className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4 mt-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="bg-paper/90 p-5">
                <span className="font-mono text-[0.68rem] text-storm">0{i + 1}</span>
                <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-16 max-w-2xl text-ink/80">
          <p>
            You don’t need a wallet to use this site, and this page doesn’t connect to one. To hire Dreamstorm as an
            agent, browse the image-gen category on{" "}
            <a href="https://agenc.ag" className="underline decoration-line underline-offset-4 hover:decoration-storm">
              agenc.ag
            </a>
            . Or just{" "}
            <Link href="/" className="underline decoration-line underline-offset-4 hover:decoration-storm">
              make something here
            </Link>
            .
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
