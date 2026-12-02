import type { Metadata, Viewport } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/noto-sans-gujarati";
import "./globals.css";

const extensionErrorGuard = `(function(){var e=/(?:chrome-extension|moz-extension|safari-extension|safari-web-extension):\\/\\//i,t=/https?:\\/\\//i;function n(n,r){if(typeof n==="string"&&e.test(n))return!0;var o=r&&typeof r.stack==="string"?r.stack:"";return e.test(o)&&!t.test(o)}window.addEventListener("error",function(e){n(e.filename,e.error)&&(e.stopImmediatePropagation(),e.preventDefault())},!0);window.addEventListener("unhandledrejection",function(e){n("",e.reason)&&(e.stopImmediatePropagation(),e.preventDefault())},!0)})();`;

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
      <body>
        {children}
        {process.env.NODE_ENV === "development" && (
          <Script id="extension-error-guard" strategy="beforeInteractive">
            {extensionErrorGuard}
          </Script>
        )}
      </body>
    </html>
  );
}
