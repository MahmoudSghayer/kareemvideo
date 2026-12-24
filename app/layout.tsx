import type { Metadata, Viewport } from "next";
import { Anton, Archivo, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SITE_URL } from "@/lib/site";

const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-anton",
  display: "swap",
});
const archivo = Archivo({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
});
const mono = JetBrains_Mono({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const description =
  "Kareem Anis — Cairo-based video editor, colorist and motion designer. 4+ years turning footage into cinematic stories for automotive, food, medical and creator brands.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Kareem Anis — Video Editor & Colorist",
  description,
  applicationName: "Kareem Anis Portfolio",
  authors: [{ name: "Kareem Anis" }],
  creator: "Kareem Anis",
  keywords: [
    "Kareem Anis",
    "video editor",
    "colorist",
    "motion designer",
    "Cairo",
    "Premiere Pro",
    "After Effects",
    "color grading",
    "MENA",
  ],
  alternates: { canonical: "/" },
  appleWebApp: { capable: true, title: "Kareem Anis", statusBarStyle: "black-translucent" },
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "Kareem Anis — Video Editor & Colorist",
    description,
    siteName: "Kareem Anis",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Kareem Anis — Video Editor & Colorist",
    description,
  },
  // Next 15 renders appleWebApp.capable as "mobile-web-app-capable" only; older iOS reads this name.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  themeColor: "#08090C",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The site layout's boot script may set lang and dir before React arrives.
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <body className={`${anton.variable} ${archivo.variable} ${mono.variable}`}>{children}</body>
    </html>
  );
}
