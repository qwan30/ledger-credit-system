import type { Metadata } from "next";
import { IBM_Plex_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

const headingFont = Space_Grotesk({
  variable: "--font-heading",
  subsets: ["latin", "vietnamese"],
});

const monoFont = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Sổ Cái Sạch & Hộ Chiếu Tín Dụng | Vietnam 2026+",
  description:
    " Sổ cái phụ thông minh Non-Custodial TT64, tối ưu thuế Nghị định 141/2026 và Hộ Chiếu Tín Dụng SHA-256 đấu giá vốn đa ngân hàng.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body
        className={`${headingFont.variable} ${monoFont.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
