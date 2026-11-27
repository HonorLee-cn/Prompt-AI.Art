# Prompt-AI.ART 生产部署指南

> 适用架构：Cloudflare → Nginx → PM2 Node API / Web  
> 域名：`prompt-ai.art`  
> 站点与 API 同域：`https://prompt-ai.art`  
> 媒体 CDN：`https://cdn.prompt-ai.art`（Cloudflare R2 自定义域名）

---

## 0. 当前目标架构

```text
用户浏览器
   │ HTTPS
   ▼
Cloudflare（DNS / WAF / 缓存 / TLS）
   │ HTTPS（Full strict）
   ▼
Nginx :443
   │ HTTP 127.0.0.1:3000
   ▼
PM2 → Node API
   ├─ /api/v1/*
   ├─ /media/*
   ├─ /healthz
   ├─ /robots.txt /sitemap.xml
   └─ apps/web/dist + SPA / SEO meta
```

ComfyUI 节点和 Chrome 扩展直接请求：

```text
https://prompt-ai.art/api/v1/*
```

R2 图片直接走：

```text
https://cdn.prompt-ai.art/<storage-key>
```

---

## 1. 部署前检查

在服务器网站仓库根目录执行：

```bash
cd /srv/prompt-ai-art/Prompt-AI.Art

# 检查 PM2
pm2 status
pm2 logs prompt-ai-api --lines 100

# 检查 API
curl -i http://127.0.0.1:3000/healthz

# 检查数据库
pnpm db:migrate
```

确认以下文件存在：

```text
.env
apps/web/dist/index.html
apps/api/dist/index.js
```

确认 `.env` 关键值：

```env
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
APP_URL=https://prompt-ai.art
API_URL=https://prompt-ai.art
CORS_ORIGINS=https://prompt-ai.art
ADMIN_PATH=/你的后台路径
DATABASE_URL=postgres://...
UPLOAD_DIR=upload
```

Web 构建时的后台路径必须与 API 一致：

```bash
# apps/web/.env.production
VITE_ADMIN_PATH=/你的后台路径
```

如果修改了 `ADMIN_PATH` 或 `VITE_ADMIN_PATH`，必须重新构建 Web：

```bash
pnpm build
pm2 restart prompt-ai-api
```

---

## 2. Cloudflare DNS 配置

### 2.1 确认 Zone 已生效

Cloudflare Dashboard → 选择 `prompt-ai.art` → Overview。

确认：

- Zone Status：`Active`
- Nameservers 已替换为 Cloudflare 分配的两个 NS
- 域名 NS 已全球生效（可用 `dig NS prompt-ai.art` 检查）

### 2.2 DNS 记录

在 DNS → Records 添加：

| Type | Name | Content | Proxy |
|---|---|---|---|
| A | `@` | 服务器公网 IPv4 | Proxied（橙色云） |
| AAAA | `@` | 服务器公网 IPv6（如有） | Proxied |
| CNAME | `www` | `prompt-ai.art` | Proxied |
| CNAME | `cdn` | R2 自定义域名目标 | Proxied |

说明：

- `@`、`www` 必须是橙色云，否则 WAF、缓存、TLS 都不生效。
- `www` 可以通过 Cloudflare Redirect Rule 301 到主域，也可以交给 Nginx 处理。
- `cdn.prompt-ai.art` 应在 R2 → Bucket → Settings → Custom Domains 中绑定，Cloudflare 会自动创建对应 DNS；不要把它指向源站服务器。
- 不要为 `api` 单独开子域，当前 API 与站点同域。

### 2.3 www 跳转主域（可选）

Cloudflare → Rules → Redirect Rules：

- If incoming requests match: `hostname eq "www.prompt-ai.art"`
- Then: Static redirect
- URL: `https://prompt-ai.art`
- Status: `301`
- Preserve query string: 开启

---

## 3. Cloudflare SSL/TLS

### 3.1 SSL 模式

SSL/TLS → Overview：

- 选择 **Full (strict)**
- 不要使用 Flexible
- 不要使用 Full（非 strict），除非临时排障

Full (strict) 要求 Nginx 使用 Cloudflare 信任的证书。

### 3.2 源站证书（推荐 Cloudflare Origin CA）

Cloudflare → SSL/TLS → Origin Server → Create Certificate：

- Private key type：RSA 2048 或 ECDSA
- Hostnames：
  - `prompt-ai.art`
  - `*.prompt-ai.art`
- Validity：15 years

下载并安装到服务器：

```text
/etc/ssl/cloudflare/prompt-ai.art.pem
/etc/ssl/cloudflare/prompt-ai.art.key
```

权限：

```bash
sudo chmod 600 /etc/ssl/cloudflare/prompt-ai.art.key
sudo chmod 644 /etc/ssl/cloudflare/prompt-ai.art.pem
```

如果使用 Let's Encrypt 证书也可以，只要 Nginx 提供的是有效公网证书。

### 3.3 Edge Certificates

SSL/TLS → Edge Certificates：

- Always Use HTTPS：开
- Automatic HTTPS Rewrites：开
- Minimum TLS Version：TLS 1.2
- TLS 1.3：开
- Opportunistic Encryption：开
- HSTS：**确认 HTTPS 稳定后再开**
  - Max Age：先 `6 months`
  - Include subdomains：确认 `cdn` 也正常后再开
  - Preload：不要急着开
- TLS 1.3 0-RTT：可先关闭

---

## 4. Nginx 配置

以下示例假设：

- Nginx 监听 80/443
- API 监听 `127.0.0.1:3000`
- 全部请求反向代理给 API
- API 自己提供 `apps/web/dist` 和 SEO meta

### 4.0 自定义编译安装路径（prefix=/usr/nginx）

如果 Nginx 是自行编译安装的，且：

```text
prefix = /usr/nginx
conf   = /usr/nginx/conf
```

则本文所有 `/etc/nginx/...` 路径都要替换：

| 文档中的路径 | 你的路径 |
|---|---|
| `/etc/nginx/nginx.conf` | `/usr/nginx/conf/nginx.conf` |
| `/etc/nginx/snippets/cloudflare-realip.conf` | `/usr/nginx/conf/snippets/cloudflare-realip.conf` |
| `/etc/nginx/sites-available/prompt-ai.art` | `/usr/nginx/conf/sites-available/prompt-ai.art` |
| `/etc/nginx/sites-enabled/prompt-ai.art` | `/usr/nginx/conf/sites-enabled/prompt-ai.art` |
| `nginx -t` | `/usr/nginx/sbin/nginx -t -c /usr/nginx/conf/nginx.conf` |
| `systemctl reload nginx` | `/usr/nginx/sbin/nginx -s reload` |

先确认实际编译参数：

```bash
/usr/nginx/sbin/nginx -V
```

重点看输出里的：

```text
--prefix=/usr/nginx
--conf-path=/usr/nginx/conf/nginx.conf
--pid-path=/usr/nginx/logs/nginx.pid
--error-log-path=/usr/nginx/logs/error.log
```

如果没有 `sites-enabled` 目录，可以自己创建：

```bash
sudo mkdir -p /usr/nginx/conf/sites-available
sudo mkdir -p /usr/nginx/conf/sites-enabled
sudo mkdir -p /usr/nginx/conf/snippets
```

并在 `/usr/nginx/conf/nginx.conf` 的 `http { ... }` 内加入：

```nginx
include /usr/nginx/conf/sites-enabled/*.conf;
```

Cloudflare realip 文件则生成到：

```bash
sudo mkdir -p /usr/nginx/conf/snippets

{
  echo "# Generated from Cloudflare IP ranges"
  for ip in $(curl -fsS https://www.cloudflare.com/ips-v4) \
            $(curl -fsS https://www.cloudflare.com/ips-v6); do
    echo "set_real_ip_from $ip;"
  done
  echo "real_ip_header CF-Connecting-IP;"
  echo "real_ip_recursive on;"
} | sudo tee /usr/nginx/conf/snippets/cloudflare-realip.conf >/dev/null
```

站点配置中的 include 改为：

```nginx
include /usr/nginx/conf/snippets/cloudflare-realip.conf;
```

证书可以继续放在 `/etc/ssl/cloudflare/`，也可以放到：

```text
/usr/nginx/conf/ssl/prompt-ai.art.pem
/usr/nginx/conf/ssl/prompt-ai.art.key
```

只要配置里的 `ssl_certificate` / `ssl_certificate_key` 指向真实路径即可。  
Nginx master 进程通常以 root 启动，可以读取 `/etc/ssl` 下的私钥；worker 进程降权后不需要再次读取。

如果 Nginx 版本低于 1.25.1，`http2 on;` 不兼容，请改用：

```nginx
listen 443 ssl http2;
```

检查配置并重载：

```bash
sudo /usr/nginx/sbin/nginx -t -c /usr/nginx/conf/nginx.conf
sudo /usr/nginx/sbin/nginx -s reload
```

如果使用 systemd 管理这套自定义 Nginx，确认 unit 中的：

```ini
ExecStart=/usr/nginx/sbin/nginx -c /usr/nginx/conf/nginx.conf
PIDFile=/usr/nginx/logs/nginx.pid
```

### 4.1 生成 Cloudflare 真实 IP 配置

Cloudflare 会通过 `CF-Connecting-IP` 传递客户端 IP。  
先生成 real_ip 配置：

```bash
sudo mkdir -p /etc/nginx/snippets

{
  echo "# Generated from Cloudflare IP ranges"
  for ip in $(curl -fsS https://www.cloudflare.com/ips-v4) \
            $(curl -fsS https://www.cloudflare.com/ips-v6); do
    echo "set_real_ip_from $ip;"
  done
  echo "real_ip_header CF-Connecting-IP;"
  echo "real_ip_recursive on;"
} | sudo tee /etc/nginx/snippets/cloudflare-realip.conf >/dev/null
```

> Cloudflare IP 段会变化，建议每周或每月重新生成一次。  
> 也可以写一个 cron 脚本自动更新。

### 4.2 Nginx 站点配置

创建 `/etc/nginx/sites-available/prompt-ai.art`：

```nginx
# 客户端真实 IP（CF-Connecting-IP）
# 如果没有走 Cloudflare，回退到 $remote_addr
map $http_cf_connecting_ip $client_ip {
    default $http_cf_connecting_ip;
    ""      $remote_addr;
}

server {
    listen 80;
    listen [::]:80;
    server_name prompt-ai.art www.prompt-ai.art;

    return 301 https://prompt-ai.art$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;

    server_name prompt-ai.art;

    ssl_certificate     /etc/ssl/cloudflare/prompt-ai.art.pem;
    ssl_certificate_key /etc/ssl/cloudflare/prompt-ai.art.key;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    server_tokens off;

    # 上传限制：应用限制 20MB，这里留余量
    client_max_body_size 25m;

    # 可选：Cloudflare 真实 IP（用于日志和 Nginx 限流）
    include /etc/nginx/snippets/cloudflare-realip.conf;

    # API + Web 全部反向代理给 Node
    location / {
        proxy_pass http://127.0.0.1:3000;

        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $client_ip;
        proxy_set_header X-Forwarded-For $client_ip;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header Connection "";

        # AI 反推 / 翻译可能较慢
        proxy_connect_timeout 10s;
        proxy_send_timeout 600s;
        proxy_read_timeout 600s;

        # SSE 流式翻译需要关闭缓冲
        proxy_buffering off;
        proxy_cache off;
    }

    # 禁止访问隐藏文件
    location ~ /\.(?!well-known) {
        deny all;
    }
}
```

启用站点：

```bash
sudo ln -s /etc/nginx/sites-available/prompt-ai.art /etc/nginx/sites-enabled/prompt-ai.art
sudo nginx -t
sudo systemctl reload nginx
```

### 4.3 关于静态文件

当前 API 已经负责：

- `apps/web/dist` 静态文件
- SPA fallback
- `/p/`、`/tags/`、`/u/` 等页面 meta 注入
- `/media` 本地文件和 R2 回退
- `/robots.txt`、`/sitemap.xml`

因此**不推荐**让 Nginx 直接把所有 HTML 都 `try_files ... /index.html`，否则会丢失 API 注入的动态 meta。

如果以后要让 Nginx 直接托管静态文件，至少要把以下路径继续代理给 API：

```nginx
location /api/   { proxy_pass http://127.0.0.1:3000; }
location /media/ { proxy_pass http://127.0.0.1:3000; }
location /healthz { proxy_pass http://127.0.0.1:3000; }
location = /robots.txt { proxy_pass http://127.0.0.1:3000; }
location = /sitemap.xml { proxy_pass http://127.0.0.1:3000; }

# 需要动态 meta 的 HTML 路由
location ~ ^/(p|i|tags|u)/ { proxy_pass http://127.0.0.1:3000; }
```

---

## 5. 防火墙

### 5.1 必须遵守

- 只开放：SSH、80、443
- **不要**开放：3000、3100、5174、5432、6379
- API 必须 `HOST=127.0.0.1`
- PostgreSQL 只允许本机或内网

### 5.2 UFW 基础配置

先确认 SSH 端口，避免把自己关在门外：

```bash
sudo ufw allow from <你的管理IP> to any port 22 proto tcp
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

这样 80/443 对全世界开放，Cloudflare 只是隐藏源站，不能阻止有人直接访问源 IP。

### 5.3 更严格：只允许 Cloudflare IP 访问 80/443

如果服务器防火墙支持 `ipset` / `nftables`，把 80/443 限制为 Cloudflare 官方 IP 段：

```bash
curl -fsS https://www.cloudflare.com/ips-v4
curl -fsS https://www.cloudflare.com/ips-v6
```

将这些网段加入防火墙白名单，然后：

```text
允许：Cloudflare IPv4/IPv6 → TCP 80,443
拒绝：其他来源 → TCP 80,443
```

UFW 对动态 IP 列表不友好，建议使用 `nftables` / `ipset`，或者更彻底地使用 **Cloudflare Tunnel**。

### 5.4 最安全：Cloudflare Tunnel（可选）

如果不想开放任何入站 80/443：

1. 安装 `cloudflared`
2. 创建 Tunnel
3. 让 Tunnel 指向 `http://127.0.0.1:80`（Nginx）
4. DNS 使用 Tunnel 的 CNAME
5. 防火墙只保留 SSH

这样源站没有公网 80/443，Cloudflare 通过出站连接回源。  
代价是多一层 `cloudflared` 维护。

---

## 6. Cloudflare 缓存策略

### 6.1 推荐 Cache Rules

Cloudflare → Caching → Cache Rules：

#### 规则 1：静态资源

- Name：`static-assets`
- If：`starts_with(http.request.uri.path, "/assets/")`
- Then：
  - Cache eligibility：Eligible
  - Edge TTL：1 year
  - Browser TTL：1 year

#### 规则 2：媒体文件

- Name：`media-files`
- If：`starts_with(http.request.uri.path, "/media/")`
- Then：
  - Cache eligibility：Eligible
  - Edge TTL：1 month（或 1 day，按删除频率）
  - Browser TTL：1 month

#### 规则 3：API 不缓存

- Name：`bypass-api`
- If：
  - `starts_with(http.request.uri.path, "/api/")`
  - or `starts_with(http.request.uri.path, "/你的后台路径")`
- Then：Bypass cache

#### 规则 4：HTML 不缓存

不要给 `/`、`/gallery`、`/share`、`/p/*` 等 HTML 路由设置 Cache Everything。  
这些页面由 API 注入动态 meta，缓存后可能显示旧标题/旧图片。

### 6.2 R2 CDN 缓存

`cdn.prompt-ai.art` 是 R2 自定义域名：

- R2 对象是 UUID 命名，内容基本不变
- 可以设置：
  - Cache Everything
  - Edge TTL：1 year
  - Browser TTL：1 year
- 对象删除后，Cloudflare 边缘缓存不会自动清除
- 如果删除图片，需要：
  - 等待 TTL 过期，或
  - 调用 Cloudflare Cache Purge，或
  - 使用较短 TTL

### 6.3 其它缓存设置

- Brotli：开
- Early Hints：可开
- Tiered Cache：可选
- Rocket Loader：**关闭**（可能破坏 SPA）
- Auto Minify：不需要（Vite 已处理）
- Development Mode：仅临时排障使用

---

## 7. Cloudflare WAF / 安全策略

### 7.1 基础

Security → Settings：

- Security Level：Medium
- Browser Integrity Check：开
- Challenge Passage：30 minutes
- Bot Fight Mode：**先不要开**
  - Chrome 扩展、ComfyUI 节点、API 客户端可能被误判
  - 如必须开启，给 `/api/*` 建例外

### 7.2 托管规则

Security → WAF → Managed Rules：

- 开启 Cloudflare Managed Ruleset
- 开启 OWASP Core Ruleset（如果套餐支持）
- 动作先用 `Managed Challenge` 或 `Block`，观察日志
- 不要一上来就最高敏感度，避免误伤 API

### 7.3 限流

Security → WAF → Rate limiting rules：

优先保护：

```text
/api/v1/auth/login
/api/v1/auth/register
```

建议：

- login：10 次/分钟/IP
- register：5 次/分钟/IP
- 动作：Managed Challenge 或 Block

应用自身已有：

- 翻译：30 次/小时/用户
- 反推：10 次/小时/用户 + 20 次/天/用户
- 匿名上传：60 次/小时/IP
- 匿名投稿：30 次/小时/IP

Cloudflare 限流是额外一层，不要和应用限流冲突。

### 7.4 保护后台：Cloudflare Access

强烈建议给后台路径加 Cloudflare Access：

假设：

```env
ADMIN_PATH=/ops-xxxx
```

在 Zero Trust → Access → Applications 创建 Self-hosted：

- Application 1：
  - `prompt-ai.art/ops-xxxx*`
- Application 2：
  - `prompt-ai.art/api/v1/ops-xxxx/*`

Policy：

- Allow
- Emails：你的管理员邮箱
- 或 Google/GitHub 登录
- Session duration：8h

这样即使别人知道后台路径，也必须先通过 Cloudflare 身份验证。

注意：

- 不要保护 `/assets/*`，否则后台页面资源加载失败
- 不要保护普通 `/api/v1/*`，否则 Chrome 扩展和 ComfyUI 节点会失败
- 只保护后台页面和后台 API 路径

---

## 8. R2 / CDN 配置

R2 → Bucket → Settings → Custom Domains：

- 绑定 `cdn.prompt-ai.art`
- 等待 SSL 生效
- 确认对象可公开读取
- 不要开启目录列表
- 建议给对象设置：

```text
Cache-Control: public, max-age=31536000, immutable
X-Robots-Tag: noindex
```

后台配置：

```text
媒体存储 → 存储模式：local + cloud（hybrid）
请求模式：CDN
CDN 前缀：https://cdn.prompt-ai.art
R2 Endpoint / Bucket / Access Key / Secret Key
```

首次迁移：

```text
后台 → 资源迁移 → 开始迁移
```

迁移是异步的；未完成的对象仍会回退到站点 `/media`。

---

## 9. PM2

如果还没设置开机自启：

```bash
pm2 startup
# 执行它输出的 sudo 命令
pm2 save
```

查看：

```bash
pm2 status
pm2 logs prompt-ai-api
pm2 describe prompt-ai-api
```

PM2 只启动 Node API，不负责：

- `pnpm build`
- 数据库迁移
- Nginx reload
- Cloudflare 配置

更新流程：

```bash
cd /srv/prompt-ai-art/Prompt-AI.Art

git pull
pnpm install
pnpm build
pnpm db:migrate        # 只有结构变更时
pm2 restart prompt-ai-api
```

---

## 10. 上线验证清单

### DNS / Cloudflare

```bash
dig +short prompt-ai.art
dig +short www.prompt-ai.art
dig +short cdn.prompt-ai.art

curl -I https://prompt-ai.art
# 期望：HTTP/2 200，server: cloudflare，cf-ray
```

### Nginx / API

```bash
curl -i https://prompt-ai.art/healthz
curl -i https://prompt-ai.art/api/v1/site/module-pages/chrome
curl -I https://prompt-ai.art/assets/<任意构建资源>
```

检查：

- `cf-cache-status: HIT`（静态资源）
- 无 `521/522/524`
- `X-Forwarded-Proto: https`
- 源站 Nginx 日志里看到真实客户端 IP，而不是 Cloudflare IP

### 功能

- 打开首页、画廊、分享页、Chrome/ComfyUI 页
- 登录后台
- 上传一张图片
- 发布/编辑提示词
- 测试翻译
- 测试 AI 反推
- 测试本地图片和 CDN 图片
- Chrome 扩展绑定 API Key、收录、反推
- ComfyUI 节点绑定、词库、保存

### 安全检查

```bash
curl -I https://prompt-ai.art/.env
curl -I https://prompt-ai.art/.git/config
curl -I https://prompt-ai.art/api/v1/admin/stats
```

期望全部 404/401，不泄露文件或后台。

---

## 11. 常见问题

### 521 / 522

Cloudflare 连不上源站：

- Nginx 是否启动
- 443 是否监听
- 防火墙是否允许 Cloudflare IP
- 证书是否有效
- `curl -k https://127.0.0.1` 是否正常

### 524

Cloudflare 等待源站超时（约 100 秒）：

- AI 反推已改为异步任务，通常不会触发
- 流式翻译如果特别长，可能触发
- Nginx `proxy_read_timeout` 已调大，但 Cloudflare 层仍可能 100 秒超时
- 如持续出现，需要缩短任务或拆分接口

### 上传 413

- Cloudflare 套餐上传上限
- Nginx `client_max_body_size`
- API 应用上传限制（20MB）

### 所有用户 IP 都是 Cloudflare IP

- 没有配置 `CF-Connecting-IP` / real_ip
- 检查 `cloudflare-realip.conf`
- 检查 Nginx 是否 include

### 后台 404

- `ADMIN_PATH` 与 `VITE_ADMIN_PATH` 不一致
- 修改后没有重新 `pnpm build`
- Cloudflare Access 路径写错

### 图片 CDN 不更新/删除后仍可访问

- R2 对象删除不会自动清 Cloudflare 边缘缓存
- 设置较短 TTL，或调用 Cache Purge
- 不要给可删除图片设置永不过期的边缘缓存

---

## 12. 推荐执行顺序

1. 确认 Cloudflare Zone Active、NS 生效
2. 配置 DNS：`@`、`www` 橙色云；`cdn` 绑定 R2
3. 创建 Cloudflare Origin CA 证书并安装到 Nginx
4. Cloudflare SSL 改为 Full (strict)，开启 Always HTTPS
5. 配置 Nginx 反代 + real_ip
6. 配置防火墙，只开放 SSH/80/443
7. 确认 PM2 API 正常、`/healthz` 200
8. 配置 Cache Rules
9. 配置 WAF / Rate Limiting
10. 配置 Cloudflare Access 保护后台
11. 验证静态缓存、上传、翻译、反推、扩展、ComfyUI
12. 稳定后开启 HSTS，再考虑 preload

---

## 附：环境变量示例

```env
NODE_ENV=production
HOST=127.0.0.1
PORT=3000

APP_URL=https://prompt-ai.art
API_URL=https://prompt-ai.art
CORS_ORIGINS=https://prompt-ai.art

DATABASE_URL=postgres://user:pass@127.0.0.1:5432/prompt_ai_art
UPLOAD_DIR=/srv/prompt-ai-art/Prompt-AI.Art/upload

ADMIN_PATH=/ops-xxxx
SESSION_SECRET=...
MEDIA_SECRET=...
```

Web：

```env
VITE_ADMIN_PATH=/ops-xxxx
```

修改后：

```bash
pnpm build
pm2 restart prompt-ai-api
sudo nginx -t && sudo systemctl reload nginx
```
