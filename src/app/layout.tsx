import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/noto-sans-gujarati";
import "./globals.css";

export const metadata: Metadata = {
  title: "VyaparDesk — RO Water Purifier Portal",
  description: "Manage RO purchases, sales, stock alerts, and recurring service reminders from any device.",
  appleWebApp: { capable: true, title: "VyaparDesk", statusBarStyle: "default" },
  icons: { apple: [{ url: "/workspace-192.png", sizes: "192x192", type: "image/png" }] },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#f7f7fb" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
