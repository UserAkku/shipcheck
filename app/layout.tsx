import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "ShipCheck — pre-deploy checks for any site",
  description:
    "Scan a URL before you deploy: 50 checks across TLS, security headers, caching, crawlability and resilience, with copy-paste fixes for every failure.",
  openGraph: {
    title: "ShipCheck — pre-deploy checks for any site",
    description: "50 deploy-blocking checks in one scan, with copy-paste fixes.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
