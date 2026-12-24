import type { Metadata } from "next";
import "./globals.css";
import { SiteHeader } from "./components/SiteHeader";
import { LocaleProvider, T } from "./i18n/LocaleProvider";

export const metadata: Metadata = {
  title: {
    default: "竞界网咖 · 门店管理",
    template: "%s · 竞界网咖",
  },
  description:
    "竞界网咖门店演示，顾客自助上机、网管服务及经营看板。仅使用模拟余额。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen flex flex-col">
        <LocaleProvider>
          <SiteHeader />
          <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:px-8 sm:py-12">
            {children}
          </main>
          <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
            <div className="mx-auto flex max-w-5xl flex-col gap-2 px-5 py-5 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <p className="m-0">
                <T k="footer.title" />
              </p>
              <p className="m-0 font-mono">
                <T k="footer.stack" />
              </p>
            </div>
          </footer>
        </LocaleProvider>
      </body>
    </html>
  );
}
