import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BTA Tournaments and Rankings",
  description: "Botswana Tennis Association tournament and player ranking system",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
