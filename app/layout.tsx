import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import "./redline.css";
import type { Metadata, Viewport } from "next";
import CircuitBackground from "./components/CircuitBackground";
import { siteConfig } from "@/lib/siteConfig";

export const viewport: Viewport = {
  themeColor: "#0d0d12",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: siteConfig.name,
  description: siteConfig.description,
  manifest: "/manifest.json",
  icons: { icon: "/favicon.png", apple: "/icons/apple-touch-icon-180x180.png" },
  appleWebApp: { capable: true, statusBarStyle: "black", title: siteConfig.name },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
        <script
          dangerouslySetInnerHTML={{
            __html: `if ('serviceWorker' in navigator) { window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); }); }`,
          }}
        />
      </head>
      <body>
        <CircuitBackground />
        {children}
      </body>
    </html>
  );
}
