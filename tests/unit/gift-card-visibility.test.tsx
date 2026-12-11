import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/modules/categories/category.service", () => ({
  getCategoryTree: async () => [],
}));
vi.mock("@/components/layout/cart-button", () => ({ CartButton: () => null }));
vi.mock("@/components/layout/user-menu", () => ({ UserMenu: () => null }));
vi.mock("@/components/layout/search-bar", () => ({ SearchBar: () => null }));
import { StoreHeader } from "@/components/layout/store-header";
import { StoreFooter } from "@/components/layout/store-footer";
import { MobileMenu } from "@/components/layout/mobile-menu";

const appearance = {
  name: "Loja",
  logoUrl: "",
  tagline: "Sua loja",
  primaryColor: "#202b35",
  accentColor: "#d7a66a",
};
afterEach(cleanup);
describe("gift card buying links", () => {
  it("hides the desktop and footer links when sales are disabled", async () => {
    const { container } = render(
      <>
        {await StoreHeader({
          cartCount: 0,
          user: null,
          appearance,
          giftCardsEnabled: false,
        })}
        <StoreFooter appearance={appearance} giftCardsEnabled={false} />
      </>,
    );
    expect(container.querySelector('a[href="/cartoes-presente"]')).toBeNull();
  });
  it("shows desktop and footer links only when enabled", async () => {
    const { container } = render(
      <>
        {await StoreHeader({
          cartCount: 0,
          user: null,
          appearance,
          giftCardsEnabled: true,
        })}
        <StoreFooter appearance={appearance} giftCardsEnabled />
      </>,
    );
    expect(container.querySelectorAll('a[href="/cartoes-presente"]')).toHaveLength(2);
  });
  it("does not expose the purchase option in the expanded mobile menu when disabled", async () => {
    render(<MobileMenu categories={[]} giftCardsEnabled={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    await screen.findByRole("link", { name: "Catálogo" });
    expect(
      screen.queryByRole("link", { name: "Cartão de presente" }),
    ).not.toBeInTheDocument();
  });
  it("shows the purchase option in the expanded mobile menu when enabled", async () => {
    render(<MobileMenu categories={[]} giftCardsEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    expect(
      await screen.findByRole("link", { name: "Cartão de presente" }),
    ).toHaveAttribute("href", "/cartoes-presente");
  });
});
