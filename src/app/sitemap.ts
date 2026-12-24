import type { MetadataRoute } from "next";
import { siteUrl } from "@/server/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/register", "/login", "/security", "/privacy", "/terms"].map((path) => ({ url: `${siteUrl()}${path}` }));
}
