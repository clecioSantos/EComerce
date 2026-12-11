// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { createGiftCardPdf } from "@/modules/gift-cards/pdf";
import QRCode from "qrcode";

describe("gift card PDF", () => {
  it("creates a branded single page with the exact validation URL encoded in its QR", async () => {
    const token = "c".repeat(64);
    const spy = vi.spyOn(QRCode, "toBuffer");
    const logo = await sharp({
      create: { width: 180, height: 60, channels: 3, background: "#202b35" },
    })
      .png()
      .toBuffer();
    const bytes = await createGiftCardPdf({
      storeName: "Loja São João",
      primaryColor: "#202b35",
      amount: 15000,
      token,
      code: "ABCD2345EF",
      siteUrl: "https://loja.example",
      logo,
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe("Cartão de presente - Loja São João");
    expect(pdf.getPages()[0].getWidth()).toBe(842);
    expect(spy).toHaveBeenCalledWith(
      `https://loja.example/cartao-presente/${token}`,
      expect.objectContaining({ margin: 4 }),
    );
    spy.mockRestore();
  });
});
