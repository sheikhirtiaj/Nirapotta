import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nirapotta | Night-Shift Transit Safety",
  description:
    "A zero-GPS transit safety prototype for night-shift workers in Bangladesh.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
