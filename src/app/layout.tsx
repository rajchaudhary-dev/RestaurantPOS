import type { Metadata } from "next";
import { Afacad_Flux, Instrument_Sans, Source_Code_Pro } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const afacadFlux = Afacad_Flux({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-display-loaded",
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-sans-loaded",
  display: "swap",
});

const sourceCodePro = Source_Code_Pro({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-mono-loaded",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Restaurant POS",
  description: "Multi-tenant Restaurant POS",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${afacadFlux.variable} ${instrumentSans.variable} ${sourceCodePro.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
