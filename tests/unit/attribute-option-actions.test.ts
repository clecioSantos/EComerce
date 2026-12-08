// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  attribute: vi.fn(),
  aggregate: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    productAttribute: { findUnique: mocks.attribute },
    productAttributeValue: { aggregate: mocks.aggregate, upsert: mocks.upsert },
  },
}));
import { addAttributeOption } from "@/modules/catalog/attribute-option.actions";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ id: "admin" });
  mocks.attribute.mockResolvedValue({ id: "color", type: "COLOR" });
  mocks.aggregate.mockResolvedValue({ _max: { position: 7 } });
  mocks.upsert.mockResolvedValue({
    id: "lilac",
    attributeId: "color",
    value: "Lilás",
    slug: "lilas",
    position: 8,
  });
});
describe("opções de característica no produto", () => {
  it("exige admin antes de acessar o catálogo", async () => {
    mocks.admin.mockRejectedValue(new Error("FORBIDDEN"));
    expect(
      await addAttributeOption({ attributeId: "color", value: "Lilás" }),
    ).toMatchObject({ ok: false });
    expect(mocks.attribute).not.toHaveBeenCalled();
  });
  it.each(["", "   ", "!@#", "A".repeat(121)])(
    "rejeita nome inválido %s",
    async (value) => {
      expect(await addAttributeOption({ attributeId: "color", value })).toMatchObject({
        ok: false,
      });
      expect(mocks.upsert).not.toHaveBeenCalled();
    },
  );
  it("acrescenta ou reutiliza a opção sem substituir a lista e seus vínculos", async () => {
    expect(
      await addAttributeOption({ attributeId: "color", value: "  Lilás  " }),
    ).toMatchObject({ ok: true, option: { id: "lilac" } });
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { attributeId_slug: { attributeId: "color", slug: "lilas" } },
        create: { attributeId: "color", value: "Lilás", slug: "lilas", position: 8 },
        update: {},
      }),
    );
  });
});
