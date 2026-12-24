# EFC 三产品联调

在现有 Next.js 项目中新增 `/efc` 和 `POST /api/efc`。从页面顶部选 EFC，默认只读，切换网络会清空上一次的结果。

## 本地运行

建议使用 Node.js 26.13.1。解压后在项目根目录执行以下命令。

```sh
npm ci
npm run build
npm run typecheck
npm run test:efc
npm run preview:efc
```

打开 [本地预览](http://127.0.0.1:4383/efc)，模拟口令为 `fixture-local-only-no-cloud`。预览启动器把三个服务都指向本机临时 HTTP 服务，使用真实 SDK 和合成凭证。切换私网或公网可验证地址选择逻辑，实际流量均在本机。结束预览可按 Ctrl+C。请勿在云端配置该口令或 `EFC_TEST_FIXTURE`。

## 在 ESA 项目中使用

1. 给专用测试 Bucket、普通 MNS Topic 和 Supabase 实例绑定前缀 `DEMO`。使用无业务订阅的测试主题。MNS 发布回执只说明服务接受了消息。
2. 在新测试库内执行 [建表脚本](tests/supabase-demo.sql)。脚本在遇到同名表时中止。匿名角色仅可读每张新表中 id 为 1 的行。在已有库中先检查表名、字段和权限。
3. 在函数变量中设置独立随机口令 `EFC_DEMO_TOKEN`，建议不少于 32 个随机字符。请勿把云平台凭证作为演示口令。只有将 `EFC_ALLOW_PUBLISH` 设置为 `yes`，并选择完整联调或 Storage 联调时，才允许写入、发布、删除本次对象。请在测试后关闭开关并重新发布。
4. 检查集成详情实际注入的环境变量，与下表和 [服务端代码](app/api/efc/probe.mjs) 对照。若命名有差异，在 config 中映射。集成与变量就绪后重新构建并发布项目。从 ESA 的“访问”按钮打开调试域名，点击顶部 EFC，依次运行只读检查、完整联调。不要分享带临时鉴权参数的调试地址。

| 产品 | 变量及前提 |
| --- | --- |
| OSS | `DEMO_OSS_ASSETS_BUCKET`、`DEMO_OSS_ASSETS_ENDPOINT_INTERNAL`、`DEMO_OSS_ASSETS_ENDPOINT_PUBLIC`。地域从 `DEMO_OSS_ASSETS_REGION` 或标准地域域名读取。也兼容省略 ASSETS 的名称 |
| MNS | `DEMO_MNS_TOPIC_NAME`，以及 `DEMO_MNS_ASSETS_ENDPOINT_INTERNAL` 和 `DEMO_MNS_ASSETS_ENDPOINT_PUBLIC`。支持不带 ASSETS 的同名端点 |
| Supabase | 私网 `DEMO_SUPABASE_URL_INTERNAL`、公网 `DEMO_SUPABASE_URL_PUBLIC`，以及 `DEMO_SUPABASE_ANON_KEY`。兼容私网变量 `DEMO_SUPABASE_URL`，只允许 anon 或 publishable key |
| 临时凭证 | 优先使用完整的 `ALIBABA_CLOUD_ACCESS_KEY_ID`、`ALIBABA_CLOUD_ACCESS_KEY_SECRET` 和 `ALIBABA_CLOUD_SECURITY_TOKEN`。仅提供 `ALIBABA_CLOUD_CREDENTIALS_URI` 时，按[阿里云官方用法](https://help.aliyun.com/zh/oss/node-js-configure-access-credentials)通过 `@alicloud/credentials` 获取一次短期凭证，供本次请求的 OSS 和 MNS 共用 |

## 结果判读

如运行时既无 STS 变量又无凭据 URI，页面显示 SDK 构造阶段错误和缺失项，不显示凭证内容。若 todos 返回 42P01 或 PGRST205，额外使用同一个 Supabase 项目的 Storage SDK 列举至多一个存储桶。补测成功仅说明该 API 可访问，读表示例仍计为失败，写入和发布仍被阻止。Fetch 会另外核对 HTTP 状态和数组结构，避免把错误 JSON 当成查询成功。

- 只读检查包括 OSS 列举最多一个对象、MNS 核对主题名、Supabase SDK 读取 todos、Fetch 读取 countries。结果仅返回行数或数量。空表或 RLS 过滤也可能显示 0 行，要验证数据可见性应检查预期的 1 行。
- 完整联调以三个 SDK 检查为前提，Fetch 独立记录。OSS 在 `efc-demo/<runId>.json` 下写入本次编号和读取行数，禁止覆盖。回读一致才向 MNS 发布一次校验结果。函数随后尝试删除临时对象。如清理失败，根据 put 行或 runId 核对残留对象。如发生超时，先查日志和回执，避免重复发送。
- Storage 联调显式使用 Supabase Storage 的 `listBuckets` 结果，后续 OSS 和 MNS 步骤与完整联调相同。它不查询示例表，七项全通过仅证明这条独立路径可用。
- 接口只接受同源页面以固定模式发起的 POST，完成全部检查返回 200，口令不匹配返回 401，某一步缺失或失败返回 424。查询参数只有 network 与 mode。网络分支不会互相兜底。
- 在页面下载脱敏 JSON，按 runId 与函数日志中的 EFC_DEMO 记录核对。结果中 `fixture: true` 代表本地模拟服务。
