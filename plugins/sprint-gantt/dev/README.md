# 本地试用 Sprint 甘特插件

Kaneo 2.53.0 发布版还不能加载外部插件（插件加载器只在 `main` 上），所以这里从本仓库源码运行 Kaneo。数据库用 Docker，API 和前端用 `.agent/run.sh` 在容器里跑。

| 服务 | 地址 |
|---|---|
| 前端 | http://localhost:5174 |
| API | http://localhost:1337 |
| 数据库 | 127.0.0.1:5433（Compose 项目 `kaneo-sprint-gantt-dev`） |

以下命令都在仓库根目录执行。

## 第一次准备

1. 生成本地配置。配置写进仓库根目录的 `.env`、`apps/web/.env.local` 和本目录的 `.env`，这三个文件都不进 git。已经存在的文件不会被覆盖。

   ```bash
   bash .agent/run.sh node plugins/sprint-gantt/dev/setup-env.mjs
   ```

2. 启动数据库：

   ```bash
   docker compose -f plugins/sprint-gantt/dev/compose.yml up -d --wait
   ```

3. 打包插件，安装到 `instance/`：

   ```bash
   bash .agent/run.sh sh -c 'cd plugins/sprint-gantt && pnpm build && npm pack --pack-destination dev && cd dev/instance && npm install --ignore-scripts --no-audit --no-fund'
   ```

## 启动

API 读取根目录 `.env` 里的 `KANEO_CONFIG`，从 `instance/kaneo.config.mjs` 加载插件。启动日志里出现 `Loaded plugin kaneo-plugin-sprint-gantt` 就说明加载成功。

```bash
AGENT_PORTS=1337 bash .agent/run.sh pnpm dev:api
```

```bash
AGENT_PORTS=5174 bash .agent/run.sh pnpm --filter @kaneo/web exec vp dev --host 0.0.0.0 --port 5174 --strictPort
```

## 示例数据

只能在还没有用户的新实例上运行。账号和密码见 `demo-accounts.local.env`，这个文件不进 git。

```bash
bash .agent/run.sh sh -c 'cd plugins/sprint-gantt/dev && SEED_PASSWORD="$(sed -n "s/^PASSWORD=//p" demo-accounts.local.env)" KANEO_API=http://host.docker.internal:1337/api KANEO_ORIGIN=http://localhost:5174 node seed_demo.mjs'
```

脚本会在示例工作区里打开 Sprint Gantt 插件，项目视图菜单里就会出现 Sprint gantt。

## 权限检查

用未登录、查看者、成员、管理员四种身份调用插件的每个接口，再加两项 Kaneo 自身的检查，逐项和预期对照，最后一行输出「N/N as expected」。写入类接口只发空的请求体，被拦下是 401 / 403，放行的会停在参数校验（400），所以不会改动任何数据。

```bash
bash .agent/run.sh sh -c 'cd plugins/sprint-gantt/dev && SEED_PASSWORD="$(sed -n "s/^PASSWORD=//p" demo-accounts.local.env)" KANEO_API=http://host.docker.internal:1337/api node check-permissions.mjs'
```

## 在全新实例上自动检查

`integration.sh` 把上面的步骤连起来：打包安装插件、从源码启动 API、写入示例数据、运行权限检查，结束时停掉 API。CI 的「Permissions in a running Kaneo」就是运行这个脚本。数据库必须是空的；登录密钥和示例账号的密码每次随机生成，不会打印出来。

本地运行时，先在开发用的数据库里建一个空库，用完删掉：

```bash
docker compose -f plugins/sprint-gantt/dev/compose.yml exec -T postgres psql -U kaneo -d kaneo -qc 'CREATE DATABASE kaneo_ci'
```

```bash
bash .agent/run.sh sh -c '. plugins/sprint-gantt/dev/.env && DATABASE_URL="postgresql://kaneo:$POSTGRES_PASSWORD@host.docker.internal:5433/kaneo_ci" bash plugins/sprint-gantt/dev/integration.sh'
```

```bash
docker compose -f plugins/sprint-gantt/dev/compose.yml exec -T postgres psql -U kaneo -d kaneo -qc 'DROP DATABASE kaneo_ci'
```

## 改了插件之后

重新执行「第一次准备」的第 3 步，然后重启 API。

## 清理

```bash
docker compose -f plugins/sprint-gantt/dev/compose.yml down -v
```
