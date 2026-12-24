import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Shtat", short_name: "Shtat", description: "The office where AI works", start_url: "/app", display: "standalone", background_color: "#17100d", theme_color: "#17100d",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/icons/192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/512.png", sizes: "512x512", type: "image/png" }, { src: "/icons/mask.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  };
}
