import type { Metadata } from "next";
import { Inter, Roboto_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AuthProvider } from "@/components/AuthProvider";
import JobCoachProvider from "@/components/ai/JobCoachProvider";
import DashboardBackButton from "@/components/layout/DashboardBackButton";
import PwaProvider from "@/components/pwa/PwaProvider";
import DocumentPrintProvider from "@/components/print/DocumentPrintProvider";
import { DEVELOPMENT_CACHE_CLEANUP_SCRIPT } from "@/lib/pwa/developmentCache";
import "./globals.css";

const sans = Inter({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
  preload: true,
});

const mono = Roboto_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  title: "BW-Manage-Webtool",
  description: "Revolutionäres Bewerbungsmanagement für IT-Profis",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "BW-Manage",
  },
  other: {
    "mobile-web-app-capable": "yes",
    "msapplication-TileColor": "#0f172a",
    "msapplication-TileImage": "/icons/icon-144x144.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" suppressHydrationWarning>
      <head>
        {process.env.NODE_ENV === "development" && (
          <script dangerouslySetInnerHTML={{ __html: DEVELOPMENT_CACHE_CLEANUP_SCRIPT }} />
        )}
        <meta name="theme-color" content="#6366f1" />
        <link rel="apple-touch-icon" href="/icons/icon-192x192.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      </head>
      <body className={`${sans.variable} ${mono.variable} antialiased`}>
        <ThemeProvider>
          <AuthProvider>
            {children}
            <JobCoachProvider />
            <DashboardBackButton />
            {/* PWA: Service Worker, Offline-Banner, Installationshinweis */}
            <PwaProvider />
            <DocumentPrintProvider />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
