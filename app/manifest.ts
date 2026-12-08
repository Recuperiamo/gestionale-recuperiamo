import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Recuperiamo",
    short_name: "Recuperiamo",
    description: "Lezioni, test e materiali Recuperiamo",
    start_url: "/profilo",
    display: "standalone",
    background_color: "#f5f8ff",
    theme_color: "#20489a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
