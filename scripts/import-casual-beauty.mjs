import "dotenv/config";
import { readFile, writeFile, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import pg from "pg";
import sharp from "sharp";

// Never reset or reseed a live store. Existing slugs, edits and stock are preserved.
const root = fileURLToPath(new URL("../", import.meta.url));
const catalog = JSON.parse(
  await readFile(new URL("./catalogs/casual-beauty.json", import.meta.url), "utf8"),
);
const seen = new Set();
if (!Number.isInteger(catalog.stockPerVariant) || catalog.stockPerVariant < 1)
  throw Error("Invalid demo stock");
for (const product of catalog.products) {
  if (!/^demo-[a-z0-9-]+$/.test(product.slug) || seen.has(product.slug))
    throw Error("Invalid or duplicate product slug");
  seen.add(product.slug);
  if (
    !catalog.brands.some((b) => b[0] === product.brand) ||
    !catalog.categories.some((c) => c[0] === product.category)
  )
    throw Error("Unknown brand/category");
  if (
    !Number.isFinite(product.price) ||
    product.price <= 0 ||
    !product.options.length ||
    !product.images.length
  )
    throw Error("Incomplete product");
  const signatures = product.options.map((o) =>
    JSON.stringify(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))),
  );
  if (new Set(signatures).size !== signatures.length)
    throw Error("Duplicate options for " + product.slug);
  for (const dimension of ["weight", "width", "height", "length"])
    if (!(product.logistics[dimension] > 0)) throw Error("Invalid shipping estimate");
  for (const image of product.images) {
    if (!/^\/catalog\/casual-beauty-v1\/[a-z0-9-]+\.(jpg|png)$/.test(image.url))
      throw Error("Unexpected asset path");
    if (!image.source.startsWith("https://")) throw Error("Missing source provenance");
    const asset = path.join(root, "public", image.url);
    await access(asset);
    const metadata = await sharp(asset).metadata();
    if (metadata.width < 300 || metadata.height < 300) throw Error("Image too small");
    if (
      image.attribute &&
      !product.options.some((o) => o[image.attribute]?.[0] === image.value)
    )
      throw Error("Photo has no matching option");
  }
  if (product.type === "roupas")
    for (const o of product.options) {
      if (!product.images.some((i) => i.attribute === "cor" && i.value === o.cor[0]))
        throw Error("Color has no linked photo");
    }
}
const template = await readFile(
  new URL("./import-casual-beauty.sql", import.meta.url),
  "utf8",
);
const sql = template.replace(
  "__CATALOG_JSON__",
  "'" + JSON.stringify(catalog).replaceAll("'", "''") + "'",
);
const outputIndex = process.argv.indexOf("--sql");
if (outputIndex >= 0) {
  const target = process.argv[outputIndex + 1];
  if (!target || target.startsWith("--")) throw Error("--sql requires an output path");
  await writeFile(target, sql, { encoding: "utf8", flag: "wx" });
}
const summary = {
  collection: catalog.collection,
  products: catalog.products.length,
  variants: catalog.products.reduce((n, p) => n + p.options.length, 0),
  images: catalog.products.reduce((n, p) => n + p.images.length, 0),
  stockPerVariant: catalog.stockPerVariant,
};
if (process.argv.includes("--apply")) {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL must be configured");
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10000,
  });
  try {
    await client.connect();
    client.on("notice", (notice) => console.log(notice.message));
    await client.query(sql);
    console.log(JSON.stringify({ mode: "applied", ...summary }));
  } finally {
    await client.end();
  }
} else
  console.log(
    JSON.stringify({
      mode: "validated-only",
      ...summary,
      existingProductsPreserved: true,
    }),
  );
