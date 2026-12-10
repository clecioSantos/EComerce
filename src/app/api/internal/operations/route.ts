import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { maintainOperations } from "@/modules/operations/maintenance";
export const dynamic = "force-dynamic";
async function handle(request: NextRequest) {
  if (!isAuthorizedCron(request))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await maintainOperations()) });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Não foi possível concluir a manutenção." },
      { status: 500 },
    );
  }
}
export const GET = handle;
export const POST = handle;
