import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ValeMind OS — Gestão Interna",
  description: "Painel central de gestão comercial, operacional e de projetos da ValeMind.",
  icons: {
    icon: [
      { url: "/valemind-icon.png?v=2", type: "image/png" },
      { url: "/favicon.ico?v=2", sizes: "any" },
    ],
    shortcut: "/valemind-icon.png?v=2",
    apple: "/valemind-icon.png?v=2",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={inter.variable} suppressHydrationWarning>
      <body
        className="min-h-screen bg-[#F7F7F5] text-[#141413] antialiased"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
