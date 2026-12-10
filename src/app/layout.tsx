import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/toast";

export const metadata: Metadata = {
  title: { default: "Quizroom — quiz et interactions en direct", template: "%s · Quizroom" },
  description: "Animez des quiz, sondages et nuages de mots en direct : réunions, formations, classes et soirées entre amis.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#17132e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh">
        <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
          Aller au contenu
        </a>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
