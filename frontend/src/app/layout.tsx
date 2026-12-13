import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Fraunces, IBM_Plex_Mono, Inter } from "next/font/google";
import ThemeToggle from "@/components/ThemeToggle";
import Link from "next/link";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const fraunces = Fraunces({ subsets: ["latin"], display: "swap", variable: "--font-display" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], display: "swap", variable: "--font-mono" });

export const metadata: Metadata = {
  metadataBase: new URL("https://nehilbhakta-taskboard.vercel.app"),
  title: "TaskBoard",
  description:
    "A Trello-style task board built end to end: boards, lists and cards with drag-and-drop, priorities, due dates, labels, search and filtering. FastAPI + SQLAlchemy backend, Next.js 15 / React 19 frontend.",
  openGraph: {
    title: "TaskBoard",
    description:
      "A Trello-style task board built end to end: boards, lists and cards with drag-and-drop, priorities, due dates, labels, search and filtering. FastAPI + SQLAlchemy backend, Next.js 15 / React 19 frontend.",
    url: "https://nehilbhakta-taskboard.vercel.app",
    siteName: "TaskBoard",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "TaskBoard — boards, lists and cards with drag-and-drop",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "TaskBoard",
    description:
      "Boards, lists, and cards — drag a card to move it. FastAPI + Next.js 15, live on Vercel + Render.",
    images: ["/opengraph-image"],
  },
  icons: { icon: "/icon.svg" },
};

function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="0 0 32 32" role="img" aria-hidden="true">
      <rect width="32" height="32" rx="4" fill="currentColor" />
      <rect x="7" y="7" width="18" height="18" fill="none" stroke="var(--paper)" strokeWidth="1.8" opacity="0.9" />
      <line x1="13" y1="7" x2="13" y2="25" stroke="var(--paper)" strokeWidth="1.4" opacity="0.6" />
      <line x1="19" y1="7" x2="19" y2="25" stroke="var(--paper)" strokeWidth="1.4" opacity="0.6" />
      <path d="M11 16.5 L14.5 20 L22 12" fill="none" stroke="var(--paper)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <body>
        <header className="site">
          <div className="site-bar">
            <Link href="/" className="wordmark" aria-label="TaskBoard home">
              <LogoMark />
              TaskBoard
            </Link>
            <nav className="site-nav" aria-label="Main">
              <Link href="/" className="nav-pill active" aria-current="page">
                Boards
              </Link>
            </nav>
            <ThemeToggle />
            <Link href="/#create-board" className="new-board-btn">
              New board
            </Link>
          </div>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
