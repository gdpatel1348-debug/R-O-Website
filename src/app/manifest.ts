import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "VyaparDesk — RO Water Purifier Portal",
    short_name: "VyaparDesk",
    description: "RO purchases, sales, inventory, and service reminders on any device.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f7fc",
    theme_color: "#f7f7fc",
    icons: [
      { src: "/workspace-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/workspace-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
