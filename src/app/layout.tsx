import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nirapotta | Worker Safety Network",
  applicationName: "Nirapotta",
  description: "A Banglalink-inspired, SMS-first worker safety operations platform for Bangladesh, with optional consent-based GPS sharing.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <head><meta name="theme-color" content="#F36F21" /></head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
