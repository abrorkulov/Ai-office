import type { Metadata, Viewport } from "next";
import { Commissioner, Sofia_Sans_Extra_Condensed } from "next/font/google";
import { siteUrl } from "@/server/site-url";
import { I18nProvider } from "@/shared/i18n";
import "./globals.css";

const text = Commissioner({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--ff-text" });
const head = Sofia_Sans_Extra_Condensed({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--ff-head" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  applicationName: "Shtat",
  openGraph: { type: "website", siteName: "Shtat", locale: "en_US" },
  twitter: { card: "summary_large_image" },
  title: { default: "Shtat: the office where AI works", template: "%s · Shtat" },
  // автоперевод браузера переставляет узлы страницы, и React падает на первом же обновлении; языки у нас свои
  other: { google: "notranslate" },
  description: "Hire AI employees, give them tasks and watch the work happen. They check anything important with you.",
};
export const viewport: Viewport = { themeColor: "#17100d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" translate="no" className={`notranslate ${text.variable} ${head.variable}`}>
      <body>
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
