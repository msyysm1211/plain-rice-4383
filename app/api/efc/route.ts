import { authorized, runProbe } from "./probe.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const reply = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
  if (request.headers.get("sec-fetch-site") === "cross-site") return reply({ error: "仅允许同源调用" }, 403);
  if (!(await authorized(request))) return reply({ error: "请检查演示口令与函数变量 EFC_DEMO_TOKEN" }, 401);
  const { searchParams } = new URL(request.url);
  const network = searchParams.get("network");
  const mode = searchParams.get("mode");
  if ((network !== "private" && network !== "public") || (mode !== "read" && mode !== "flow" && mode !== "storage")) {
    return reply({ error: "请选择网络和操作" }, 400);
  }
  const report = await runProbe({ network, mode });
  console.info("EFC_DEMO", report.runId, network, mode, report.steps.map((s) => s.action + "=" + s.status).join(" "));
  return reply(report, report.ok ? 200 : 424);
}
