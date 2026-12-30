import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShadowGate — Autonomy Readiness",
  description:
    "Offline shadow-mode evaluation harness and autonomy-readiness scorecard for enterprise AI agents.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
