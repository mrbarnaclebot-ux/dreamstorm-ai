import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-24 w-full max-w-6xl px-5 pb-10 sm:px-8">
      <div className="flex flex-col gap-3 border-t border-line pt-5 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          Revived from{" "}
          <a
            href="https://github.com/mrbarnaclebot-ux/dreamstorm-ai"
            className="text-ink underline decoration-line underline-offset-4 hover:decoration-storm"
          >
            7etsuo/dreamstorm-ai
          </a>{" "}
          (2022, DALL·E Mini) — now on modern models via Vercel AI Gateway
        </p>
        <Link href="/agenc" className="shrink-0 text-ink underline decoration-line underline-offset-4 hover:decoration-storm">
          Dreamstorm on AgenC →
        </Link>
      </div>
    </footer>
  );
}
