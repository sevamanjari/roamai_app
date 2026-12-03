import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "RoamAI Admin Console",
  description:
    "Secure Operations, Content, AI Governance, and Business Management Console for RoamAI",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F5F8FA] text-[#17212A]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
