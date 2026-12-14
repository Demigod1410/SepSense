import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { Nav, NavFallback, THEME_SCRIPT, ThemeToggle, UserChip } from "@/components/AppChrome";
import { Toaster } from "@/components/toast";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SepSense",
  description: "Sepsis risk grades from published criteria (NEWS2, NICE NG253, SIRS, qSOFA, Sepsis-3, KDIGO), trends, cultures and home follow-up (prototype, fictional data).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <header className="sticky top-0 z-30 print:hidden border-b border-line bg-surface/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-4 py-2 sm:gap-6">
            <Link href="/" className="flex shrink-0 items-center gap-2.5 font-semibold tracking-tight">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--g3)] text-white shadow-raised">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M3 12h4l2.5-6 4 12L16 12h5" />
                </svg>
              </span>
              <span className="hidden leading-tight sm:block">
                SepSense
                <span className="block text-[11px] font-normal text-ink-3">v2 · published criteria</span>
              </span>
            </Link>
            <Suspense fallback={<NavFallback />}>
              <Nav />
            </Suspense>
            <div className="ml-auto flex items-center gap-3">
              <UserChip />
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-xs text-ink-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--g1-bg)] px-2 py-0.5 font-semibold text-[var(--g1-ink)]">
              Prototype – fictional data – not for clinical use
            </span>
            <span className="sm:ml-auto">
              Grades from published criteria only: NEWS2, NICE NG253, SIRS, qSOFA (never alone), SOFA / Sepsis-3, KDIGO ·{" "}
              <Link className="underline hover:text-ink" href="/about">About the criteria</Link>
            </span>
          </div>
        </footer>
        <Toaster />
      </body>
    </html>
  );
}
