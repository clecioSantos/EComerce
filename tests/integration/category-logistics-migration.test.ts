import "dotenv/config";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { it, expect } from "vitest";
// These fixtures are intended exclusively for an isolated local database.
const database = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
if (
  !["localhost", "127.0.0.1"].includes(database.hostname) ||
  database.pathname !== "/pos_test"
) {
  throw new Error("Use somente o PostgreSQL local descartável pos_test.");
}
it("applies the additive migration over existing records without modifying products or filling measures", async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  const schema = `migration_test_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA "${schema}"; SET LOCAL search_path TO "${schema}"`);
    await client.query(`CREATE TABLE stores (id TEXT PRIMARY KEY); INSERT INTO stores VALUES ('legacy-store');
      CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, "parentId" TEXT);
      INSERT INTO categories VALUES ('existing', 'Existing category', NULL);
      CREATE TABLE products (id TEXT PRIMARY KEY, "categoryId" TEXT);
      INSERT INTO products VALUES ('product', 'existing');
      CREATE TABLE product_variants (id TEXT PRIMARY KEY, weight DECIMAL(10,3));
      INSERT INTO product_variants VALUES ('variant', 0.650);`);
    await client.query(
      await readFile(
        "prisma/migrations/20261209120000_category_logistics/migration.sql",
        "utf8",
      ),
    );
    expect((await client.query("SELECT * FROM categories")).rows).toEqual([
      {
        id: "existing",
        name: "Existing category",
        parentId: null,
        storeId: "legacy-store",
        weight: null,
        height: null,
        width: null,
        length: null,
      },
    ]);
    expect((await client.query("SELECT * FROM products")).rows).toEqual([
      { id: "product", categoryId: "existing" },
    ]);
    expect(
      (await client.query("SELECT weight FROM product_variants")).rows[0].weight,
    ).toBe("0.650");
    await expect(client.query("UPDATE categories SET weight = 0")).rejects.toMatchObject({
      code: "23514",
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
