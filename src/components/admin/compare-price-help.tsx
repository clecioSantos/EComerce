"use client";

import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";

export function ComparePriceHelp() {
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        aria-label="O que é o preço comparativo?"
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none"
      >
        ?
      </PopoverTrigger>
      <PopoverContent align="start" className="max-w-[calc(100vw-2rem)] space-y-1 p-4">
        <PopoverTitle>Preço comparativo</PopoverTitle>
        <p>
          É o preço de referência usado para mostrar uma promoção, no formato “de X por
          Y”. O valor cobrado é o preço de venda.
        </p>
        <p>
          Exemplo: preço de venda de <strong>R$ 99,90</strong> e comparativo de{" "}
          <strong>R$ 129,90</strong> aparecem como <s>R$ 129,90</s>{" "}
          <strong>R$ 99,90</strong>.
        </p>
        <p className="text-muted-foreground">
          É opcional. Se não houver promoção, deixe vazio.
        </p>
      </PopoverContent>
    </Popover>
  );
}
