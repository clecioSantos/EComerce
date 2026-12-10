"use client";

import {
  Bot,
  Banknote,
  Truck,
  ChartNoAxesCombined,
  Bell,
  Link2,
  Boxes,
  CreditCard,
  Gift,
  LayoutDashboard,
  Menu,
  Package,
  Percent,
  Settings,
  Shapes,
  ShoppingCart,
  Store,
  RotateCcw,
  Tags,
  Ticket,
  Users,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/produtos", label: "Produtos", icon: Package },
  { href: "/admin/categorias", label: "Categorias", icon: Shapes },
  { href: "/admin/tipos", label: "Tipos de produto", icon: Boxes },
  { href: "/admin/atributos", label: "Atributos", icon: Tags },
  { href: "/admin/caixa", label: "Caixa", icon: Banknote },
  { href: "/admin/entradas", label: "Entrada de mercadorias", icon: Truck },
  { href: "/admin/fornecedores", label: "Fornecedores", icon: Truck },
  { href: "/admin/reposicao", label: "Reposição e avisos", icon: Bell },
  { href: "/admin/financeiro", label: "Custos e lucro", icon: ChartNoAxesCombined },
  { href: "/admin/links", label: "Links de venda", icon: Link2 },
  { href: "/admin/estoque", label: "Estoque", icon: Warehouse },
  { href: "/admin/pedidos", label: "Pedidos", icon: ShoppingCart },
  { href: "/admin/vendas", label: "Vendas presenciais", icon: Store },
  { href: "/admin/devolucoes", label: "Devoluções e trocas", icon: RotateCcw },
  { href: "/admin/condicionais", label: "Condicionais", icon: Boxes },
  { href: "/admin/pagamentos", label: "Pagamentos", icon: CreditCard },
  { href: "/admin/clientes", label: "Clientes", icon: Users },
  { href: "/admin/cupons", label: "Cupons", icon: Ticket },
  { href: "/admin/cartoes-presente", label: "Cartões de presente", icon: Gift },
  { href: "/admin/promocoes", label: "Promoções", icon: Percent },
  { href: "/admin/agente", label: "Agente de vendas", icon: Bot },
  { href: "/admin/configuracoes", label: "Configurações", icon: Settings },
];

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav className="flex max-h-[calc(100dvh-4rem)] flex-col gap-1 overflow-y-auto p-3">
      {NAV_ITEMS.map((item) => {
        const active =
          item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminSidebar() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <aside className="bg-background hidden w-64 shrink-0 border-r md:block">
        <div className="flex h-16 items-center border-b px-5 font-semibold">Painel</div>
        <NavList />
      </aside>

      <div className="bg-background flex h-16 items-center justify-between border-b px-4 md:hidden">
        <span className="font-semibold">Painel</span>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger render={<Button variant="ghost" size="icon" />}>
            <Menu className="size-5" />
            <span className="sr-only">Abrir menu</span>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-0">
            <div className="flex h-16 items-center border-b px-5 font-semibold">
              Painel
            </div>
            <NavList onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
