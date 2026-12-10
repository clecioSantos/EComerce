import { lookup } from "node:dns/promises";
import { get } from "node:https";
import sharp from "sharp";

function publicAddress(address: string) {
  const [a, b] = address.split(".").map(Number);
  return (
    a > 0 &&
    a !== 10 &&
    a !== 127 &&
    a < 224 &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || b === 0)) &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 198 && (b === 18 || b === 19))
  );
}

// Pin the validated public IPv4 address, deny redirects, and bound bytes/time.
export async function loadGiftCardLogo(source: string): Promise<Buffer> {
  const url = new URL(source);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443")
  ) {
    throw new Error("O logotipo precisa estar em uma URL HTTPS pública.");
  }
  const { address } = await lookup(url.hostname, { family: 4 });
  if (!publicAddress(address))
    throw new Error("O logotipo precisa estar em um endereço público.");
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    const request = get(
      {
        hostname: address,
        servername: url.hostname,
        port: 443,
        path: url.pathname + url.search,
        headers: { Host: url.host },
        timeout: 5000,
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          reject(new Error("Não foi possível carregar o logotipo da loja."));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 2 * 1024 * 1024)
            request.destroy(new Error("Logotipo maior que 2 MB."));
          else chunks.push(chunk);
        });
        response.on("end", () => resolve(Buffer.concat(chunks)));
        response.on("error", reject);
      },
    );
    const timer = setTimeout(
      () => request.destroy(new Error("Tempo esgotado ao carregar o logotipo.")),
      7000,
    );
    request.on("close", () => clearTimeout(timer));
    request.on("timeout", () =>
      request.destroy(new Error("Tempo esgotado ao carregar o logotipo.")),
    );
    request.on("error", reject);
  });
  return sharp(bytes, { limitInputPixels: 16000000 })
    .resize(600, 200, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
}
