"use client";

import { ChevronDown, Menu } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export interface NavCategory {
  name: string;
  slug: string;
  children: NavCategory[];
}

function CategoryItem({
  category,
  onNavigate,
}: {
  category: NavCategory;
  onNavigate: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const childrenId = useId();

  return (
    <li className="min-w-0">
      <div className="flex items-center gap-1">
        <Link
          href={`/categorias/${category.slug}`}
          onClick={onNavigate}
          className="hover:bg-accent min-w-0 flex-1 rounded-md px-2 py-2 text-sm font-medium break-words"
        >
          {category.name}
        </Link>
        {category.children.length > 0 && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${expanded ? "Recolher" : "Expandir"} ${category.name}`}
            aria-expanded={expanded}
            aria-controls={childrenId}
            onClick={() => setExpanded((value) => !value)}
          >
            <ChevronDown
              aria-hidden="true"
              className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </Button>
        )}
      </div>
      {category.children.length > 0 && (
        <ul id={childrenId} hidden={!expanded} className="ml-3 border-l pl-2">
          {expanded &&
            category.children.map((child) => (
              <CategoryItem key={child.slug} category={child} onNavigate={onNavigate} />
            ))}
        </ul>
      )}
    </li>
  );
}

export function MobileMenu({
  categories,
  giftCardsEnabled = false,
}: {
  categories: NavCategory[];
  giftCardsEnabled?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" className="shrink-0 md:hidden" />}
      >
        <Menu className="size-5" />
        <span className="sr-only">Abrir menu</span>
      </SheetTrigger>
      <SheetContent side="left" className="w-80 overflow-hidden">
        <SheetHeader className="shrink-0">
          <SheetTitle>Menu</SheetTitle>
        </SheetHeader>
        <nav
          aria-label="Categorias da loja"
          className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-4 pb-6"
        >
          <Link
            href="/produtos"
            onClick={() => setOpen(false)}
            className="hover:bg-accent rounded-md px-2 py-2 text-sm font-medium"
          >
            Catálogo
          </Link>
          <ul className="shrink-0 space-y-1">
            {giftCardsEnabled && (
              <li>
                <Link
                  href="/cartoes-presente"
                  onClick={() => setOpen(false)}
                  className="hover:bg-accent block rounded-md px-2 py-2 text-sm font-medium"
                >
                  Cartão de presente
                </Link>
              </li>
            )}
            {open &&
              categories.map((category) => (
                <CategoryItem
                  key={category.slug}
                  category={category}
                  onNavigate={() => setOpen(false)}
                />
              ))}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
