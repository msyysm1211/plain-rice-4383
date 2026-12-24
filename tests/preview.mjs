import { spawn } from "node:child_process";
import { fixture } from "./fixture.mjs";

const app = await fixture();
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "4383"], {
  env: { ...process.env, ...app.env, NEXT_TELEMETRY_DISABLED: "1" }, stdio: "inherit",
});
console.log("本地模拟服务 · http://127.0.0.1:4383/efc · 仅供本地演示的口令 fixture-local-only-no-cloud");
child.on("exit", (code) => { app.close(); process.exitCode = code || 0; });
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => child.kill(signal));
