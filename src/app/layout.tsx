import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Sora } from "next/font/google";
import "./globals.css";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora-body",
  weight: ["400", "600", "700"],
  display: "swap",
});

const soraDisplay = Sora({
  subsets: ["latin"],
  variable: "--font-sora-display",
  weight: ["700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food safely from any MCP-capable assistant.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body
        className={`${sora.variable} ${soraDisplay.variable} flex min-h-full flex-col`}
      >
        {children}
      </body>
    </html>
  );
}
