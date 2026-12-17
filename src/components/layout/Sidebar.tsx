"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { ChevronDownIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import NavigationIcon from "@/components/navigation/NavigationIcon";
import {
  type NavigationItem,
  navigationGroups,
  quickAccessHrefs,
  getVisibleNavigation,
  navigationHref,
  normalizeNavigationSearch as normalizeSearch,
} from "@/lib/navigation";

interface SidebarProps {
  isOpen: boolean;
  onClose?: () => void;
}

const groupedHrefs = new Set([...quickAccessHrefs, ...navigationGroups.flatMap((group) => group.hrefs)]);

function subscribeDesktop(onChange: () => void) {
  const media = window.matchMedia("(min-width: 768px)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function desktopSnapshot() {
  return window.matchMedia("(min-width: 768px)").matches;
}

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<{ path: string; groups: Record<string, boolean> }>({ path: pathname, groups: {} });
  const asideRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const isDesktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, () => true);
  const isReadOnly = user?.role === "MANAGER" || user?.role === "VERMITTLER";
  const viewAs = searchParams.get("viewAs");

  const visibleItems = getVisibleNavigation(user?.role, viewAs);
  // Prefer the most specific route: /kanban/automations must not also mark /kanban.
  const activeHref = visibleItems
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`) || (item.href === "/dashboard" && pathname === "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const searchTerms = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  const searching = searchTerms.length > 0;
  const matches = (item: NavigationItem, groupName = "") => searchTerms.every((term) =>
    normalizeSearch(`${item.name} ${item.description} ${groupName}`).includes(term)
  );
  const itemsFor = (hrefs: string[]) => hrefs.flatMap((href) => visibleItems.filter((item) => item.href === href));
  const quickItems = itemsFor(quickAccessHrefs).filter((item) => matches(item, "Schnellzugriff"));
  const groups = [
    ...navigationGroups,
    { id: "other", name: "Weitere Bereiche", hrefs: visibleItems.filter((item) => !groupedHrefs.has(item.href)).map((item) => item.href) },
  ].map((group) => ({ ...group, items: itemsFor(group.hrefs).filter((item) => matches(item, group.name)) }))
    .filter((group) => group.items.length > 0);
  const resultCount = quickItems.length + groups.reduce((count, group) => count + group.items.length, 0);

  useEffect(() => {
    if (!isOpen || isDesktop) return;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    searchRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
      }
      if (event.key === "Tab") {
        const focusable = Array.from(asideRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled])") ?? [])
          .filter((element) => element.getClientRects().length > 0);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus();
    };
  }, [isOpen, isDesktop, onClose]);

  const renderLink = (item: NavigationItem) => {
    const active = item.href === activeHref;
    const resolvedHref = navigationHref(item, user?.role, viewAs);
    return (
      <Link
        key={item.href}
        href={resolvedHref}
        onClick={() => { setQuery(""); onClose?.(); }}
        aria-current={active ? "page" : undefined}
        title={item.description}
        style={{ display: "grid", gridTemplateColumns: "16px minmax(0, 1fr) auto", alignItems: "center", columnGap: 12, minWidth: 0 }}
        className={`workspace-sidebar-link group min-h-10 rounded-lg border px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${
          active
            ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-100"
            : "border-transparent text-gray-700 hover:bg-gray-100 dark:text-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <span className="workspace-sidebar-icon" aria-hidden="true" style={{ display: "block", width: 16, height: 16, minWidth: 16, maxWidth: 16, minHeight: 16, maxHeight: 16, overflow: "hidden", lineHeight: 0 }}>
          <NavigationIcon icon={item.icon} size={16} className={active ? "text-blue-600 dark:text-blue-300" : "text-gray-400 dark:text-slate-400"} />
        </span>
        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
          <span className={`block leading-5 ${active ? "font-semibold" : "font-medium"}`}>{item.name}</span>
          {(searching || active) && <span className="mt-0.5 block text-xs leading-4 text-(--muted)">{item.description}</span>}
        </span>
        {active && <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />}
      </Link>
    );
  };

  return (
    <>
      {isOpen && (
        <button type="button" aria-label="Navigation schließen" tabIndex={-1} className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] md:hidden" onClick={onClose} />
      )}
      <aside
        id="app-sidebar"
        ref={asideRef}
        aria-label="Bereichsnavigation"
        inert={!isOpen && !isDesktop}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[calc(100vw-2rem)] flex-col border-r border-(--border) bg-(--card) text-foreground shadow-lg transition-transform duration-200 motion-reduce:transition-none md:sticky md:top-16 md:h-[calc(100dvh-4rem)] md:max-w-none md:shrink-0 md:shadow-none ${isOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}
      >
        <div className="shrink-0 border-b border-(--border) px-4 pb-4 pt-5">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Arbeitsbereiche</h2>
              <p className="mt-0.5 text-xs text-(--muted)">Nach Aufgaben geordnet</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Navigation schließen" className="flex h-9 w-9 items-center justify-center rounded-lg text-(--muted) hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-blue-500 md:hidden dark:hover:bg-slate-800">
              <NavigationIcon icon={XMarkIcon} size={18} />
            </button>
          </div>
          <label htmlFor="sidebar-search" className="sr-only">Bereiche nach Name oder Beschreibung suchen</label>
          <div className="relative">
            <NavigationIcon icon={MagnifyingGlassIcon} size={16} className="pointer-events-none absolute left-3 top-3 text-(--muted)" />
            <input
              ref={searchRef}
              id="sidebar-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Bereich suchen …"
              autoComplete="off"
              className="h-10 w-full rounded-lg border border-(--border) bg-(--surface) pl-9 pr-9 text-sm text-foreground placeholder:text-(--muted) focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 [&::-webkit-search-cancel-button]:appearance-none"
            />
            {query && (
              <button type="button" onClick={() => { setQuery(""); searchRef.current?.focus(); }} aria-label="Suche zurücksetzen" className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-md text-(--muted) hover:bg-gray-200 dark:hover:bg-slate-700">
                <NavigationIcon icon={XMarkIcon} size={16} />
              </button>
            )}
          </div>
          {searching && <p role="status" className="mt-2 text-xs text-(--muted)">{resultCount} {resultCount === 1 ? "Bereich gefunden" : "Bereiche gefunden"}</p>}
        </div>
        <nav aria-label="Hauptnavigation" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-4">
          {quickItems.length > 0 && (
            <div>
              <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-(--muted)">Schnellzugriff</p>
              <div className="space-y-0.5">{quickItems.map(renderLink)}</div>
            </div>
          )}
          {groups.map((group) => {
            const containsActive = group.items.some((item) => item.href === activeHref);
            const overrides = expanded.path === pathname ? expanded.groups : {};
            const open = searching || (overrides[group.id] ?? containsActive);
            return (
              <div key={group.id} className="border-t border-(--border) pt-2">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`sidebar-group-${group.id}`}
                  onClick={() => {
                    if (!searching) setExpanded({ path: pathname, groups: { ...overrides, [group.id]: !open } });
                  }}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-slate-800 ${containsActive ? "text-blue-700 dark:text-blue-300" : "text-(--muted)"}`}
                >
                  <span className="flex-1">{group.name}</span>
                  <span className="text-[10px] font-normal tabular-nums opacity-70">{group.items.length}</span>
                  <NavigationIcon icon={ChevronDownIcon} size={14} className={`text-(--muted) transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
                </button>
                <div id={`sidebar-group-${group.id}`} hidden={!open} className="mt-1 space-y-0.5">{group.items.map(renderLink)}</div>
              </div>
            );
          })}
          {resultCount === 0 && (
            <div className="px-3 py-6 text-center">
              <p className="text-sm font-medium">Kein Bereich gefunden</p>
              <p className="mt-2 text-xs leading-5 text-(--muted)">Versuche zum Beispiel „Anschreiben“, „Interview“ oder „Kontakte“.</p>
              <button type="button" onClick={() => { setQuery(""); searchRef.current?.focus(); }} className="mt-3 text-sm font-medium text-blue-600 underline underline-offset-4 dark:text-blue-300">Alle Bereiche anzeigen</button>
            </div>
          )}
        </nav>
        <div className="shrink-0 border-t border-(--border) px-6 py-3 text-[11px] text-(--muted)">
          {visibleItems.length} {visibleItems.length === 1 ? "Bereich verfügbar" : "Bereiche verfügbar"}
          {isReadOnly && viewAs && <span className="ml-2">· Leseansicht</span>}
        </div>
      </aside>
    </>
  );
}
