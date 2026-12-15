// Kaneo 示例数据：用户 / 工作区 / 一个项目「業務計画」
//   テーマ / 一時タスク 用必填下拉字段「種別」区分（Kaneo 没有卡片类型）。
//   子 task 继承父卡的「種別」，按种别筛选时父子一起出现。
//   只属于某一类的字段加前缀：[テーマ] / [一時]（Kaneo 的字段是整个项目共用的）。
// 用法（实例刚建好、还没有用户时，在仓库根目录）：见 README.md「示例数据」。
//   KANEO_API / KANEO_ORIGIN 指向要写入的实例，默认是发布版镜像的 5173。
// 与 Plane 版的差异：
//   - Kaneo 一个 task 只有一个负责人 → 取第一个人
//   - 子 task = task-relation（relationType "subtask"，source=父，target=子）
//   - 大期限框（Sprint/Module）Kaneo 没有 → 由将来的甘特插件负责，这里不建
const BASE = process.env.KANEO_API ?? "http://localhost:5173/api";
const ORIGIN = process.env.KANEO_ORIGIN ?? "http://localhost:5173";
const PASSWORD = process.env.SEED_PASSWORD;
if (!PASSWORD) throw new Error("SEED_PASSWORD missing");

const USERS = [
  // key, email, name, workspace role
  ["yamada", "yamada@example.com", "山田 太郎", "owner"], // 第一个注册 = 实例管理员 + 工作区 owner
  ["sato", "sato@example.com", "佐藤 花子", "member"],
  ["suzuki", "suzuki@example.com", "鈴木 一郎", "member"],
  ["takahashi", "takahashi@example.com", "高橋 美咲", "member"],
  ["tanaka", "tanaka@example.com", "田中 次郎", "viewer"],
];

async function req(method, path, body, cookie) {
  for (;;) {
    const r = await fetch(BASE + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 429) {
      await new Promise((s) => setTimeout(s, 2000));
      continue;
    }
    const text = await r.text();
    if (!r.ok)
      throw new Error(`${method} ${path} -> ${r.status} ${text.slice(0, 400)}`);
    const cookies = r.headers.getSetCookie?.() ?? [];
    return { data: text ? JSON.parse(text) : null, cookies };
  }
}

// ---------------------------------------------------------------- users
const u = {};
let admin; // yamada 的会话 cookie
for (const [key, email, name] of USERS) {
  const { data, cookies } = await req("POST", "/auth/sign-up/email", {
    email,
    password: PASSWORD,
    name,
  });
  u[key] = data.user.id;
  if (key === "yamada") admin = cookies.map((c) => c.split(";")[0]).join("; ");
}
if (!admin) throw new Error("no session cookie from sign-up");
console.log("users ok");

const call = (m, p, b) => req(m, p, b, admin).then((x) => x.data);

// ------------------------------------------------------------ workspace
const ws = await call("POST", "/auth/organization/create", {
  name: "Demo チーム",
  slug: "demo",
});
await call("POST", "/auth/organization/set-active", { organizationId: ws.id });
for (const [key, , , role] of USERS) {
  if (role === "owner") continue;
  await call("POST", `/admin/workspaces/${ws.id}/members`, {
    userId: u[key],
    role,
  });
}
console.log("workspace ok");

// Plugins that are not official start switched off in every workspace.
await call("PUT", `/plugins/sprint-gantt/workspace/${ws.id}`, {
  enabled: true,
});
console.log("plugin ok");

const labels = {};
async function label(name, color) {
  labels[name] ??= (
    await call("POST", "/label", { name, color, workspaceId: ws.id })
  ).id;
  return labels[name];
}

async function makeProject(name, slug, icon) {
  const p = await call("POST", "/project", {
    name,
    slug,
    icon,
    workspaceId: ws.id,
  });
  const cols = await call("GET", `/column/${p.id}`);
  return { id: p.id, cols };
}

// 状态名 → 列 slug（按 Kaneo 默认列的顺序映射）
function statusOf(cols, state) {
  const list = Array.isArray(cols) ? cols : (cols.columns ?? []);
  const bySlug = Object.fromEntries(list.map((c) => [c.slug, c.slug]));
  const pick = (...c) => c.find((s) => bySlug[s]) ?? list[0].slug;
  return {
    Backlog: pick("to-do", "todo", "planned"),
    Todo: pick("to-do", "todo"),
    "In Progress": pick("in-progress", "doing"),
    Done: pick("done", "completed"),
  }[state];
}

async function makeTask(proj, t) {
  const { data } = await req(
    "POST",
    `/task/${proj.id}`,
    {
      title: t.name,
      description: t.desc ?? t.name,
      startDate: `${t.start}T00:00:00.000Z`,
      dueDate: `${t.end}T00:00:00.000Z`,
      priority: t.prio ?? "medium",
      status: statusOf(proj.cols, t.state),
      userId: u[t.who[0]],
      customFields: t.fields ?? [],
    },
    admin,
  );
  for (const [title, url] of t.links ?? [])
    await call("POST", `/external-link/task/${data.id}`, { url, title });
  for (const [name, color] of t.labels ?? [])
    await call("PUT", `/label/${await label(name, color)}/task`, {
      taskId: data.id,
    });
  if (t.parent)
    await call("POST", "/task-relation", {
      sourceTaskId: t.parent,
      targetTaskId: data.id,
      relationType: "subtask",
    });
  return data.id;
}

const links = (key, seq, kinds = ["Jira", "Box", "Confluence"]) =>
  kinds.map((k) => [
    k,
    {
      Jira: `https://example.atlassian.net/browse/${key}-${100 + seq}`,
      Box: `https://app.box.com/folder/${3000000 + seq}`,
      Confluence: `https://example.atlassian.net/wiki/spaces/${key}/pages/${50000 + seq}`,
    }[k],
  ]);

const C = {
  テーマ: "#6366f1",
  一時タスク: "#14b8a6",
  A: "#ef4444",
  B: "#f59e0b",
  設計: "#3b82f6",
  実装: "#10b981",
  テスト: "#8b5cf6",
  問い合わせ: "#0ea5e9",
  障害調査: "#dc2626",
  緊急: "#b91c1c",
};

// ===================================================== 唯一的项目：業務計画
const proj = await makeProject("業務計画", "PLAN", "Layers");
const field = (name, type, extra = {}) =>
  call("POST", "/custom-field", { projectId: proj.id, name, type, ...extra });
const kind = await field("種別", "dropdown", {
  options: ["テーマ", "一時タスク"],
  required: true,
  defaultValue: "テーマ",
}); // Kaneo：必填字段必须有默认值
const rank = await field("[テーマ] ランク", "dropdown", {
  options: ["A級", "B級"],
});
await field("[テーマ] 責任者メモ", "text");
const adhocKind = await field("[一時] 区分", "dropdown", {
  options: ["問い合わせ", "障害調査"],
});
const from = await field("[一時] 問い合わせ元", "text");
// The gantt colours bars by 作業; it is optional.
const work = await field("作業", "dropdown", {
  options: ["調査", "準備", "コード", "テスト"],
});
const W = { 設計: "調査", 実装: "コード", テスト: "テスト" };
const workOf = (value) => ({ fieldId: work.id, value });
const T = { fieldId: kind.id, value: "テーマ" };
const A = { fieldId: kind.id, value: "一時タスク" };
const theme = proj;
const adhoc = proj;

const THEMES = [
  [
    "【A】認証基盤刷新",
    "sato",
    "2026-12-07",
    "2027-01-29",
    "A級",
    [
      [
        "現行調査・要件整理",
        "2026-12-07",
        "2026-12-18",
        ["sato"],
        "In Progress",
        "設計",
      ],
      ["方式設計", "2026-12-21", "2027-01-08", ["suzuki"], "Todo", "設計"],
      [
        "実装（SSO 連携）",
        "2027-01-11",
        "2027-01-22",
        ["suzuki"],
        "Backlog",
        "実装",
      ],
      [
        "結合テスト",
        "2027-01-25",
        "2027-01-29",
        ["takahashi"],
        "Backlog",
        "テスト",
      ],
    ],
  ],
  [
    "【A】監視・アラート改善",
    "suzuki",
    "2026-12-14",
    "2027-02-26",
    "A級",
    [
      [
        "現状アラート棚卸し",
        "2026-12-14",
        "2026-12-25",
        ["takahashi"],
        "In Progress",
        "設計",
      ],
      [
        "ダッシュボード設計",
        "2027-01-05",
        "2027-01-22",
        ["suzuki"],
        "Todo",
        "設計",
      ],
      [
        "通知ルール実装",
        "2027-01-25",
        "2027-02-12",
        ["sato"],
        "Backlog",
        "実装",
      ],
      [
        "運用手順書更新",
        "2027-02-15",
        "2027-02-26",
        ["takahashi"],
        "Backlog",
        "テスト",
      ],
    ],
  ],
  [
    "【A】社内ポータル移行",
    "takahashi",
    "2027-01-04",
    "2027-03-31",
    "A級",
    [
      [
        "移行対象洗い出し",
        "2027-01-04",
        "2027-01-15",
        ["takahashi"],
        "Todo",
        "設計",
      ],
      [
        "データ移行リハーサル",
        "2027-02-01",
        "2027-02-19",
        ["suzuki"],
        "Backlog",
        "実装",
      ],
      ["本番移行", "2027-03-01", "2027-03-12", ["suzuki"], "Backlog", "実装"],
      ["旧環境撤去", "2027-03-15", "2027-03-31", ["sato"], "Backlog", "テスト"],
    ],
  ],
  [
    "【B】運用ドキュメント整備",
    "sato",
    "2026-12-01",
    "2026-12-25",
    "B級",
    [
      [
        "手順書テンプレート作成",
        "2026-12-01",
        "2026-12-05",
        ["sato"],
        "Done",
        "設計",
      ],
      [
        "既存手順書の移行",
        "2026-12-08",
        "2026-12-19",
        ["takahashi"],
        "In Progress",
        "実装",
      ],
      [
        "レビュー・公開",
        "2026-12-22",
        "2026-12-25",
        ["yamada"],
        "Todo",
        "テスト",
      ],
    ],
  ],
];
const rankOpt = (r) => r; // dropdown 值即选项文本
let seq = 0;
for (const [name, lead, start, end, r, children] of THEMES) {
  seq++;
  const parent = await makeTask(theme, {
    name,
    start,
    end,
    who: [lead],
    state: start <= "2026-12-15" ? "In Progress" : "Todo",
    prio: r === "A級" ? "high" : "medium",
    desc: `テーマの期限枠：${start} 〜 ${end}。子タスクはこの範囲内で調整する。`,
    labels: [
      ["テーマ", C.テーマ],
      [r === "A級" ? "A級" : "B級", r === "A級" ? C.A : C.B],
    ],
    fields: [T, { fieldId: rank.id, value: rankOpt(r) }],
    links: links("THEME", seq),
  });
  for (const [cn, cs, ce, who, state, k] of children) {
    seq++;
    await makeTask(theme, {
      name: cn,
      start: cs,
      end: ce,
      who,
      state,
      parent,
      fields: [T, workOf(W[k])],
      labels: [[k, C[k]]],
      links: links("THEME", seq, ["Jira"]),
    });
  }
}
console.log("テーマ ok");

// ----------------------------------------------------- 一時タスク
seq = 0;
const ADHOC = [
  [
    "問い合わせ：顧客A ログインできない",
    "2026-12-14",
    "2026-12-15",
    "sato",
    "In Progress",
    "urgent",
    "問い合わせ",
    "顧客A 情シス",
    true,
  ],
  [
    "障害調査：12/10 夜間バッチ遅延",
    "2026-12-11",
    "2026-12-16",
    "suzuki",
    "In Progress",
    "high",
    "障害調査",
    "監視アラート",
    false,
  ],
  [
    "問い合わせ：請求データ CSV 出力仕様",
    "2026-12-15",
    "2026-12-17",
    "takahashi",
    "Todo",
    "medium",
    "問い合わせ",
    "経理部",
    false,
  ],
  [
    "問い合わせ：権限申請の手順確認",
    "2026-12-09",
    "2026-12-10",
    "sato",
    "Done",
    "low",
    "問い合わせ",
    "営業部",
    false,
  ],
];
for (const [name, s, e, who, state, prio, k, src, urgent] of ADHOC) {
  seq++;
  await makeTask(adhoc, {
    name,
    start: s,
    end: e,
    who: [who],
    state,
    prio,
    labels: [
      ["一時タスク", C.一時タスク],
      [k, C[k]],
      ...(urgent ? [["緊急", C.緊急]] : []),
    ],
    fields: [
      A,
      { fieldId: adhocKind.id, value: k },
      { fieldId: from.id, value: src },
    ],
    links: links("ADHOC", seq, ["Jira", "Confluence"]),
  });
}
seq++;
const inc = await makeTask(adhoc, {
  name: "障害調査：API 503 断続発生",
  start: "2026-12-16",
  end: "2026-12-24",
  who: ["suzuki"],
  state: "Todo",
  prio: "urgent",
  desc: "12/13 夜から API で 503 が断続的に発生。調査期限は 12/24。",
  labels: [
    ["一時タスク", C.一時タスク],
    ["障害調査", C.障害調査],
    ["緊急", C.緊急],
  ],
  fields: [
    A,
    { fieldId: adhocKind.id, value: "障害調査" },
    { fieldId: from.id, value: "監視アラート" },
  ],
  links: links("ADHOC", seq),
});
for (const [name, s, e, who, state, w] of [
  [
    "ログ収集・タイムライン整理",
    "2026-12-16",
    "2026-12-17",
    "takahashi",
    "Todo",
    "調査",
  ],
  ["原因特定", "2026-12-18", "2026-12-22", "suzuki", "Backlog", "調査"],
  ["再発防止策の報告", "2026-12-23", "2026-12-24", "suzuki", "Backlog", "準備"],
]) {
  await makeTask(adhoc, {
    name,
    start: s,
    end: e,
    who: [who],
    state,
    parent: inc,
    fields: [A, workOf(w)],
    labels: [["障害調査", C.障害調査]],
  });
}
console.log("一時タスク ok");
console.log("done");
