"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckSquare,
  Compass,
  FileSignature,
  FolderKanban,
  Home,
  KanbanSquare,
  Lock,
  LogOut,
  Menu,
  MessageSquareText,
  Plus,
  Search,
  Settings,
  Target,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { AuthUser } from "@/lib/permissions";
import { getInitials } from "@/lib/format";
import { clearApiCache, fetchJsonCached, prefetchJson } from "@/lib/client-cache";
import {
  LEAD_STAGE_MAP,
  PROJECT_STATUS_MAP,
  PROPOSAL_STATUS_MAP,
  TASK_STATUS_MAP,
} from "@/lib/constants";
import type {
  LeadStage,
  ProjectStatus,
  ProposalStatus,
  TaskStatus,
} from "@/db/schema";
import { TaskDrawer } from "@/components/TaskDrawer";
import type { SimpleProject } from "@/components/TaskFormModal";
import type { SimpleUser } from "@/components/LeadFormModal";

interface SearchResults {
  leads: {
    id: string;
    company: string;
    contactName: string;
    stage: LeadStage;
  }[];
  proposals: {
    id: string;
    title: string;
    status: ProposalStatus;
  }[];
  clients: {
    id: string;
    name: string;
    company: string;
    status: string;
  }[];
  projects: {
    id: string;
    name: string;
    status: ProjectStatus;
    clientCompany: string;
  }[];
  tasks: {
    id: string;
    title: string;
    status: TaskStatus;
    projectId: string | null;
    projectName: string | null;
  }[];
  meetings?: {
    id: string;
    title: string;
    clientCompany: string | null;
    leadCompany?: string | null;
  }[];
  secrets?: {
    id: string;
    name: string;
    service: string;
    projectId: string | null;
    projectName: string | null;
  }[];
  contacts: {
    id: string;
    name: string;
    role: string | null;
    clientId: string;
    clientCompany: string;
  }[];
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefixes: string[];
  exact?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: "Operação",
    items: [
      {
        href: "/",
        label: "Início",
        icon: Home,
        matchPrefixes: ["/"],
        exact: true,
      },
      {
        href: "/projetos",
        label: "Projetos",
        icon: FolderKanban,
        matchPrefixes: ["/projetos"],
      },
      {
        href: "/clientes",
        label: "Clientes",
        icon: Building2,
        matchPrefixes: ["/clientes"],
      },
      {
        href: "/tarefas",
        label: "Tarefas",
        icon: CheckSquare,
        matchPrefixes: ["/tarefas"],
      },
      {
        href: "/reunioes",
        label: "Reuniões",
        icon: MessageSquareText,
        matchPrefixes: ["/reunioes"],
      },
    ],
  },
  {
    title: "Negócio",
    items: [
      {
        href: "/comercial/pipeline",
        label: "Comercial",
        icon: KanbanSquare,
        matchPrefixes: ["/comercial"],
      },
      {
        href: "/financeiro",
        label: "Financeiro",
        icon: Wallet,
        matchPrefixes: ["/financeiro"],
      },
      {
        href: "/contratos",
        label: "Contratos",
        icon: FileSignature,
        matchPrefixes: ["/contratos"],
      },
      {
        href: "/planejamento",
        label: "Metas 2027",
        icon: Compass,
        matchPrefixes: ["/planejamento"],
      },
    ],
  },
  {
    title: "Sistema",
    items: [
      {
        href: "/cofre",
        label: "Cofre",
        icon: Lock,
        matchPrefixes: ["/cofre"],
      },
      {
        href: "/configuracoes",
        label: "Configurações",
        icon: Settings,
        matchPrefixes: ["/configuracoes"],
      },
    ],
  },
];

const NAV_PREFETCH_API: Record<string, string[]> = {
  "/": ["/api/dashboard?period=30d"],
  "/projetos": ["/api/projects?", "/api/clients", "/api/users"],
  "/clientes": ["/api/clients"],
  "/tarefas": ["/api/tasks?view=all", "/api/users", "/api/projects"],
  "/comercial/pipeline": ["/api/leads?", "/api/users"],
  "/financeiro": ["/api/financial?", "/api/clients", "/api/projects"],
  "/contratos": ["/api/contracts", "/api/company"],
  "/planejamento": ["/api/strategic?year=2027", "/api/users"],
  "/reunioes": ["/api/meetings?", "/api/clients", "/api/projects"],
  "/configuracoes": ["/api/users", "/api/company"],
};

function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return item.matchPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function AppShell({
  user,
  children,
}: {
  user: AuthUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Command Palette (Ctrl+K)
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResults | null>(null);
  const paletteInputRef = useRef<HTMLInputElement>(null);

  // Quick Task Drawer global
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [drawerProjects, setDrawerProjects] = useState<SimpleProject[]>([]);
  const [drawerUsers, setDrawerUsers] = useState<SimpleUser[]>([]);

  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    setPaletteOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape" && paletteOpen) {
        setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen]);

  useEffect(() => {
    if (paletteOpen) {
      setTimeout(() => paletteInputRef.current?.focus(), 20);
    } else {
      setQuery("");
      setResults(null);
    }
  }, [paletteOpen]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!paletteOpen || trimmed.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = (await res.json()) as SearchResults;
          setResults(data);
        }
      } catch {
        // Ignora abort
      } finally {
        setSearching(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, paletteOpen]);

  async function openGlobalQuickTask() {
    setPaletteOpen(false);
    setQuickTaskOpen(true);
    try {
      const [pData, uData] = await Promise.all([
        fetchJsonCached<{ projects: SimpleProject[] }>("/api/projects", {
          maxAgeMs: 60_000,
        }).catch(() => null),
        fetchJsonCached<{ users: SimpleUser[] }>("/api/users", {
          maxAgeMs: 60_000,
        }).catch(() => null),
      ]);
      if (pData) setDrawerProjects(pData.projects ?? []);
      if (uData) setDrawerUsers(uData.users ?? []);
    } catch {
      // ignora
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      clearApiCache();
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const hasAnySearchResult =
    results &&
    (results.leads.length > 0 ||
      (results.proposals?.length ?? 0) > 0 ||
      results.clients.length > 0 ||
      results.projects.length > 0 ||
      (results.tasks?.length ?? 0) > 0 ||
      (results.meetings?.length ?? 0) > 0 ||
      (results.secrets?.length ?? 0) > 0 ||
      results.contacts.length > 0);

  const renderNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isNavActive(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        onMouseEnter={() => {
          const urls = NAV_PREFETCH_API[item.href];
          if (urls) urls.forEach((u) => prefetchJson(u));
        }}
        onFocus={() => {
          const urls = NAV_PREFETCH_API[item.href];
          if (urls) urls.forEach((u) => prefetchJson(u));
        }}
        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-colors duration-150 ${
          active
            ? "bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.06)] ring-1 ring-[#E6E6E0]"
            : "text-[#575751] hover:bg-[#E6E6E0]/55 hover:text-[#141413]"
        }`}
      >
        <Icon
          className={`h-4 w-4 shrink-0 ${
            active ? "text-[#0F766E]" : "text-[#86867E]"
          }`}
        />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-[#E6E6E0] bg-[#F1F1ED] text-[#141413]">
      {/* Brand */}
      <div className="flex h-14 items-center gap-2.5 px-4">
        <img
          src="/valemind-icon.png"
          alt="ValeMind"
          className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-black/10"
        />
        <span className="truncate text-sm font-semibold tracking-tight text-[#141413]">
          ValeMind OS
        </span>
      </div>

      {/* Quick Search Trigger */}
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E6E6E0] bg-white/80 px-2.5 py-1.5 text-xs text-[#86867E] transition-colors hover:border-[#D5D5CC] hover:bg-white hover:text-[#575751]"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" />
            Buscar...
          </span>
          <kbd className="rounded border border-[#E6E6E0] bg-[#F7F7F5] px-1.5 py-0.5 text-[10px] font-medium text-[#86867E]">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#86867E]">
              {section.title}
            </p>
            <div className="space-y-0.5">{section.items.map(renderNavLink)}</div>
          </div>
        ))}
      </nav>

      {/* Footer User */}
      <div className="border-t border-[#E6E6E0] p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0F766E]/12 text-[11px] font-semibold text-[#0F766E]">
            {getInitials(user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-[#141413]">
              {user.name}
            </p>
            <p className="truncate text-[11px] text-[#86867E]">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            title="Sair"
            className="rounded-md p-1.5 text-[#86867E] transition-colors hover:bg-[#E6E6E0]/70 hover:text-[#141413] disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F7F5]">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] print:hidden lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#141413]/35"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex w-[248px] flex-col">
            {sidebarContent}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3.5 rounded-lg p-1.5 text-[#575751] hover:bg-[#E6E6E0]/70"
              aria-label="Fechar menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col print:pl-0 lg:pl-[232px]">
        <header className="sticky top-0 z-20 flex h-13 items-center justify-between gap-3 border-b border-[#E6E6E0] bg-[#F7F7F5]/90 px-4 backdrop-blur-sm print:hidden sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-[#575751] hover:bg-[#E6E6E0]/60 lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-[#E6E6E0] bg-white px-3 py-1.5 text-xs text-[#86867E] transition-colors hover:border-[#D5D5CC] hover:text-[#575751] lg:hidden"
            >
              <Search className="h-3.5 w-3.5" />
              Buscar...
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openGlobalQuickTask}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#115E59]"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova tarefa
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 print:p-0 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      {/* Command Palette Modal (Ctrl+K) */}
      {paletteOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
          <div
            className="fixed inset-0 bg-[#141413]/30"
            onClick={() => setPaletteOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Paleta de comandos e busca"
            className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-[#E6E6E0] bg-white shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-[#E6E6E0] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[#86867E]" />
              <input
                ref={paletteInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar clientes, workspaces, tarefas, leads, atas ou ir para..."
                className="flex-1 bg-transparent text-sm text-[#141413] placeholder:text-[#86867E] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[#86867E] hover:bg-[#F3F3EF]"
              >
                ESC
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              {query.trim().length < 2 ? (
                <div className="space-y-1 p-1">
                  <p className="px-2.5 py-1 text-[11px] font-medium text-[#86867E]">
                    Ações rápidas
                  </p>
                  <button
                    type="button"
                    onClick={openGlobalQuickTask}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm text-[#141413] hover:bg-[#F3F3EF]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Plus className="h-4 w-4 text-[#0F766E]" />
                      Criar nova tarefa
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#86867E]" />
                  </button>
                  {NAV_SECTIONS.flatMap((s) => s.items).map((nav) => {
                    const Icon = nav.icon;
                    return (
                      <Link
                        key={nav.href}
                        href={nav.href}
                        onClick={() => setPaletteOpen(false)}
                        className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm text-[#141413] hover:bg-[#F3F3EF]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 text-[#86867E]" />
                          Ir para {nav.label}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-[#86867E]" />
                      </Link>
                    );
                  })}
                </div>
              ) : searching ? (
                <p className="px-3 py-8 text-center text-xs text-[#86867E]">
                  Buscando no ValeMind OS...
                </p>
              ) : !hasAnySearchResult ? (
                <p className="px-3 py-8 text-center text-xs text-[#86867E]">
                  Nenhum resultado para &ldquo;{query.trim()}&rdquo;.
                </p>
              ) : (
                <div className="space-y-3 p-1">
                  {results.projects.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86867E]">
                        Workspaces & Projetos
                      </p>
                      {results.projects.map((p) => (
                        <Link
                          key={p.id}
                          href={`/projetos/${p.id}`}
                          onClick={() => setPaletteOpen(false)}
                          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-[#F3F3EF]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <FolderKanban className="h-4 w-4 shrink-0 text-[#0F766E]" />
                            <span className="truncate font-medium text-[#141413]">
                              {p.name}
                            </span>
                            <span className="truncate text-xs text-[#86867E]">
                              {p.clientCompany}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${PROJECT_STATUS_MAP[p.status].badgeClass}`}
                          >
                            {PROJECT_STATUS_MAP[p.status].label}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.clients.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86867E]">
                        Clientes
                      </p>
                      {results.clients.map((c) => (
                        <Link
                          key={c.id}
                          href={`/clientes/${c.id}`}
                          onClick={() => setPaletteOpen(false)}
                          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-[#F3F3EF]"
                        >
                          <Building2 className="h-4 w-4 shrink-0 text-[#575751]" />
                          <span className="truncate font-medium text-[#141413]">
                            {c.company}
                          </span>
                          <span className="truncate text-xs text-[#86867E]">
                            {c.name}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.tasks && results.tasks.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86867E]">
                        Tarefas
                      </p>
                      {results.tasks.map((t) => (
                        <Link
                          key={t.id}
                          href={
                            t.projectId
                              ? `/projetos/${t.projectId}`
                              : `/tarefas?q=${encodeURIComponent(t.title)}`
                          }
                          onClick={() => setPaletteOpen(false)}
                          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-[#F3F3EF]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <CheckSquare className="h-4 w-4 shrink-0 text-[#575751]" />
                            <span className="truncate font-medium text-[#141413]">
                              {t.title}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${TASK_STATUS_MAP[t.status].badgeClass}`}
                          >
                            {TASK_STATUS_MAP[t.status].label}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.leads.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86867E]">
                        Leads
                      </p>
                      {results.leads.map((l) => (
                        <Link
                          key={l.id}
                          href={`/comercial/leads?q=${encodeURIComponent(l.company)}`}
                          onClick={() => setPaletteOpen(false)}
                          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-[#F3F3EF]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Target className="h-4 w-4 shrink-0 text-amber-600" />
                            <span className="truncate font-medium text-[#141413]">
                              {l.company}
                            </span>
                            <span className="truncate text-xs text-[#86867E]">
                              {l.contactName}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${LEAD_STAGE_MAP[l.stage].badgeClass}`}
                          >
                            {LEAD_STAGE_MAP[l.stage].label}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.meetings && results.meetings.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86867E]">
                        Reuniões
                      </p>
                      {results.meetings.map((m) => (
                        <Link
                          key={m.id}
                          href={`/reunioes/${m.id}`}
                          onClick={() => setPaletteOpen(false)}
                          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-[#F3F3EF]"
                        >
                          <MessageSquareText className="h-4 w-4 shrink-0 text-[#0F766E]" />
                          <span className="truncate font-medium text-[#141413]">
                            {m.title}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.proposals && results.proposals.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86867E]">
                        Propostas
                      </p>
                      {results.proposals.map((pr) => (
                        <Link
                          key={pr.id}
                          href="/comercial/propostas"
                          onClick={() => setPaletteOpen(false)}
                          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-[#F3F3EF]"
                        >
                          <span className="truncate font-medium text-[#141413]">
                            {pr.title}
                          </span>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${PROPOSAL_STATUS_MAP[pr.status].badgeClass}`}
                          >
                            {PROPOSAL_STATUS_MAP[pr.status].label}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.secrets && results.secrets.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86867E]">
                        Cofre
                      </p>
                      {results.secrets.map((sc) => (
                        <Link
                          key={sc.id}
                          href={`/cofre?q=${encodeURIComponent(sc.name)}`}
                          onClick={() => setPaletteOpen(false)}
                          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-[#F3F3EF]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Lock className="h-4 w-4 shrink-0 text-[#575751]" />
                            <span className="truncate font-medium text-[#141413]">
                              {sc.name}
                            </span>
                          </div>
                          <span className="shrink-0 rounded bg-[#F3F3EF] px-2 py-0.5 text-[11px] text-[#575751]">
                            {sc.service}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.contacts.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86867E]">
                        Contatos
                      </p>
                      {results.contacts.map((ct) => (
                        <Link
                          key={ct.id}
                          href={`/clientes/${ct.clientId}`}
                          onClick={() => setPaletteOpen(false)}
                          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-[#F3F3EF]"
                        >
                          <Users className="h-4 w-4 shrink-0 text-[#86867E]" />
                          <span className="truncate font-medium text-[#141413]">
                            {ct.name}
                          </span>
                          <span className="truncate text-xs text-[#86867E]">
                            {ct.clientCompany}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Global Quick Task Drawer */}
      <TaskDrawer
        open={quickTaskOpen}
        onClose={() => setQuickTaskOpen(false)}
        defaultAssigneeId={user.id}
        projects={drawerProjects}
        users={drawerUsers}
        onSaved={() => {
          router.refresh();
          window.dispatchEvent(new CustomEvent("valemind:data-updated"));
        }}
      />
    </div>
  );
}
