import { ConsolePanel } from "./ConsolePanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "EFC 集成测试" };

export default function Page() {
  return <ConsolePanel fixture={process.env.EFC_TEST_FIXTURE === "loopback"} />;
}
