"use client";

import dynamic from "next/dynamic";

const AvatarChat = dynamic(() => import("@/components/ai/AvatarChat"), {
  ssr: false,
  loading: () => (
    <div role="status" className="flex h-full min-h-96 items-center justify-center bg-[#080e1c] p-8 text-center">
      <div>
        <div aria-hidden="true" className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl border border-teal-200/20 bg-teal-200/5 text-2xl font-light text-teal-100">A</div>
        <p className="text-sm font-medium text-slate-200">Dein Studio wird vorbereitet …</p>
        <p className="mt-2 text-xs text-slate-500">Einen Moment für AVA.</p>
      </div>
    </div>
  ),
});

export default function AvatarClientWrapper() { return <AvatarChat />; }
