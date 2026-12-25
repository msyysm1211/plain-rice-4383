# 竞界网咖 · 三端运营演示

首页直接进入三端同屏，无需演示码。原店铺保留在 `/qiwu`，商品图后台在 `/studio`，原有联调工具在 `/efc`。网咖不依赖队列。

- 从 ESA 控制台点「访问」→「继续访问」，通过平台鉴权后进入「云端同步」。主持人可在「三端入口」打开角色窗口。不要分享控制台生成的调试地址。
- 直接打开自定义域名进入「独立演示」，业务数据和图片留在当前浏览器，不调用云端网咖接口。同一浏览器的窗口通过 IndexedDB 共享进度。禁用存储时只能在当前窗口体验。点击「重开演示」可清空本轮数据。云端主持人也可点页脚「独立演示」单独体验。
- 收到主持人签发的角色链接后，按该角色进入云端。退出角色后可回到独立演示。仅分享给参与者，网管能改动云端数据、上架商品。

## 本机彩排

使用 Node.js 22 和 npm。彩排模式将演示状态和上传文件保存在单进程内存中，停止进程会清空。仅绑定本机地址，不要在云端配置彩排开关。

```sh
npm ci
npm run build
npm run typecheck
npm run test:arena
npm run test:efc
ARENA_LOCAL=rehearsal npm run start -- -H 127.0.0.1 -p 4390
```

访问 [本机网咖](http://127.0.0.1:4390/)，点「三端入口」可进入独立身份。顾客一是林小满，顾客二是陈默。扫码需要手机可访问的域名。

## 云端准备

1. 使用 ESA 既有的 DEMO 前缀 Supabase 私网绑定、OSS 私网绑定及 ESA 运行时临时凭证。变量命名见 [EFC 配置](EFC-DEMO.md)。仅上传演示素材。
2. 仅在首次搭建新环境时生成独立的 32 字节随机密钥，以十六进制字符串存入服务端秘密变量 `ARENA_SECRET_V1`。已有部署不要重新生成。在可信环境用该字符串作为 HMAC-SHA256 的 UTF-8 密钥，结果以小写十六进制表示。消息 `arena-db-v1` 对应结果再次按 UTF-8 做 SHA-256，得到建表脚本所需的十六进制指纹。
3. 在对应 Supabase 数据库中使用 [独立表脚本](tests/arena.sql)，先将双下划线占位符替换为指纹，再执行一次。对外仅开放带服务端工作区验证的读、插入和更新。不要将密钥、临时访问链接写入仓库。
4. 仅允许经过 ESA 鉴权的本项目调试域名签发和使用主持人票据。部署必须由 ESA 网关直接路由，禁止开放可自选 Host 的源站。正式域名不接受主持人身份。调试授权过期时，从控制台重新进入。
5. 手机扫码时，将 `ARENA_ROLE_ORIGIN` 配为同一个项目已绑定、可信的 HTTPS 公网源地址，末尾不加斜线。二维码及复制链接只带有效期最长 8 小时的角色票据，不携带 ESA 临时凭证。未配置时只在当前浏览器打开角色窗口。

## 云端门店存储

默认使用 Supabase。演示表尚未准备好时，可在 ESA 生产环境设置 `ARENA_ROOM_STORAGE=oss` 并重新部署，使用项目已有的私有 OSS。此模式跳过上面的建表步骤，仍保留原密钥。页面底部显示当前存储方式和版本号。两种存储各自保存进度，切换不会迁移数据，访问失败时也不会自动换库。

OSS 模式按 [AppendObject](https://help.aliyun.com/zh/oss/developer-reference/appendobject) 的位置条件追加压缩快照，并发冲突后重读重试。对象位于 `arena-v1/rooms/`，仅用于小规模演示。重开演示会追加一版初始状态，历史快照不会删除。单个对象上限设为 128 MiB。使用期间按实际请求和存储计量。仅使用模拟数据。

## 业务路径

1. 在 08 号机点「立即上机」。两位顾客同时请求同一空闲机位，只有一位可以成功。
2. 在网管端选择「商品管理」「上架新品」「使用示例图」「上传并上架」。EFC 校验图片，将它写到 OSS 的 `arena-v1/products/` 目录，并核对读回内容，最后将商品写入数据库。
3. 顾客在菜单点加号，库存随订单扣减。网管可以换机、送达或退单。待送订单会随换机转移，退单恢复库存。
4. 确认送达后结账，检查小票、模拟余额、机位、老板的收入与餐饮排行。机费按分钟计算，换机前按实际使用时间累计，当前区按开始的分钟数计费，机费受可用余额限制。演示不连接真实收款、实名核验及实体开关机设备。

云端业务写入经 `POST /api/arena` 在服务端校验角色、会话和金额。Supabase 模式的单店状态存在 `public.arena_rooms_v1` 的 JSONB 文档中，版本条件更新失败时重新读取并校验。保留最近 120 个操作编号用于去重。前台窗口约每 2.4 秒刷新，切回标签页会主动同步。经营看板统计北京时间当日已结账单，样例与本轮操作有区分。适合小规模演示，正式营运需另做身份体系、硬件对接、账务、审计、归档和容量规划。

主持人可「重开演示」，只重置本轮网咖状态。OSS 文件不会随之删除。尤其在多次演示后，按需对网咖前缀单独管理留存周期。回滚应用可以恢复发版前的 Git 提交，保留新表和 OSS 文件。

## 原模板说明

A hybrid rendering reference template built with Next.js 16 (App Router) and React 19 for Alibaba Cloud ESA Pages.

## Routes Included

| Route | Strategy | Mechanism |
| --- | --- | --- |
| `/` | SSG + API | Internet café front desk, guest and owner views |
| `/qiwu` | SSG + API | Previous store |
| `/ssg` | SSG | `export const dynamic = "force-static"` |
| `/isr` | ISR | `export const revalidate = 10` (time-based revalidation) |
| `/ssr` | SSR | `export const dynamic = "force-dynamic"`, async `headers()` and `searchParams` |
| `/streaming` | Streaming | Staggered async Server Components wrapped in React `<Suspense>` |
| `/api-demo` | API Routes | Interactive client workbench for `GET /api/time` and `POST /api/echo` |
| `/actions` | Server Actions | `"use server"` form mutations with React 19 `useActionState` and `cookies()` |

## Development

Use Node.js 22 or newer.

```bash
npm ci
npm run dev
```

## Production Build & Local Preview

To observe full SSG and time-based ISR caching locally, run a production build:

```bash
npm run build
npm run start
```
