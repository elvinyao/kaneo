# Kaneo + Sprint Gantt：部署、OIDC 登录和邀请成员

本文说明三件事：

1. 打包并部署带 Sprint Gantt 插件的 Kaneo；
2. 关闭注册，只用 OIDC（或经由 OIDC 的 LDAP）登录，首次登录自动建账号；
3. 用脚本把人邀请进工作区。

文中的命令都在仓库根目录执行。打包、启动、OIDC 登录、邀请和接受，都由 `test.sh` 在这个 image 上自动测试（见 2.1）。OIDC 用的是测试用的 Dex，还没有接公司实际的身份提供方。

## 1. 先了解

- 已发布的 Kaneo（到 v2.53.0 为止）还没有插件系统，官方 image 装不了这个插件。所以这里从本仓库的源码打 Kaneo，再放入插件。
- 这个 image 里是还没发布的开发版 Kaneo，数据库结构也是开发中的。以后官方版本的数据库迁移不一定能从这里直接升级。请用单独的实例和数据库，不要用正在使用的正式数据库。
- 只支持一个 Kaneo 容器（一个 API 进程）：不要用 `docker compose up --scale`、Swarm 或 Kubernetes 开多个副本。插件的读改写锁只在一个进程内有效，插件存储又没有 compare-and-set，多个实例同时写会互相覆盖计划、历史的每日索引和版本列表。
- 等带插件系统的版本发布后，就不需要自己打 Kaneo 了：用官方 image，把 `instance/` 这样的文件夹挂到 `/kaneo` 即可（见 `examples/instance/README.md`）。

## 2. 打包 image

只需要 Docker：

```bash
bash plugins/sprint-gantt/deploy/build.sh
```

得到两个 image：

| image | 内容 |
|---|---|
| `kaneo-sprint-gantt-base:local` | 从当前代码打的 Kaneo（用官方的 `Dockerfile.kaneo`） |
| `kaneo-sprint-gantt:local` | 在它上面，`/kaneo` 里装好插件。插件在 Docker 里从源码构建 |

要推到自己的 registry，把标签作为参数：

```bash
bash plugins/sprint-gantt/deploy/build.sh registry.example.com/kaneo-sprint-gantt:2026-12-15
```

image 带有 `org.opencontainers.image.revision` 和 `org.opencontainers.image.version` 标签，记录用的是哪个提交、哪个插件版本。

### 2.1 测试 image

```bash
bash plugins/sprint-gantt/deploy/test.sh
```

用 `compose.yml` 和 PostgreSQL 启动 image，再加一个测试用的 OIDC 身份提供方（Dex）和一个 Playwright 容器，分两轮测试：

1. 允许密码登录时：写入示例数据，检查插件全部接口的权限（82 项），跑全部浏览器测试。
2. 关闭密码注册和登录表单后重启：用 image 里的 `kaneo` CLI 邀请一个人，这个人经由 Dex 第一次登录时自动建账号，看到并接受邀请，加入工作区；再登录一次仍是同一个账号。

密钥每次随机生成，不会打印；结束时删除启动的容器和数据。要测别的 image，把它作为参数。大约需要 5 分钟。

### 2.2 正式发布：打 tag

推送 `sprint-gantt-v<版本>` 形式的 tag，GitHub Actions（`.github/workflows/sprint-gantt-image.yml`）会：

1. 检查 tag 和 `plugins/sprint-gantt/package.json` 的 `version` 一致，不一致就失败；
2. 打 image，跑 2.1 的全部测试；
3. 测试通过后，推送到 GitHub Container Registry：`ghcr.io/<GitHub 用户名>/kaneo-sprint-gantt:<版本>` 和 `:latest`；
4. 新建 GitHub Release，附上 image 文件（不能访问 registry 的服务器用 `docker load` 导入）、部署文件和 `SHA256SUMS`。

步骤：先把 `package.json` 的 `version` 改成新版本并推送，然后：

```bash
git tag sprint-gantt-v0.3.2
```

```bash
git push origin sprint-gantt-v0.3.2
```

- 只打 linux/amd64 的 image。
- 仓库是公开的，GHCR 上的包也跟着公开，谁都能不登录就拉取（2026-12-15 发布 0.1.0 时确认）。公开的包不能改回私有。
- 不打 tag 时，改到 `deploy/`、`Dockerfile.kaneo` 或这个工作流也会触发同样的打包和测试，只是不发布。

本目录的文件：

| 文件 | 作用 |
|---|---|
| `build.sh` | 依次打两个 image |
| `Dockerfile` | 构建插件，放进 `/kaneo` |
| `instance/` | `/kaneo` 里的 `package.json` 和 `kaneo.config.mjs` |
| `compose.yml` | 和 PostgreSQL 一起运行 |
| `.env.example` | 配置模板 |
| `test.sh`、`test/` | 测试 image：Dex、Playwright 容器和测试步骤 |
| `RUNBOOK.md` | 用发布的 image 上线的手顺书（HTTPS + 公司 SSO） |
| `RUNBOOK-http.md` | 内网 HTTP + 自己注册账号的手顺书 |

## 3. 部署

### 3.1 准备配置

```bash
cp plugins/sprint-gantt/deploy/.env.example plugins/sprint-gantt/deploy/.env
```

至少填这几项：

| 设置 | 说明 |
|---|---|
| `KANEO_CLIENT_URL` | 大家打开 Kaneo 用的地址，例如 `https://kaneo.example.com`。OIDC 回调和邀请链接都用它 |
| `POSTGRES_PASSWORD` | 数据库密码，用 `openssl rand -hex 32` 生成 |
| `AUTH_SECRET` | 保护登录会话，用 `openssl rand -hex 32` 生成；以后不要改，改了所有人都要重新登录 |
| `DISABLE_GUEST_ACCESS=true` | 模板里已设好：登录页不提供匿名访客入口 |

`.env` 已被 git 忽略，不要提交。端口默认 5173，可用 `KANEO_PORT` 改。HTTPS 由前面的反向代理负责，代理到这个端口即可。

用 GitHub Release 发布的 image 时，在 `.env` 里加一行 `KANEO_IMAGE=ghcr.io/<GitHub 用户名>/kaneo-sprint-gantt:<版本>`；不加就用本机 `build.sh` 打的 `kaneo-sprint-gantt:local`。

### 3.2 启动

```bash
docker compose -f plugins/sprint-gantt/deploy/compose.yml up -d --wait
```

确认插件已加载：

```bash
docker compose -f plugins/sprint-gantt/deploy/compose.yml logs kaneo | grep "Loaded plugin kaneo-plugin-sprint-gantt"
```

### 3.3 第一个管理员，打开插件

- 第一个注册或登录的人自动成为实例管理员。打算只用 OIDC 的话，先按第 4 节配好再启动，然后由负责人第一个登录。
- 插件不是官方插件，默认关闭。管理员在 Settings → Workspace → Plugins 里为工作区打开 Sprint Gantt，之后项目里就有 Sprint Gantt 视图。

### 3.4 建项目和「種別」「作業」字段

插件用项目里两个下拉字段：「種別」区分テーマ和一時タスク，「作業」决定条形的颜色。每个项目建一次：

1. 新建项目（只用一个项目）。
2. 项目设置 → Custom fields，新建字段：
   - 名称：`種別`（必须完全一致）
   - 类型：下拉（dropdown），选项 `テーマ` 和 `一時タスク`（必须完全一致）
   - 必填，默认值 `テーマ`
3. 再新建一个字段：
   - 名称：`作業`（必须完全一致）
   - 类型：下拉，选项按团队的作业种类定，例如 `調査`、`準備`、`コード`、`テスト`
   - 不必填
4. 只属于某一类的字段，在名称前加前缀，例如 `[テーマ] ランク`、`[一時] 問い合わせ元`。
5. 打开项目的 Sprint Gantt 视图，admin 在工具栏的调色板按钮里给「作業」各选项设颜色（不设就按选项顺序用默认颜色）。

没有「種別」时甘特照样能用，只是框不分颜色，新建的子 task 也不会继承父卡的种别。没有「作業」时所有条形都是灰色，新建表单里也没有作業可选。

### 3.5 假日

插件内置了内閣府公布的法定假日，目前到 2027 年底。之后的假日由管理员更新，二选一：

- **从 Google 日历更新**：Settings → Workspace → Plugins → Sprint Gantt，点「Google カレンダーから更新」。读取 Google 公开的「日本の祝日」日历，只取祝日（含振替休日、国民の休日），不取節分、銀行休業日这类祭日。一般能拿到前后几年（2026-12 时是 2021〜2031 年）。
  - 由 Kaneo 服务器去读，所以服务器要能访问 `https://calendar.google.com`（HTTPS 出站）。读不到时会提示，原有的假日不变。
  - 每次更新整体替换已保存的法定假日（上传的内閣府 CSV 也会被替换）。公司假日不受影响。
- **上传内閣府的 CSV**：同一个页面的「CSV をアップロード」。

公司假日在同一个页面逐天添加，或上传 `YYYY-MM-DD,名称` 格式的 UTF-8 CSV。

### 3.6 更新

拉取代码后重新打包并重启：

```bash
bash plugins/sprint-gantt/deploy/build.sh
```

```bash
docker compose -f plugins/sprint-gantt/deploy/compose.yml up -d --wait
```

Kaneo 启动时自动执行数据库迁移。更新前先备份。

### 3.7 备份和恢复

备份：

```bash
docker compose -f plugins/sprint-gantt/deploy/compose.yml exec -T postgres pg_dump -U kaneo -d kaneo -Fc > kaneo-$(date +%F).dump
```

恢复到一个空的数据库：

```bash
docker compose -f plugins/sprint-gantt/deploy/compose.yml exec -T postgres pg_restore -U kaneo -d kaneo --clean --if-exists < kaneo-2026-12-15.dump
```

插件的数据（Sprint、成员关系、历史和版本、假日、设置）也在这个数据库里，一起备份。

## 4. 只用 OIDC 登录，首次登录自动建账号

Kaneo 支持一个自定义的 OAuth/OIDC 提供方，例如 Keycloak、authentik、Okta、Azure AD、Pocket ID。

### 4.1 在身份提供方那里

1. 新建一个 OIDC 应用（confidential client，授权码流程）。
2. 回调地址填 `<KANEO_CLIENT_URL>/api/auth/oauth2/callback/custom`，例如 `https://kaneo.example.com/api/auth/oauth2/callback/custom`。
3. scope 包含 `openid`、`profile`、`email`。
4. **让提供方声明邮箱已验证**（ID token 或 userinfo 里 `email_verified: true`）。不然这个人在 Kaneo 侧栏里看不到别人发给他的邀请（见 5.5），已有的同邮箱密码账号也不会合并。Keycloak 里是用户的 Email verified；从 LDAP 同步的用户可以在 LDAP 设置里打开 Trust Email。
5. 记下 client ID、client secret 和 discovery 地址（`.../.well-known/openid-configuration`）。

### 4.2 在 `.env` 里

```bash
CUSTOM_OAUTH_NAME=SSO
CUSTOM_OAUTH_CLIENT_ID=...
CUSTOM_OAUTH_CLIENT_SECRET=...
CUSTOM_OAUTH_DISCOVERY_URL=https://id.example.com/realms/example/.well-known/openid-configuration
CUSTOM_OAUTH_SCOPES=openid,profile,email

DISABLE_PASSWORD_REGISTRATION=true
DISABLE_LOGIN_FORM=true
CUSTOM_OAUTH_AUTO_LOGIN=true
```

改完后重建容器：`docker compose -f plugins/sprint-gantt/deploy/compose.yml up -d --force-recreate kaneo`。

### 4.3 每个开关的作用

| 设置 | 作用 |
|---|---|
| `DISABLE_PASSWORD_REGISTRATION=true` | 不能用邮箱和密码注册。通过 OIDC 首次登录时照样自动建账号 |
| `DISABLE_LOGIN_FORM=true` | 登录页不显示邮箱密码表单，已有的密码账号也不能再用密码登录；访客模式随之关闭 |
| `CUSTOM_OAUTH_AUTO_LOGIN=true` | 打开 Kaneo 直接跳到提供方，不显示登录页 |
| `DISABLE_REGISTRATION` | **不要设**。设为 `true` 后所有注册（包括 OIDC）都要有邀请，没被邀请的人首次 OIDC 登录会被拒绝 |
| `DISABLE_WORKSPACE_CREATION=true` | 可选。只有实例管理员能建工作区 |
| `CUSTOM_OAUTH_MANAGED_PROFILE_FIELDS=name,image` | 可选。姓名和头像以提供方为准，用户在 Kaneo 里不能改 |
| `CUSTOM_OAUTH_LOGOUT_URL` | 可选。在 Kaneo 退出时也退出提供方 |

这些也能在 Settings → Admin → Settings 里改；用环境变量设为 `true` 后，后台里对应的开关被锁定。

### 4.4 需要知道的几点

- 全新部署时，第一个用 OIDC 登录的人成为实例管理员。
- 自动建的只是账号，不会自动加入工作区。怎么把人加进来见第 5 节。
- 已经有密码账号的人改用 OIDC 登录时，只有当提供方声明邮箱已验证，并且本地账号的邮箱也验证过，才会合并成同一个账号。本地账号的邮箱可由管理员在 Settings → Admin → Users 里点 Mark email as verified。
- 更多选项（后端登出等）见 `apps/docs/core/social-providers/custom-oauth.mdx`。

### 4.5 LDAP

Kaneo 不能直接对接 LDAP。做法是让 OIDC 提供方连 LDAP，Kaneo 只连 OIDC：

| 提供方 | 设置 |
|---|---|
| Keycloak | User Federation → 添加 LDAP，打开 Trust Email |
| authentik | 添加 LDAP Source |
| Dex | 配置 LDAP connector |

用户用 LDAP 的账号密码在提供方登录，Kaneo 首次登录时自动建账号。

### 4.6 登录有问题时

| 现象 | 原因和处理 |
|---|---|
| 提供方报回调地址不匹配 | 登记的地址必须和 `<KANEO_CLIENT_URL>/api/auth/oauth2/callback/custom` 完全一致，包括 http/https 和端口 |
| 「Invalid code verifier」 | 提供方和 Kaneo 都要用 PKCE，且回调回到同一个地址 |
| 首次登录被拒绝，说需要邀请 | 设了 `DISABLE_REGISTRATION=true`，去掉它 |
| 登录了但看不到邀请 | 提供方没有声明邮箱已验证，见 4.1 第 4 步；或者让对方打开邀请链接 |

## 5. 把人加入工作区

Kaneo 加人的方式是**邀请**：管理员按邮箱发邀请，对方登录后接受。没有办法跳过接受，直接把人加进工作区（见 5.6）。

### 5.1 在界面里

工作区的 owner 或 admin，在侧栏 Members → Invite member 输入邮箱和角色。角色有 owner、admin、member、viewer，以及自定义角色。

### 5.2 用脚本：先准备 API key

1. 用一个工作区 owner 或 admin 的账号，打开 Settings → Account → API keys，新建一个 key，最好设有效期。
2. key 拥有这个账号的全部权限，不能只开一部分，请像密码一样保管。
3. 工作区 ID 在浏览器地址里：`/dashboard/workspace/<工作区 ID>/...`。

### 5.3 用 CLI 批量邀请

image 里自带 Kaneo 的 CLI。可以一次邀请多人；已经是成员的会跳过，已邀请还没接受的会重新发送：

```bash
read -rs KANEO_API_KEY && export KANEO_API_KEY
docker compose -f plugins/sprint-gantt/deploy/compose.yml exec -T \
  -e KANEO_API_KEY -e KANEO_API_URL=https://kaneo.example.com \
  kaneo kaneo member invite alice@example.com bob@example.com --role member -w <工作区 ID>
```

- `read -rs` 读入 key 时不显示，也不会留在 shell 历史里。
- `KANEO_API_URL` 用大家访问的地址：CLI 用它拼出邀请链接。
- 在脚本里运行时，CLI 输出 JSON，每人一条，含 `url`（接受邀请的链接），可以把链接发给对方。
- `emailSent` 为 `true` 不代表邮件真的发出：没配 SMTP 时不发邮件，邀请照样有效。

从一个每行一个邮箱的文件批量邀请：

```bash
docker compose -f plugins/sprint-gantt/deploy/compose.yml exec -T \
  -e KANEO_API_KEY -e KANEO_API_URL=https://kaneo.example.com \
  kaneo kaneo member invite $(grep -v '^\s*$' people.txt) --role member -w <工作区 ID>
```

名单可以从身份提供方的某个组里导出，定时运行即可：已是成员的会跳过，所以重复运行没有问题。

也可以在别的机器上装 CLI（`npm install -g @kaneo/cli`），用同样的环境变量运行 `kaneo member invite ...`。

### 5.4 直接调用 API

```bash
curl -sS https://kaneo.example.com/api/auth/organization/invite-member \
  -H "x-api-key: $KANEO_API_KEY" -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","role":"member","organizationId":"<工作区 ID>"}'
```

- 返回的 `id` 就是邀请 ID，接受链接是 `<KANEO_CLIENT_URL>/invitation/accept/<id>`。
- 想限定能看到的项目，加 `"projectAccess":"selected","projectIds":["<项目 ID>"]`。
- 已发过的邀请要再发一次，加 `"resend":true`。
- 自建实例对邀请不限速。

### 5.5 对方怎样接受

两种方式，都要先登录（用 OIDC 时首次登录就自动建好账号）：

1. **打开邀请链接**，点接受。邮箱是否已验证都可以。
2. **登录后在侧栏看到邀请**，点接受。只有邮箱已验证的账号才看得到，所以用 OIDC 时要让提供方声明 `email_verified`（见 4.1 第 4 步）。

邀请按邮箱匹配：提供方给出的邮箱必须和邀请的邮箱一致（不区分大小写）。

推荐的流程：

1. 脚本按名单定时邀请；
2. 对方第一次用 OIDC 登录，Kaneo 自动建账号；
3. 对方在侧栏看到邀请，点接受，进入工作区。

### 5.6 做不到的

| 想做的事 | 现状 |
|---|---|
| 不用接受，直接把人加进工作区 | Kaneo 没有提供这样的接口，只能在服务端代码里做 |
| 用 API key 事先建账号 | 管理员的建用户接口只接受登录后的会话，不接受 API key |
| 按提供方的组自动加入或移出工作区、SCIM | Kaneo 没有这些功能 |

一定要做到这些，只能改 Kaneo 本身，例如登录时根据 OIDC 的 groups 自动加入工作区。这会让以后同步上游更麻烦，一般用 5.3 的定时邀请就够了。
