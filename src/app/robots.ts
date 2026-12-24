import type { MetadataRoute } from "next";
import { siteUrl } from "@/server/site-url";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/app", "/api/", "/confirm", "/invite", "/join", "/reset"] }, sitemap: `${siteUrl()}/sitemap.xml` };
}
