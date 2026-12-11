import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";

export interface GiftCardPdfInput {
  storeName: string;
  primaryColor: string;
  accentColor?: string;
  amount: number;
  token: string;
  code: string;
  siteUrl: string;
  logo?: Uint8Array;
}

function encodable(text: string, font: PDFFont) {
  return Array.from(text)
    .map((char) => {
      try {
        font.encodeText(char);
        return char;
      } catch {
        return "?";
      }
    })
    .join("");
}

export async function createGiftCardPdf(input: GiftCardPdfInput): Promise<Uint8Array> {
  const url = new URL(`/cartao-presente/${input.token}`, input.siteUrl).href;
  const doc = await PDFDocument.create();
  doc.setTitle(`Cartão de presente - ${input.storeName}`);
  doc.setAuthor(input.storeName);
  const page = doc.addPage([842, 500]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const color = (hex: string | undefined, fallback: string) => {
    const valid = hex && /^#[a-f0-9]{6}$/i.test(hex) ? hex : fallback;
    return rgb(...([1, 3, 5].map(
      (start) => parseInt(valid.slice(start, start + 2), 16) / 255,
    ) as [number, number, number]));
  };
  const brand = color(input.primaryColor, "#202b35");
  const accent = color(input.accentColor, "#d7a66a");
  const white = rgb(1, 1, 1);
  const dark = rgb(0.08, 0.1, 0.12);
  const linear = (channel: number) => channel <= 0.04045
    ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  const luminance = 0.2126 * linear(brand.red) +
    0.7152 * linear(brand.green) + 0.0722 * linear(brand.blue);
  const ink = luminance > 0.179 ? dark : white;

  page.drawRectangle({ x: 0, y: 0, width: 842, height: 500, color: brand });
  // Oversized concentric rings add texture without competing with the card details.
  for (const radius of [150, 190, 230]) {
    page.drawCircle({
      x: 520, y: 470, size: radius,
      borderColor: ink, borderWidth: 1, borderOpacity: 0.12,
    });
  }
  page.drawRectangle({ x: 48, y: 348, width: 48, height: 4, color: accent });
  page.drawRectangle({ x: 566, y: 0, width: 276, height: 500, color: white });
  page.drawRectangle({ x: 566, y: 0, width: 6, height: 500, color: accent });
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    font = regular,
    maxWidth = 470,
    textColor = ink,
  ) => {
    const safe = encodable(value, font);
    const width = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, {
      x,
      y,
      size: Math.min(size, width ? (size * maxWidth) / width : size),
      font,
      color: textColor,
    });
  };
  if (input.logo) {
    const image = await doc.embedPng(input.logo);
    const scaled = image.scale(Math.min(80 / image.width, 42 / image.height));
    page.drawRectangle({ x: 48, y: 392, width: 100, height: 64, color: white });
    page.drawImage(image, {
      x: 98 - scaled.width / 2, y: 424 - scaled.height / 2, ...scaled,
    });
    text(input.storeName, 164, 416, 21, bold, 354);
  } else {
    text(input.storeName, 48, 416, 25, bold);
  }
  text("Cartão de", 48, 288, 36, regular);
  text("presente", 48, 240, 48, bold);
  const value = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(input.amount / 100);
  text(value, 48, 142, 60, bold);
  page.drawLine({
    start: { x: 48, y: 103 }, end: { x: 518, y: 103 },
    color: ink, thickness: 0.75, opacity: 0.25,
  });
  text("CÓDIGO", 48, 66, 10, regular, 80);
  text(input.code, 124, 62, 23, bold, 394);
  const qr = await doc.embedPng(
    await QRCode.toBuffer(url, { errorCorrectionLevel: "M", margin: 4, width: 600 }),
  );
  page.drawImage(qr, { x: 602, y: 198, width: 204, height: 204 });
  text("CONSULTAR CARTÃO", 638, 177, 10, bold, 168, dark);
  page.drawRectangle({ x: 602, y: 108, width: 204, height: 42, color: brand });
  text("USAR NA LOJA ONLINE", 620, 124, 12, bold, 168, ink);
  const shopUrl = new URL(`/cartao-presente/${input.token}/usar`, input.siteUrl).href;
  page.node.addAnnot(doc.context.register(doc.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [602, 108, 806, 150],
    Border: [0, 0, 0],
    A: { S: "URI", URI: PDFString.of(shopUrl) },
  })));
  text(new URL(input.siteUrl).host, 602, 64, 11, regular, 204, dark);
  return doc.save();
}
