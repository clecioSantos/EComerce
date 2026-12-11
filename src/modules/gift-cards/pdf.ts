import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";

export interface GiftCardPdfInput {
  storeName: string;
  primaryColor: string;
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
  const ink = rgb(0.11, 0.16, 0.2);
  const muted = rgb(0.33, 0.38, 0.41);
  const brand = /^#[a-f0-9]{6}$/i.test(input.primaryColor)
    ? input.primaryColor
    : "#202b35";
  const accent = rgb(
    ...([1, 3, 5].map((start) => parseInt(brand.slice(start, start + 2), 16) / 255) as [
      number,
      number,
      number,
    ]),
  );
  page.drawRectangle({
    x: 0,
    y: 0,
    width: 842,
    height: 500,
    color: rgb(0.98, 0.97, 0.94),
  });
  page.drawRectangle({ x: 0, y: 488, width: 842, height: 12, color: accent });
  page.drawRectangle({
    x: 36,
    y: 36,
    width: 770,
    height: 428,
    borderColor: rgb(0.82, 0.82, 0.78),
    borderWidth: 1,
  });
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    font = regular,
    maxWidth = 700,
  ) => {
    const safe = encodable(value, font);
    const width = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, {
      x,
      y,
      size: Math.min(size, width ? (size * maxWidth) / width : size),
      font,
      color: ink,
    });
  };
  if (input.logo) {
    const image = await doc.embedPng(input.logo);
    const scaled = image.scale(Math.min(110 / image.width, 52 / image.height));
    page.drawImage(image, { x: 62, y: 388, ...scaled });
    text(input.storeName, 190, 407, 22, bold, 560);
  } else {
    text(input.storeName, 62, 407, 26, bold, 700);
  }
  text("CARTÃO DE PRESENTE", 62, 331, 28, bold, 475);
  text("Um presente para escolher o que combina com você.", 62, 302, 13, regular, 470);
  const value = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(input.amount / 100);
  text(value, 62, 215, 52, bold, 465);
  text(
    "Apresente este cartão ao lojista para utilizar o valor.",
    62,
    169,
    12,
    regular,
    470,
  );
  text(
    "Uso único no site ou na loja física. Sem saldo remanescente.",
    62,
    149,
    11,
    regular,
    470,
  );
  text(
    "A validade e o uso são confirmados no site no momento do resgate.",
    62,
    129,
    11,
    regular,
    470,
  );
  text(`Código: ${input.code}`, 62, 99, 22, bold, 470);
  const qr = await doc.embedPng(
    await QRCode.toBuffer(url, { errorCorrectionLevel: "M", margin: 4, width: 600 }),
  );
  page.drawImage(qr, { x: 592, y: 157, width: 176, height: 176 });
  text("CONSULTAR CARTÃO", 604, 139, 11, bold, 164);
  text(
    "Digite este código no checkout ou apresente o QR code na loja.",
    62,
    76,
    10,
    regular,
    470,
  );
  page.drawText(new URL(input.siteUrl).host, {
    x: 592,
    y: 76,
    size: 10,
    font: regular,
    color: muted,
  });
  return doc.save();
}
