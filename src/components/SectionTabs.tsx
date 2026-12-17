"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface SectionTabItem {
  href: string;
  label: string;
  exact?: boolean;
}

export function SectionTabs({ items }: { items: SectionTabItem[] }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegação da seção"
      className="flex items-center gap-1 border-b border-[#E6E6E0]"
    >
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`relative px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 ${
              active
                ? "text-[#141413]"
                : "text-[#575751] hover:text-[#141413]"
            }`}
          >
            {item.label}
            {active ? (
              <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#0F766E]" />
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export const WORKSPACE_TABS: SectionTabItem[] = [
  { href: "/projetos", label: "Projetos & Workspaces", exact: true },
  { href: "/clientes", label: "Clientes", exact: true },
];

export const COMMERCIAL_TABS: SectionTabItem[] = [
  { href: "/comercial/pipeline", label: "Funil Kanban", exact: true },
  { href: "/comercial/leads", label: "Lista de Leads", exact: true },
  { href: "/comercial/propostas", label: "Propostas", exact: true },
];

export const FINANCE_TABS: SectionTabItem[] = [
  { href: "/financeiro", label: "Caixa & MRR", exact: true },
  { href: "/contratos", label: "Contratos", exact: true },
];
