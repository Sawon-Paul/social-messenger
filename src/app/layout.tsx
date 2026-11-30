import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ConnectHub — Social Messenger Platform",
  description: "Connect with friends and share moments — Facebook + Messenger style web app",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
