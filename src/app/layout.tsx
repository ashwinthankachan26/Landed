import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Landed — the job platform for international students",
  description:
    "Job discovery, sponsorship risk analysis, and evidence-based fit evaluation for international students.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-zinc-950 font-sans text-zinc-100">
        <header className="sticky top-0 z-10 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-8 px-6 py-4">
            <Link href="/jobs" className="text-lg font-semibold tracking-tight">
              Career<span className="text-amber-400">Ops</span>
            </Link>
            <nav className="flex items-center gap-5 text-sm text-zinc-400">
              <Link href="/jobs" className="transition-colors hover:text-zinc-100">
                Jobs
              </Link>
              <Link href="/onboarding" className="transition-colors hover:text-zinc-100">
                Profile
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
