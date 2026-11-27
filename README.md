# Prompt-AI.ART

AI 生图提示词的收录、管理、分享与应用平台。三端共用一套资产 API：

- **Web / API**：公开画廊、用户中心、轻量管理后台（`Prompt-AI.Art/`）
- **Chrome 扩展**：浏览器内一键收录（`Chrome-Extension/`，CRX 分发）
- **ComfyUI 节点**：选词 / 存词，本地 SQLite + 云端词库（`ComfyUI-CustomNode/`）

> 计划与决策记录在 [`Plan/`](Plan/README.md)。S0–S12 功能已完成，**S11 上线加固进行中**。
>
> 文档版本：**v0.8**（2026-11-26 验收基线）。全链路验收证据见 [`Plan/06-验收论证.md`](Plan/06-验收论证.md)，安全审查与残余风险见 [`Plan/07-安全审查.md`](Plan/07-安全审查.md)。

## 首次安装 / 初始化数据库

适用于新服务器或空数据库。安装器独立于 API/Web 服务运行，不会自动启动服务。

```bash
cd Prompt-AI.Art
pnpm install
pnpm run setup
```

安装器会：

1. 交互式询问站点地址、API 地址、数据库连接、后台路径和管理员账号；
2. 生成根目录 `.env`（权限 `0600`，已有文件会先备份）；
3. 生成 `apps/web/.env.production` 中的 `VITE_ADMIN_PATH`，确保前后台路径一致；
4. 测试 PostgreSQL；目标数据库不存在时尝试创建；
5. 执行数据库迁移，并写入 system 用户、管理员和站点基础数据。

`pnpm run setup` 的别名是 `pnpm run install:app`；`npm run setup` 也可用。管理员密码只用于本次 seed，不会写入 `.env`。

> 修改后台路径或重新安装后，需要重新执行 `pnpm build` 再部署 Web。生产环境仍需在反向代理层配置 HTTPS。

## 快速开始

前置：Node ≥ 22、pnpm 10+、PostgreSQL 15+（本地运行）。

```bash
cd Prompt-AI.Art
cp .env.example .env

createdb prompt_ai_art_dev   # 已存在可跳过
pnpm install
pnpm db:migrate
pnpm db:seed

pnpm dev                     # API :3000 + Web :5173
```

- API 健康检查：`http://localhost:3000/healthz`
- 前端：`http://localhost:5173`

> **生产域名**：网站/API 为 `https://prompt-ai.art`；Chrome 扩展与 ComfyUI 节点源码默认也指向该域名。本地联调时，扩展需临时改 `src/config.ts`，节点可用 `PROMPT_AI_ART_API_BASE` / `PROMPT_AI_ART_WEB_BASE` 指向本地服务（默认 API 3000 / Web 5173；验收环境曾用 3100 / 5174）。
- 上传目录：`Prompt-AI.Art/upload/`（gitignore，需备份）
- 邮件（开发）：`Prompt-AI.Art/var/mail/*.eml`

> 开发管理员账号由 `.env` 的 `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` 决定，部署前务必修改。
>
> 端口与地址在 `Prompt-AI.Art/.env`（`PORT` / `APP_URL`）与 `apps/web/vite.config.ts`（`VITE_API_TARGET`）中统一配置。**扩展与 ComfyUI 节点的部署常量分别在各自配置文件中**：扩展 `src/config.ts` 的 `APP_CONFIG`，节点 `config.py` 的 `DEFAULT_API_BASE` / `DEFAULT_WEB_BASE`；节点端点也可用 `PROMPT_AI_ART_API_BASE` / `PROMPT_AI_ART_WEB_BASE` 覆盖。发布前必须改成正式域名。

> 管理后台路径可配置：后端根目录 `.env` 设置 `ADMIN_PATH`，前端构建设置 `VITE_ADMIN_PATH`，两者必须完全一致，例如 `/ops-7f3c9a`。修改后需重启 API 并重新构建 Web；旧 `/admin` 路径将不再存在。该配置只是隐藏入口，不替代鉴权。

## 图片存储与 CDN

后台「设置 → 媒体存储」支持三种存储模式与两种请求方式：

- **仅本地**：图片只写入 `UPLOAD_DIR`，由站点 `/media/...` 提供。
- **本地 + 云端**：本地保留副本，同时异步上传 Cloudflare R2；适合作为迁移过渡。
- **云端**：新图仍先落本地以保证上传成功，再异步上传 R2；后续可依赖 R2。

请求方式：

- **站点地址**：使用 `/media/<key>`；本地不存在时由 API 从 R2 代理。
- **云端 CDN**：仅对已 `ready` 的图片返回 后台配置的 CDN 前缀 + `/<key>`，尚未上传完成的图片自动回退站点地址。

R2 配置在后台填写并加密保存，支持「测试 R2 连接」。本地路径由 `UPLOAD_DIR` 决定，不在后台修改。旧图通过「后台 → 资源迁移」建立可暂停/继续/取消的迁移任务，按数量和字节显示进度；失败后可重新发起迁移。所有图片共用公共 R2/CDN（包括未公开内容），未公开只表示不在站点列表展示；建议在 CDN/Cloudflare 层配置 `X-Robots-Tag: noindex` 和禁止目录列表。作者删除图片后会保留 24 小时再自动清理；「后台 → 资源迁移」页提供「清理已超时提示词图片」按钮，可手动清理软删除超过 24 小时的提示词关联图片（本地与 R2），清理后不可恢复。

## 常用命令（在 `Prompt-AI.Art/` 下执行）

| 命令 | 说明 |
|---|---|
| `pnpm dev` | 并行启动 API 与 Web |
| `pnpm dev:api` / `pnpm dev:web` | 单独启动 |
| `pnpm build` | 构建全部包 |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | 质量检查 |
| `pnpm db:generate` | 由 schema 生成迁移 |
| `pnpm run setup` | 交互式初始化 `.env`、数据库、迁移和管理员 |
| `pnpm db:migrate` / `db:seed` / `db:reset` | 迁移 / 种子 / 重建 |
| `pnpm db:perf` | 1 万条搜索性能抽样（用完自动清理） |
| `pnpm build:extension` | 构建 Chrome 扩展到 `Chrome-Extension/.../dist` |
| `pnpm package:extension` | 构建并打包扩展 zip |
| `pnpm import:prompts -- --dry-run` | 校验批量导入清单 |
| `pnpm import:prompts -- --execute --skip-invalid` | 执行批量导入 |
| `pnpm db:rebuild-search` | 重建全部提示词的 `search_text` |
| `pnpm db:permanent-api-keys` | 把带过期时间的 API Key 改为永久 |
| `pnpm openapi` | 生成 OpenAPI 与前端类型 |

## 目录

```
Prompt-AI.Art/                     # 仓库根
├── Plan/                          # 方案、任务拆解、决策记录
├── Prompt-AI.Art/                 # pnpm workspace
│   ├── apps/api/                  # Express 5 + Drizzle + PostgreSQL
│   ├── apps/web/                  # Vue 3 + Vite + Tailwind（含 /admin 懒加载）
│   ├── packages/contracts/        # openapi.json + 生成的 TS 类型
│   ├── packages/shared/           # 常量、错误码、分页
│   ├── scripts/                   # 开发/数据库脚本
│   ├── upload/                    # 媒体文件（gitignore）
│   └── var/                       # logs / mail / tmp（gitignore）
├── Chrome-Extension/              # MV3 扩展
├── ComfyUI-CustomNode/            # ComfyUI 自定义节点
└── Import/                        # 首批导入原始数据（体积大，gitignore）
```

> 公开站入口是 `/gallery`（画廊），`/` 为品牌 Landing 页；两者都有 `/en` 前缀。详见 `Plan/01-总体方案.md` §9。

## 阶段进度

| 阶段 | 内容 | 状态 |
|---|---|---|
| S0 | 工程地基 | ✅ 完成 |
| S1 | 账号与鉴权 | ✅ 完成 |
| S2 | 媒体管道 | ✅ 完成 |
| S3 | 提示词核心域 | ✅ 完成 |
| S4 | 标签与搜索 | ✅ 完成 |
| S5 | 公开站 | ✅ 完成 |
| S6 | 用户中心 | ✅ 完成 |
| S7 | 管理后台 | ✅ 完成 |
| S8 | 反推提示词 | ✅ 完成 |
| S9 | Chrome 扩展 | ✅ 完成（5 个真实站点成功率未做自动化统计） |
| S10 | ComfyUI 节点 | ✅ 完成（用户已手动确认运行） |
| S11 | 上线加固 | 🚧 进行中（CSP/安全头已完成，见 `Plan/07`；剩余 Web 完整交互 E2E、文档升版；部署/备份由用户手动处理） |
| S12 | 批量导入 | ✅ 完成（270/271，1 条空提示词跳过） |

## 代码规模（2026-11-26 验收复核）

| 项 | 数值 |
|---|---|
| 提交 / tag | 245 个提交；tag `s0`–`s10`、`s12` |
| 数据库迁移 | 13 个（`0000`–`0012`） |
| API 端点 | `packages/contracts/openapi.json` 65 个 path（尚未覆盖全部新增接口） |
| 测试 | API 62 个用例（12 个文件）+ 节点 10 个 unittest 用例 |
| 后台页面 | 11 个（待审核 / 内容 / 标签 / 用户 / 资源迁移 / 模型配置 / 设置 / 翻译配置 / 反推提示词 / 翻译提示词 / 分享链接） |

## 验收状态（2026-11-26）

- API：62/62；节点：10/10；Web：25/25 路由/渲染 smoke；Chrome 扩展：Chromium 实测绑定、标签、反推确认、提交成功。
- 已修复：SPA 公开路由白名单、sitemap NSFW 过滤、robots 后台路径、新公开页 Meta；验收测试已更新到多 LLM 配置接口。
- 生产发布仍受 S11 阻塞：Web 完整交互 E2E、文档升版及 `Plan/07` 中的上线前安全配置；部署/备份由用户手动处理。
- 详见 [`Plan/06-验收论证.md`](Plan/06-验收论证.md) 与 [`Plan/07-安全审查.md`](Plan/07-安全审查.md)。
