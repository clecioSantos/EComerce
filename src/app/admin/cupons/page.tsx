import { CouponForm } from "@/components/admin/coupon-form";
import { listCoupons } from "@/modules/promotions/promotion.service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cupons" };

export default async function AdminCouponsPage() {
  const records = await listCoupons();
  const coupons = records.map((item) => ({
    id: item.id, code: item.code, description: item.description, type: item.type,
    value: Number(item.value), minSubtotal: item.minSubtotal == null ? null : Number(item.minSubtotal),
    maxUses: item.maxUses, maxUsesPerUser: item.maxUsesPerUser, usedCount: item.usedCount,
    isActive: item.isActive, startsAt: item.startsAt, endsAt: item.endsAt,
  }));
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold tracking-tight">Cupons</h1><p className="text-muted-foreground text-sm">Gerencie códigos promocionais, limites de uso e validade.</p></div>
    <CouponForm coupons={coupons} />
  </div>;
}
