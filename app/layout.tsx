import type { Metadata, Viewport } from "next";
import { Bodoni_Moda, Martian_Mono, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const display = Bodoni_Moda({
  variable: "--font-bodoni",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});

const sans = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin"],
});

const mono = Martian_Mono({
  variable: "--font-martian",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Dreamstorm", template: "%s · Dreamstorm" },
  description:
    "Type a dream, get a picture. The 2022 DALL·E Mini toy, revived on 2026 image models.",
};

export const viewport: Viewport = {
  themeColor: "#f2ede3",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="relative min-h-full flex flex-col">
        <div className="sky" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        {children}
      </body>
    </html>
  );
}
