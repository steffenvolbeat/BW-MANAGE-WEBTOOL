"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDownIcon, MagnifyingGlassIcon, XMarkIcon, ArrowUpRightIcon } from "@heroicons/react/24/outline";
import { useAuth } from "@/components/AuthProvider";
import NavigationIcon from "./NavigationIcon";
import {
  getVisibleNavigation,
  navigationGroupDescriptions,
  navigationGroups,
  navigationHref,
  normalizeNavigationSearch,
} from "@/lib/navigation";

const shortcuts = ["/applications", "/anschreiben", "/lebenslauf", "/calendar"];

export default function AreaOverview() {
  const { user, loading } = useAuth();
  const searchParams = useSearchParams();
  const viewAs = searchParams.get("viewAs");
  const [query, setQuery] = useState("");
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const visibleItems = getVisibleNavigation(user?.role, viewAs);
  const terms = normalizeNavigationSearch(query.trim()).split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const groups = navigationGroups.map((group) => {
    const hrefs = group.id === "applications"
      ? ["/applications", ...group.hrefs]
      : group.id === "interviews" ? ["/calendar", ...group.hrefs] : group.hrefs;
    const items = hrefs.flatMap((href) => visibleItems.filter((item) => item.href === href))
      .filter((item) => terms.every((term) => normalizeNavigationSearch(
        `${item.name} ${item.description} ${group.name}`,
      ).includes(term)));
    return { ...group, items };
  }).filter((group) => group.items.length > 0);
  const resultCount = groups.reduce((total, group) => total + group.items.length, 0);
  const quickItems = shortcuts.flatMap((href) => visibleItems.filter((item) => item.href === href));

  return (
    <section aria-labelledby={`${id}-heading`} className="rounded-2xl border border-(--border) bg-(--card) p-4 sm:p-6">
      <div className="mb-5 flex flex-col justify-between gap-4 xl:flex-row xl:items-start">
        <div>
          <h2 id={`${id}-heading`} className="text-lg font-semibold text-foreground">Arbeitsbereiche</h2>
          <p className="mt-1 max-w-lg text-sm leading-6 text-(--muted)">
            Öffne eine häufige Aufgabe oder wähle einen Themenbereich.
          </p>
        </div>
        <div className="relative w-full xl:max-w-xs">
          <label htmlFor={`${id}-search`} className="sr-only">Arbeitsbereiche und Funktionen suchen</label>
          <NavigationIcon icon={MagnifyingGlassIcon} size={16} className="pointer-events-none absolute left-3 top-3 text-(--muted)" />
          <input
            ref={searchRef}
            id={`${id}-search`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Was möchtest du erledigen?"
            autoComplete="off"
            className="h-10 w-full rounded-lg border border-(--border) bg-(--surface) pl-9 pr-9 text-sm text-foreground placeholder:text-(--muted) focus:outline-2 focus:outline-blue-500 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query && <button type="button" onClick={() => { setQuery(""); searchRef.current?.focus(); }} aria-label="Bereichssuche zurücksetzen" className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-md text-(--muted) hover:bg-gray-100 dark:hover:bg-slate-800"><NavigationIcon icon={XMarkIcon} size={16} /></button>}
        </div>
      </div>

      {!searching && quickItems.length > 0 && (
        <nav aria-label="Häufige Aufgaben" className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {quickItems.map((item) => {
            return (
              <Link key={item.href} href={navigationHref(item, user?.role, viewAs)} style={{ display: "grid", gridTemplateColumns: "18px minmax(0, 1fr)", alignItems: "center", columnGap: 10, minWidth: 0 }} className="min-h-12 rounded-lg border border-blue-100 bg-blue-50 px-3 py-3 text-sm font-semibold text-blue-800 transition-colors hover:border-blue-300 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200 dark:hover:bg-blue-900/50">
                <NavigationIcon icon={item.icon} />
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{item.name}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {searching && <p role="status" className="mb-3 text-sm text-(--muted)">{resultCount} {resultCount === 1 ? "passender Bereich" : "passende Bereiche"}</p>}
      {loading ? <p role="status" className="py-4 text-sm text-(--muted)">Arbeitsbereiche werden geladen …</p> : (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {groups.map((group) => {
            const open = searching || expandedGroup === group.id;
            const panelId = `${id}-${group.id}`;
            return (
              <div key={group.id} className={`overflow-hidden rounded-xl border transition-colors ${open ? "border-blue-200 dark:border-blue-800" : "border-(--border)"}`}>
                <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => { if (!searching) setExpandedGroup(open ? null : group.id); }} style={{ display: "grid", gridTemplateColumns: "32px minmax(0, 1fr) auto 14px", alignItems: "start", columnGap: 12, minWidth: 0 }} className="w-full p-4 text-left transition-colors hover:bg-(--surface) focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500">
                  <span style={{ display: "grid", placeItems: "center", width: 32, height: 32, minWidth: 32 }} className="rounded-lg bg-(--surface) text-blue-600 dark:text-blue-300"><NavigationIcon icon={group.items[0].icon} /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-foreground">{group.name}</span><span className="mt-1 block text-xs leading-5 text-(--muted)">{navigationGroupDescriptions[group.id]}</span></span>
                  <span className="mt-0.5 text-xs tabular-nums text-(--muted)">{group.items.length}</span>
                  <NavigationIcon icon={ChevronDownIcon} size={14} className={`mt-0.5 text-(--muted) transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
                </button>
                <nav id={panelId} hidden={!open} aria-label={group.name} className="border-t border-(--border) px-2 py-2">
                  {group.items.map((item) => {
                    return (
                      <Link key={item.href} href={navigationHref(item, user?.role, viewAs)} style={{ display: "grid", gridTemplateColumns: "18px minmax(0, 1fr) 14px", alignItems: "center", columnGap: 12, minWidth: 0 }} className="group rounded-lg px-3 py-2.5 hover:bg-(--surface) focus-visible:outline-2 focus-visible:outline-blue-500">
                        <NavigationIcon icon={item.icon} className="text-(--muted)" />
                        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><span className="block text-sm font-medium text-foreground group-hover:text-blue-600 dark:group-hover:text-blue-300">{item.name}</span><span className="mt-0.5 block text-xs leading-5 text-(--muted)">{item.description}</span></span>
                        <NavigationIcon icon={ArrowUpRightIcon} size={14} className="text-(--muted)" />
                      </Link>
                    );
                  })}
                </nav>
              </div>
            );
          })}
        </div>
      )}
      {!loading && groups.length === 0 && <div className="rounded-lg bg-(--surface) px-4 py-6 text-center"><p className="text-sm font-medium text-foreground">{searching ? "Kein passender Bereich gefunden" : "Keine Arbeitsbereiche verfügbar"}</p><p className="mt-2 text-sm text-(--muted)">{searching ? "Versuche beispielsweise Anschreiben, Kalender oder Kontakte." : "Deine freigegebenen Bereiche werden hier angezeigt."}</p></div>}
    </section>
  );
}
