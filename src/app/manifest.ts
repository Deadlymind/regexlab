import type { MetadataRoute } from "next";
import { appManifest } from "@/kit/manifest";
import { siteConfig } from "@/lib/site";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return appManifest("regexlab", {
    description: siteConfig.description,
    themeColor: "#e5e6e3",
    backgroundColor: "#e5e6e3",
    shortcuts: [
      { name: "Library", url: "/library/" },
      { name: "Cheat sheet", url: "/cheatsheet/" },
    ],
  });
}
