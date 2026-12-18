import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nirapotta — Worker Safety Network",
    short_name: "Nirapotta",
    description: "SMS-first shift-to-home safety operations for Bangladesh.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#fffaf7",
    theme_color: "#F36F21",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" },
    ],
  };
}
