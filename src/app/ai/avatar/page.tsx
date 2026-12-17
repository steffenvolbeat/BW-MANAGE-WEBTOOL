import type { Metadata } from "next";
import AvatarClientWrapper from "./AvatarClientWrapper";

export const metadata: Metadata = {
  title: "AVA Studio | BW-Manage",
  description: "Dein persönlicher Raum für Bewerbungen und berufliche Klarheit – mit AVA sprechen, Ideen entwickeln und nächste Schritte planen.",
};

export default function AvatarPage() {
  return (
    <main className="flex min-h-[calc(100dvh-4rem)] min-w-0 flex-col bg-[#080e1c] text-white xl:h-[calc(100dvh-4rem)]">
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[.07] px-5 py-4 sm:px-8">
        <div>
          <h1 className="text-base font-semibold tracking-[-.02em]">AVA Studio</h1>
          <p className="mt-1 text-xs text-slate-400">Dein Raum für berufliche Klarheit.</p>
        </div>
        <span className="hidden text-xs text-slate-500 sm:block">Ein Gespräch. Neue Perspektiven.</span>
      </header>
      <div className="min-h-0 flex-1"><AvatarClientWrapper /></div>
    </main>
  );
}
