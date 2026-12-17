# 部署手顺书：内网 HTTP + 自己注册账号

一台 VM 上用 Docker Compose 起 Kaneo，用 `http://机器名:端口` 直接访问，不用 nginx、HTTPS 和公司的身份提供方。账号用邮箱和密码自己注册。按顺序照做即可。

做完以后：

- 地址是 `http://kaneo-vm.example.local:5173`，内网里直接打开。
- 第一个注册的人是实例管理员。之后只有拿到邀请链接的人能注册，注册后直接进入邀请他的工作区。
- 工作区里打开 Sprint Gantt，项目有「種別」和「作業」字段，法定假日从 Google 日历更新到最新。

下面的例子用版本 `0.3.2`、机器名 `kaneo-vm.example.local`、端口 `5173`，换成实际的值。

## 0. 先确认这种方式适合你

- **只放在内网或 VPN 里，不要开到公网上。** HTTP 不加密，密码、登录 Cookie 和任务内容在网络上都是明文，同一网络里的人能截获。
- 没有 SSO：账号和密码只在 Kaneo 里，人员离职要在 Kaneo 里停用账号（第 8 节）。
- 不配邮件服务器（SMTP）时，**忘记密码无法自己重置**，邀请也不会发邮件，要把链接手动发给对方。能配 SMTP 的话建议配上（第 3.2 节）。
- 浏览器只在 HTTPS 下提供剪贴板接口，个别「复制链接」按钮可能没反应。邀请链接的复制按钮做了兼容，不受影响。

以后要换成 HTTPS 或公司 SSO，数据都可以保留（第 10 节）。

## 1. 准备 VM

- [ ] Linux，x86_64（image 只有 amd64），Docker Engine 和 Docker Compose v2（`docker compose version` 能显示版本）
- [ ] 一个内网能解析的机器名，例如 `kaneo-vm.example.local`（没有 DNS 的话，用固定 IP 也行）
- [ ] 入站：内网能访问这台 VM 的 `5173` 端口。Docker 映射的端口会绕过 ufw/firewalld 的规则，要限制来源的话，在云平台的安全组或上一层防火墙里设置
- [ ] 出站 HTTPS：`ghcr.io`（拉 image，用文件导入时不需要）、`calendar.google.com`（更新假日）
- [ ] 不要和正在使用的 Kaneo 共用数据库：image 里是还没正式发布的 Kaneo（`README.md` 第 1 节）

## 2. 取得部署文件

从 [Release](https://github.com/elvinyao/kaneo/releases/tag/sprint-gantt-v0.3.2) 下载部署包并解开：

```bash
curl -fLO https://github.com/elvinyao/kaneo/releases/download/sprint-gantt-v0.3.2/kaneo-sprint-gantt-deploy-0.3.2.tar.gz
```

```bash
tar xzf kaneo-sprint-gantt-deploy-0.3.2.tar.gz && cd kaneo-sprint-gantt-deploy
```

里面有 `compose.yml`、`.env.example`、`README.md` 和 `RUNBOOK.md`，以下命令都在这个文件夹里执行。本文引用的 `README.md`、`RUNBOOK.md` 章节就是这两个文件。

VM 访问不了 GitHub 的话，在别的电脑下载后拷过去；或者新建一个文件夹，把附录里的内容存成 `compose.yml`，和部署包里的完全一样。

## 3. 写 `.env`

先生成两个密钥，分别用于 `POSTGRES_PASSWORD` 和 `AUTH_SECRET`（运行两次）：

```bash
openssl rand -hex 32
```

### 3.1 基本设置

新建 `.env`，内容如下（`...` 换成上面生成的值）：

```bash
# 用哪个 image
KANEO_IMAGE=ghcr.io/elvinyao/kaneo-sprint-gantt:0.3.2
# 对内网开放的端口
KANEO_PORT=5173
# 浏览器地址栏里的地址，必须完全一致（http、机器名、端口）
KANEO_CLIENT_URL=http://kaneo-vm.example.local:5173

POSTGRES_DB=kaneo
POSTGRES_USER=kaneo
POSTGRES_PASSWORD=...
AUTH_SECRET=...

# 登录页不显示访客入口
DISABLE_GUEST_ACCESS=true
# 只有拿到邀请链接的人能注册（第一个账号除外）
DISABLE_REGISTRATION=true
# 只有管理员能新建工作区
DISABLE_WORKSPACE_CREATION=true
```

```bash
chmod 600 .env
```

- 想要地址里不带端口：`KANEO_PORT=80`，`KANEO_CLIENT_URL` 去掉 `:5173`。
- 想让任何能打开网址的人都能注册：删掉 `DISABLE_REGISTRATION=true`。不建议这样做：注册的人看不到工作区，还是要管理员发邀请链接才能加入（第 7 节）。
- `AUTH_SECRET` 以后不要改，改了所有人都要重新登录。
- `.env` 里有密钥，不要提交到 git，也不要发给别人。

### 3.2 邮件（可选，建议配）

有公司的 SMTP 服务器的话，在 `.env` 里加上：

```bash
SMTP_HOST=smtp.example.local
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASSWORD=...
SMTP_FROM=Kaneo <kaneo@example.local>
# 配了 SMTP 后 Kaneo 默认改成「邮件验证码登录」；这一行保持用密码登录
DISABLE_EMAIL_OTP_SIGN_IN=true
```

配了以后：

- 登录页有「忘记密码」，重置链接发到邮箱。
- 邀请会同时发邮件，链接仍然可以手动复制。
- 管理员可以在 Admin → Settings 打开「Require email verification」，要求注册后先确认邮箱。

## 4. 启动

```bash
docker compose pull && docker compose up -d --wait
```

VM 访问不了 `ghcr.io` 时，从 Release 下载 image 文件 `kaneo-sprint-gantt-0.3.2-linux-amd64.tar.gz`，拷到 VM 上，导入并改成 `.env` 里的名字，再启动：

```bash
docker load -i kaneo-sprint-gantt-0.3.2-linux-amd64.tar.gz
```

```bash
docker tag kaneo-sprint-gantt:ci ghcr.io/elvinyao/kaneo-sprint-gantt:0.3.2
```

```bash
docker compose up -d --wait --pull never
```

确认插件已加载：

```bash
docker compose logs kaneo | grep "Loaded plugin kaneo-plugin-sprint-gantt"
```

从另一台电脑确认能访问：

```bash
curl -fsS http://kaneo-vm.example.local:5173/api/health
```

## 5. 注册第一个账号（管理员）

**第一个注册的人自动成为实例管理员，而且不需要邀请。** 所以启动后，在把地址告诉别人之前，由负责人马上注册：

1. 打开 `http://kaneo-vm.example.local:5173`，会直接显示「Set up your Kaneo instance」。
2. 填名字、邮箱和密码，点「Create account」，注册后自动登录。
3. 按画面提示新建工作区和第一个项目。项目名可以直接用于第 6 节。

## 6. 初始设定（管理员）

1. Settings → Workspace → Plugins：打开 **Sprint Gantt**（默认关闭）。
2. 同一页的 Sprint Gantt 设置里，点「Google カレンダーから更新」（英文界面是「Update from Google Calendar」），载入最新的法定假日（`README.md` 3.5）。公司假日在同一页逐天添加，或上传 CSV。
3. 项目只用一个（第 5 节建的那个），在项目设置 → Custom fields 新建两个字段（`README.md` 3.4）：
   - 名称 `種別`，下拉，选项 `テーマ` 和 `一時タスク`，必填，默认 `テーマ`（文字必须完全一致）
   - 名称 `作業`，下拉，选项例如 `調査`、`準備`、`コード`、`テスト`（可以按团队改），不必填。条形按它上色，没填的是灰色
4. 打开项目的 Sprint Gantt 视图，在工具栏的状态分组按钮（列表图标）里确认状态颜色的分组，在调色板按钮里设「作業」各选项和每个人的颜色。

## 7. 邀请成员

没配 SMTP 时邀请不会发邮件，由管理员把链接发给对方：

1. 左侧菜单 Members → 右上角「Invite member」，填对方的邮箱，选角色，点「Send Invitation」。一般选 Member：能在看板和卡片里编辑，甘特里只能看；要在甘特里排计划的人选 Admin。
2. 弹出「Invitation created」，里面有邀请链接，点「Copy link」，用聊天工具发给对方。之后在成员列表的待接受邀请那一行，也能再复制一次。
3. 对方打开链接，看到「Join（工作区名）」，点「Create account」，**用被邀请的那个邮箱**注册（邮箱不同会被拒绝），设好密码，再点「Join workspace」，就进入工作区了。
4. 已经有账号的人，打开链接后点「Sign in」，登录后接受即可。

**一定要打开邀请链接再注册。** 直接打开注册页时，画面上会提示「被邀请的话输入收到邀请的邮箱」，但 `DISABLE_REGISTRATION=true` 时，即使是被邀请的邮箱，不经过链接也会被拒绝。

- 邀请链接 48 小时内有效。过期了在成员列表里重新邀请。
- 链接就是凭证，拿到链接的人能用那个邮箱注册，不要发到公开的地方。
- 人数多时可以用 CLI 批量邀请（`README.md` 第 5 节），每个人的链接同样在成员列表里复制。

## 8. 日常管理

- **有人离职**：Admin → Users，在那个人的操作菜单里点「Deactivate」。他会立即被登出，之后不能再登录，任务和记录都保留。需要时可以「Reactivate」恢复。
- **有人忘记密码**：配了 SMTP 的话，让他在登录页点「Forgot password」，或者管理员在 Admin → Users 里点「Send password reset link」。没配的话画面上没有办法重置，这是不配 SMTP 的主要代价。
- **备份、恢复、升级、每年更新假日**：和 HTTPS 部署完全一样，见 `RUNBOOK.md` 第 10 节。

## 9. 上线前检查

- [ ] 只有一个 `kaneo` 容器（不能开多个副本，原因见 `README.md` 第 1 节）
- [ ] `http://kaneo-vm.example.local:5173` 从内网的另一台电脑能打开
- [ ] 第一个账号是负责人自己的（Admin 菜单能打开）
- [ ] 不用邀请链接直接注册，会被拒绝（`DISABLE_REGISTRATION=true` 生效）
- [ ] 用邀请链接注册的测试账号，能进入工作区、打开 Sprint Gantt 视图
- [ ] 两个浏览器同时打开同一个项目，一边改任务，另一边几秒内跟着变（实时更新）
- [ ] 公网访问不到这个端口
- [ ] 备份已经设好

## 10. 以后要改成 HTTPS 或 SSO

数据库和账号都保留，只改配置：

- **加 HTTPS**：按 `RUNBOOK.md` 第 5 节加 nginx，`.env` 里改 `KANEO_PORT=127.0.0.1:5173` 和 `KANEO_CLIENT_URL=https://...`，然后 `docker compose up -d`。
- **改成公司 SSO**：按 `RUNBOOK.md` 第 3、4 节加上 OIDC 设置。已有的密码账号要满足两个条件，才会和 SSO 登录合并成同一个账号：Kaneo 里的邮箱已确认，身份提供方也声明邮箱已验证。没配 SMTP 时邮箱都是未确认的，切换前由管理员在 Admin → Users 里对每个人点「Mark email as verified」。不然这些人用 SSO 登录时会被拒绝。

## 附录：`compose.yml`

和部署包里的 `compose.yml` 相同：

```yaml
services:
  postgres:
    image: postgres:16-alpine
    env_file:
      - ${KANEO_ENV_FILE:-.env}
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-kaneo}
      POSTGRES_DB: ${POSTGRES_DB:-kaneo}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    restart: unless-stopped
    healthcheck:
      test: ["CMD-SHELL", 'pg_isready -U "$${POSTGRES_USER}" -d "$${POSTGRES_DB}"']
      interval: 10s
      timeout: 5s
      retries: 5

  kaneo:
    image: ${KANEO_IMAGE:-kaneo-sprint-gantt:local}
    ports:
      - "${KANEO_PORT:-5173}:5173"
    env_file:
      - ${KANEO_ENV_FILE:-.env}
    depends_on:
      postgres:
        condition: service_healthy
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-Y", "off", "--no-verbose", "--tries=1", "--spider", "http://127.0.0.1:5173/api/health"]
      interval: 30s
      timeout: 5s
      start_period: 60s
      retries: 3

volumes:
  postgres_data:
```
