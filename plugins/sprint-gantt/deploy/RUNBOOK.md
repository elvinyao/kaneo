# 部署手顺书：用发布的 image 上线

按顺序照做即可。每步的原理和更多选项见同目录的 `README.md`（括号里是对应章节）。

做完以后：

- 只能用公司的身份提供方（OIDC）登录，第一次登录自动建账号；登录页没有密码表单，也没有访客入口。
- 工作区里打开 Sprint Gantt，项目有「種別」和「作業」字段，法定假日从 Google 日历更新到最新。
- 成员按名单批量邀请，登录后接受邀请即可加入。

不用 HTTPS 和 SSO、在内网用 `http://机器名:端口` 访问并自己注册账号的方式，见 `RUNBOOK-http.md`。

下面的例子用 `elvinyao/kaneo` 仓库、版本 `0.3.2`、地址 `https://kaneo.example.com`，换成实际的值。

## 0. 发布 image（维护者，每个版本一次）

1. 把 `plugins/sprint-gantt/package.json` 的 `version` 改成新版本，提交并推送。
2. 打 tag 并推送，tag 必须和版本一致：

   ```bash
   git tag sprint-gantt-v0.3.2
   ```

   ```bash
   git push origin sprint-gantt-v0.3.2
   ```

3. 在 GitHub 的 Actions → Sprint gantt image 里等它变绿（约 20 分钟）：打 image，跑权限、浏览器和 OIDC 登录测试，通过后才发布。
4. 发布后得到：
   - image：`ghcr.io/elvinyao/kaneo-sprint-gantt:0.3.2`（和 `:latest`）
   - Release 页面：image 文件、部署文件 `kaneo-sprint-gantt-deploy-0.3.2.tar.gz`、`SHA256SUMS`

### image 能不能公开访问

| 位置 | 默认 | 说明 |
|---|---|---|
| GitHub Release 的附件 | **公开** | 仓库是公开的，所以谁都能下载 image 文件和部署文件 |
| GHCR 上的 image | **公开** | 从公开仓库发布，跟着仓库成为公开（2026-12-15 发布 0.1.0 时确认，不登录就能拉取） |

GHCR 的 image 公开后**不能改回私有**。这个仓库是公开仓库的 fork，GitHub 不允许把它改成私有，所以这里发布的东西都是公开的。如果 image 不能公开，要把代码推到另建的私有仓库，在那里发布。

服务器怎么拿 image，二选一：

- **从 GHCR 拉取**（最省事）：不用登录，第 6 步的 `docker compose pull` 直接拉取。
- **服务器不能访问外网的 registry**：从 Release 下载 image 文件，拷到服务器后导入，并打上和 GHCR 相同的名字：

  ```bash
  docker load -i kaneo-sprint-gantt-0.3.2-linux-amd64.tar.gz
  ```

  ```bash
  docker tag kaneo-sprint-gantt:ci ghcr.io/elvinyao/kaneo-sprint-gantt:0.3.2
  ```

## 1. 准备服务器

- [ ] Linux，x86_64（image 只有 amd64），Docker Engine 和 Docker Compose v2
- [ ] 一个域名（例如 `kaneo.example.com`）和 HTTPS 证书
- [ ] 出站 HTTPS：`ghcr.io`（拉 image，用文件导入时不需要）、身份提供方、`calendar.google.com`（更新假日）
- [ ] 不要和正在使用的 Kaneo 共用数据库：image 里是还没正式发布的 Kaneo（`README.md` 第 1 节）

## 2. 取得部署文件

```bash
curl -fLO https://github.com/elvinyao/kaneo/releases/download/sprint-gantt-v0.3.2/kaneo-sprint-gantt-deploy-0.3.2.tar.gz
```

```bash
tar xzf kaneo-sprint-gantt-deploy-0.3.2.tar.gz && cd kaneo-sprint-gantt-deploy
```

里面有 `compose.yml`、`.env.example`、`README.md` 和本文件。以下命令都在这个文件夹里执行。

## 3. 在身份提供方登记 Kaneo（`README.md` 4.1）

1. 新建 OIDC 应用：confidential client，授权码流程。
2. 回调地址：`https://kaneo.example.com/api/auth/oauth2/callback/custom`
3. scope：`openid`、`profile`、`email`
4. **让它声明邮箱已验证**（`email_verified: true`）。不然被邀请的人登录后在侧栏看不到邀请。
5. 记下 client ID、client secret、discovery 地址（`.../.well-known/openid-configuration`）。

用 LDAP 的话，把 LDAP 接到 Keycloak、authentik 或 Dex 上，Kaneo 接这个提供方（`README.md` 4.5）。

## 4. 写 `.env`

```bash
cp .env.example .env && chmod 600 .env
```

生成两个密钥，分别填进 `POSTGRES_PASSWORD` 和 `AUTH_SECRET`：

```bash
openssl rand -hex 32
```

`.env` 最终是这样（`...` 换成实际的值）：

```bash
# 用哪个 image
KANEO_IMAGE=ghcr.io/elvinyao/kaneo-sprint-gantt:0.3.2
# 只让本机的反向代理访问
KANEO_PORT=127.0.0.1:5173

KANEO_CLIENT_URL=https://kaneo.example.com
POSTGRES_DB=kaneo
POSTGRES_USER=kaneo
POSTGRES_PASSWORD=...
AUTH_SECRET=...
DISABLE_GUEST_ACCESS=true

# 只用 OIDC 登录，首次登录自动建账号
CUSTOM_OAUTH_NAME=SSO
CUSTOM_OAUTH_CLIENT_ID=...
CUSTOM_OAUTH_CLIENT_SECRET=...
CUSTOM_OAUTH_DISCOVERY_URL=https://id.example.com/.../.well-known/openid-configuration
CUSTOM_OAUTH_SCOPES=openid,profile,email
DISABLE_PASSWORD_REGISTRATION=true
DISABLE_LOGIN_FORM=true
# 打开 Kaneo 直接跳到登录（可选）
CUSTOM_OAUTH_AUTO_LOGIN=true
```

- **不要设 `DISABLE_REGISTRATION`**：设了以后，没被邀请的人第一次登录会被拒绝（`README.md` 4.3）。
- `AUTH_SECRET` 以后不要改，改了所有人都要重新登录。
- `.env` 里有密钥，不要提交到 git，也不要发给别人。

## 5. 反向代理（HTTPS）

把 `https://kaneo.example.com` 转到 `127.0.0.1:5173`。Kaneo 用 WebSocket 推送实时更新，代理要允许升级连接。nginx 的例子：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name kaneo.example.com;
    ssl_certificate     /etc/ssl/kaneo/fullchain.pem;
    ssl_certificate_key /etc/ssl/kaneo/privkey.pem;
    client_max_body_size 20m;

    location / {
        proxy_pass http://127.0.0.1:5173;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 1h;
    }
}
```

## 6. 启动

```bash
docker compose pull && docker compose up -d --wait
```

用 image 文件导入的服务器拉不到 image，改用：

```bash
docker compose up -d --wait --pull never
```

确认插件已加载：

```bash
docker compose logs kaneo | grep "Loaded plugin kaneo-plugin-sprint-gantt"
```

确认能从外面访问：

```bash
curl -fsS https://kaneo.example.com/api/health
```

## 7. 第一次登录和初始设定（负责人）

**第一个登录的人自动成为实例管理员**，所以启动后由负责人马上第一个登录：

1. 打开 `https://kaneo.example.com`，经由身份提供方登录。
2. 按画面提示新建工作区。
3. Settings → Workspace → Plugins：打开 **Sprint Gantt**（默认关闭）。
4. 同一页的 Sprint Gantt 设置里，点「Google カレンダーから更新」（英文界面是「Update from Google Calendar」），载入最新的法定假日（`README.md` 3.5）。公司假日在同一页逐天添加，或上传 CSV。
5. 新建项目（只用一个），在项目设置 → Custom fields 新建两个字段（`README.md` 3.4）：
   - 名称 `種別`，下拉，选项 `テーマ` 和 `一時タスク`，必填，默认 `テーマ`（文字必须完全一致）
   - 名称 `作業`，下拉，选项例如 `調査`、`準備`、`コード`、`テスト`（可以按团队改），不必填。条形按它上色，没填的是灰色
6. 打开项目的 Sprint Gantt 视图，在工具栏的状态分组按钮（列表图标）里确认状态颜色的分组，在调色板按钮里设「作業」各选项和每个人的颜色。

## 8. 邀请成员（`README.md` 第 5 节）

人少时：侧栏 Members → Invite member，输入邮箱和角色。member 能在看板和卡片里编辑，甘特里只能看和打开卡片；要在甘特里排计划的人给 admin；viewer 只能看。

人多时，用 image 里的 CLI 按名单批量邀请：

1. Settings → Account → API keys 新建一个 key（设有效期，像密码一样保管）。
2. 工作区 ID 在浏览器地址里：`/dashboard/workspace/<工作区 ID>/...`。
3. 准备 `people.txt`，每行一个邮箱，然后：

   ```bash
   read -rs KANEO_API_KEY && export KANEO_API_KEY
   ```

   ```bash
   docker compose exec -T -e KANEO_API_KEY -e KANEO_API_URL=https://kaneo.example.com \
     kaneo kaneo member invite $(grep -v '^\s*$' people.txt) --role member -w <工作区 ID>
   ```

   已经是成员的会跳过，重复运行没有问题。

被邀请的人经由身份提供方登录后，在侧栏接受邀请。也可以把 CLI 输出里的 `url` 发给对方，打开链接即可接受。没配 SMTP 时 Kaneo 不发邮件，但邀请照样有效。

## 9. 上线前检查

- [ ] 只有一个 `kaneo` 容器（不能开多个副本，原因见 `README.md` 第 1 节）
- [ ] 登录页只有「Continue with SSO」，没有密码表单和访客入口
- [ ] 一个测试用的普通账号：第一次登录自动建账号，看得到邀请，接受后进入工作区
- [ ] viewer 角色打开甘特：没有拖动把手和编辑按钮
- [ ] 两个浏览器同时打开甘特，一边拖动，另一边不刷新也能看到（检查 WebSocket 代理）
- [ ] 日视图（不隐藏周末和假日时）里，假日是淡红底
- [ ] 做一次备份，并在别的机器上试一次恢复（第 10 节）

## 10. 日常运维

备份（建议每天，例如用 cron）：

```bash
docker compose exec -T postgres pg_dump -U kaneo -d kaneo -Fc > kaneo-$(date +%F).dump
```

恢复到一个空的数据库：

```bash
docker compose exec -T postgres pg_restore -U kaneo -d kaneo --clean --if-exists < kaneo-2026-12-15.dump
```

升级到新版本：

1. 先备份。
2. `.env` 里把 `KANEO_IMAGE` 改成新版本，例如 `...:0.3.2`。
3. 拉取并重启，Kaneo 启动时自动迁移数据库：

   ```bash
   docker compose pull && docker compose up -d --wait
   ```

每年年底：管理员点一次「Google カレンダーから更新」，载入下一年的法定假日。

从 0.1.0 升级到 0.2.0 时，另外要做：

- 项目设置 → Custom fields 新建「作業」字段（`README.md` 3.4），不建的话所有条形都是灰色。
- 甘特里的修改（拖动、新建、Sprint、收回、恢复、命名版本）改成只有 admin 能做。原来在甘特里排计划的 member，要在 Members 里改成 Admin。
- 原来的行顺序升级后自动沿用，每个テーマ / 一時タスク 先各占一行，之后可以拖到同一行。

从 0.2.0 升级到 0.3.0 时，不需要另外操作。变化是：

- 「删除选中」改成了「归档选中」：task 在 Kaneo 里归档（看板的归档列表里还能找到），不再永久删除，甘特上可以撤销。
- 历史对话框里，同一个人一分钟内的连续修改合成一条显示。以前的记录不受影响。

从 0.3.0 升级到 0.3.1 时，不需要另外操作。0.3.1 只增加了测试（录制使用说明视频的脚本、补齐覆盖率），甘特的功能和 0.3.0 一样。

从 0.3.1 升级到 0.3.2 时，不需要另外操作。变化是：

- 快速新增：选中 task 期间「放在哪」才跟着它，取消选中后回到原来的位置；子 task 尽量排在父 task 的日期里；新的顶层 task 确实排在最后一行；工数可以清空重打。
- 归档父 task 时，子 task 留在原来的 Sprint 和位置；归档的第二次点击在换选 task 后复位。
- 「恢复这个版本」要点两次，并先自动保存一个「恢复之前」的版本；工具栏的「保存」改名为「保存版本」。
- member 和 viewer 能看到「只读：只有管理员能修改计划」的说明。

登录出问题时，见 `README.md` 4.6。
