import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: { path: string; priority: number; changeFrequency: "weekly" | "monthly" | "yearly" }[] = [
    { path: "/", priority: 1, changeFrequency: "weekly" },
    { path: "/tester/", priority: 0.9, changeFrequency: "monthly" },
    { path: "/library/", priority: 0.8, changeFrequency: "monthly" },
    { path: "/lessons/", priority: 0.8, changeFrequency: "monthly" },
    { path: "/cheatsheet/", priority: 0.8, changeFrequency: "monthly" },
    { path: "/faq/", priority: 0.6, changeFrequency: "monthly" },
    { path: "/privacy/", priority: 0.3, changeFrequency: "yearly" },
  ];
  const lastModified = new Date();
  return pages.map((p) => ({
    url: `${siteConfig.url}${p.path}`,
    lastModified,
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
}
