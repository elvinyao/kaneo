import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { authFile, CACHE, NOW } from "./env.js";
import { Kaneo, type Project } from "./kaneo.js";

// A usage video of the Sprint gantt with Chinese captions, recorded on the
// demo data that dev/seed_demo.mjs creates (project 業務計画). Run it with
//   dev/integration.sh --config demo.config.ts
// It writes .cache/sprint-gantt-demo/: the video, its captions as WebVTT,
// and a still per caption.
const OUT = resolve(CACHE, "../sprint-gantt-demo");
const SIZE = { width: 1440, height: 900 };

// Drawn into every page: the caption bar, and a pointer, since recordings
// show no mouse.
function overlay() {
  const install = () => {
    if (document.getElementById("demo-caption")) return;
    const style = document.createElement("style");
    style.textContent = `
      #demo-caption { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%);
        z-index: 2147483647; max-width: 78%; padding: 10px 22px; border-radius: 10px;
        background: rgb(0 0 0 / 0.78); color: #fff; font: 600 24px/1.45 "Noto Sans CJK SC",
        "WenQuanYi Zen Hei", sans-serif; text-align: center; pointer-events: none;
        box-shadow: 0 4px 18px rgb(0 0 0 / 0.35); }
      #demo-caption:empty { display: none; }
      #demo-pointer { position: fixed; left: 0; top: 0; z-index: 2147483646; width: 22px;
        height: 22px; margin: -3px 0 0 -3px; pointer-events: none; transition: transform 80ms; }
      #demo-pointer::after { content: ""; position: absolute; left: -11px; top: -11px;
        width: 28px; height: 28px; border-radius: 50%; background: rgb(250 204 21 / 0.45);
        transform: scale(0); transition: transform 120ms; }
      #demo-pointer.down::after { transform: scale(1); }`;
    document.head.append(style);
    const caption = document.createElement("div");
    caption.id = "demo-caption";
    const pointer = document.createElement("div");
    pointer.id = "demo-pointer";
    pointer.innerHTML =
      '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13 19.4 L10.2 13 L16 13 Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.append(caption, pointer);
    const at = (e: MouseEvent) => {
      pointer.style.left = `${e.clientX}px`;
      pointer.style.top = `${e.clientY}px`;
    };
    window.addEventListener("mousemove", at, true);
    window.addEventListener("pointermove", at, true);
    window.addEventListener(
      "mousedown",
      () => pointer.classList.add("down"),
      true,
    );
    window.addEventListener(
      "mouseup",
      () => pointer.classList.remove("down"),
      true,
    );
  };
  if (document.body) install();
  else document.addEventListener("DOMContentLoaded", install);
}

type Cue = { start: number; end: number; text: string };

// Says each step in the caption bar and moves the mouse like a person.
class Director {
  readonly cues: Cue[] = [];
  private readonly t0 = Date.now();
  private shot = 0;

  constructor(readonly page: Page) {}

  private now() {
    return (Date.now() - this.t0) / 1000;
  }

  async say(text: string, ms = 3800) {
    this.endCue();
    this.cues.push({ start: this.now(), end: -1, text });
    await this.page.evaluate((t) => {
      const el = document.getElementById("demo-caption");
      if (el) el.textContent = t;
    }, text);
    await this.page.waitForTimeout(400);
    this.shot += 1;
    await this.page.screenshot({
      path: resolve(OUT, "shots", `${String(this.shot).padStart(2, "0")}.png`),
    });
    await this.page.waitForTimeout(Math.max(ms - 400, 0));
  }

  endCue() {
    const last = this.cues.at(-1);
    if (last && last.end < 0) last.end = this.now();
  }

  async pause(ms: number) {
    await this.page.waitForTimeout(ms);
  }

  async center(target: Locator) {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error("not drawn");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  }

  async moveTo(x: number, y: number, steps = 22) {
    await this.page.mouse.move(x, y, { steps });
  }

  async hover(target: Locator, ms = 600) {
    const { x, y } = await this.center(target);
    await this.moveTo(x, y);
    await this.pause(ms);
  }

  async click(target: Locator, at?: { x: number; y: number }) {
    const c = await this.center(target);
    const x = at ? c.box.x + at.x : c.x;
    const y = at ? c.box.y + at.y : c.y;
    await this.moveTo(x, y);
    await this.pause(250);
    await this.page.mouse.down();
    await this.pause(90);
    await this.page.mouse.up();
    await this.pause(450);
  }

  async type(text: string) {
    await this.page.keyboard.type(text, { delay: 70 });
  }

  // Presses at (x, y), moves by (dx, dy) and holds a moment before letting
  // go, so the highlight shows.
  async drag(
    x: number,
    y: number,
    dx: number,
    dy: number,
    { steps = 30, hold = 700 } = {},
  ) {
    await this.moveTo(x, y);
    await this.pause(250);
    await this.page.mouse.down();
    await this.moveTo(x + dx, y + dy, steps);
    await this.pause(hold);
    await this.page.mouse.up();
    await this.pause(700);
  }

  vtt() {
    const stamp = (s: number) => {
      const ms = Math.round(s * 1000);
      const h = Math.floor(ms / 3_600_000);
      const m = Math.floor(ms / 60_000) % 60;
      const sec = Math.floor(ms / 1000) % 60;
      const pad = (n: number, w = 2) => String(n).padStart(w, "0");
      return `${pad(h)}:${pad(m)}:${pad(sec)}.${pad(ms % 1000, 3)}`;
    };
    return `WEBVTT\n\n${this.cues
      .map(
        (c, i) =>
          `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`,
      )
      .join("\n")}`;
  }
}

test("Sprint gantt usage video", async ({ browser }) => {
  await mkdir(resolve(OUT, "shots"), { recursive: true });
  const kaneo = await Kaneo.as("owner");

  // The seeded project, with one Sprint holding the work of December.
  const list = await kaneo.call(
    "GET",
    `project?workspaceId=${kaneo.workspaceId}`,
  );
  const projects: { id: string; name: string }[] = Array.isArray(list)
    ? list
    : list.projects;
  const found = projects.find((p) => p.name === "業務計画");
  if (!found) throw new Error("run dev/seed_demo.mjs first");
  const cols = await kaneo.call("GET", `column/${found.id}`);
  const columns: { slug: string }[] = Array.isArray(cols) ? cols : cols.columns;
  const project: Project = {
    id: found.id,
    columns: columns.map((c) => c.slug),
  };
  const ids = new Map(
    (await kaneo.tasks(project)).map((t) => [t.title, t.id] as const),
  );
  const id = (title: string) => {
    const value = ids.get(title);
    if (!value) throw new Error(`no task ${title}`);
    return value;
  };
  await kaneo.sprint(project, "12月スプリント", "2026-11-30", "2027-01-29", [
    id("【B】運用ドキュメント整備"),
    id("【A】認証基盤刷新"),
    id("問い合わせ：権限申請の手順確認"),
    id("障害調査：12/10 夜間バッチ遅延"),
    id("問い合わせ：顧客A ログインできない"),
    id("問い合わせ：請求データ CSV 出力仕様"),
    id("障害調査：API 503 断続発生"),
  ]);

  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: "en-US",
    timezoneId: "Asia/Tokyo",
    viewport: SIZE,
    storageState: authFile("owner"),
    recordVideo: { dir: resolve(OUT, "raw"), size: SIZE },
  });
  await context.addInitScript(overlay);
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  const d = new Director(page);
  await page.goto(
    `/dashboard/workspace/${kaneo.workspaceId}/project/${project.id}/plugin/sprint-gantt/sprint-gantt`,
  );
  await expect(page.locator(".ksg-timeline")).toBeVisible();
  await d.moveTo(720, 450, 1);
  const bar = (title: string) =>
    page.locator(`[data-hit=bar][data-id="${id(title)}"]`);
  const box = (title: string) =>
    page.locator(`[data-hit=box][data-id="${id(title)}"]`);
  const head = (title: string) =>
    page
      .locator(".ksg-left-item", { hasText: title })
      .locator(".ksg-left-head")
      .first();
  const grip = (title: string) =>
    page.getByRole("button", { name: `Move ${title}`, exact: true });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });

  // 1. What is on screen.
  await d.say("Sprint 甘特：在 Kaneo 的项目里，按 Sprint 排计划、看进度", 4500);
  await d.hover(page.locator(".ksg-left").getByText("12月スプリント").first());
  await d.say("大框是 Sprint；Sprint 外的 task 排在分隔线下面");
  await d.hover(head("【A】認証基盤刷新"));
  await d.say("左栏每个テーマ / 一時タスク 一行：名称、负责人、工数（工作日）");
  await d.hover(box("【A】認証基盤刷新"), 300);
  await d.say("有子 task 的画成框，子 task 按层排在框里");
  await d.hover(page.locator(".ksg-legend").first(), 300);
  await d.say("颜色表示「作業」，条形左边的粗线是负责人；红线是今天", 4200);

  // 2. Scales.
  await d.say("刻度可以切换：日 / 週 / 月 / 四半期", 1500);
  const scale = page.getByRole("group", { name: "Scale", exact: true });
  await d.click(scale.getByRole("button", { name: "Month" }));
  await d.pause(1200);
  await d.click(scale.getByRole("button", { name: "Day" }));
  await d.pause(800);
  await d.say("日视图默认隐藏周末和假日，每一列就是一个工作日", 3500);

  // 3. Dragging dates.
  const batch = "障害調査：12/10 夜間バッチ遅延";
  {
    const { x, y } = await d.center(bar(batch));
    await d.say("左右拖动条形就能改日期，工作日数不变", 2000);
    await d.drag(x, y, 2 * 28, 0);
    await d.say("往后挪了两个工作日；Kaneo 里的开始日和截止日同时改好", 3600);
  }
  {
    const end = page.locator(
      `[data-hit=handle][data-id="${id(batch)}"][data-mode=end]`,
    );
    const { x, y } = await d.center(end);
    await d.say(
      "选中后两端出现把手，拖一端只改开始日或截止日，工数跟着变",
      2000,
    );
    await d.drag(x, y, 2 * 28, 0);
    await d.pause(1200);
  }
  {
    const { x, y } = await d.center(bar("既存手順書の移行"));
    await d.say(
      "拖过头也没关系：贴着挡住它的地方停下（这里是同一层的下一个 task），父框会高亮",
      2200,
    );
    await d.drag(x, y, 20 * 28, 0, { steps: 6, hold: 1800 });
    await d.pause(1000);
  }

  // 4. Rows and parents.
  await d.click(scale.getByRole("button", { name: "Week" }));
  await d.pause(600);
  {
    const from = await d.center(grip("問い合わせ：請求データ CSV 出力仕様"));
    const to = await d.center(head("問い合わせ：顧客A ログインできない"));
    await d.say("拖左边的把手调整行的顺序，要落下的位置会高亮", 1800);
    await d.drag(from.x, from.y, 0, to.box.y + 3 - from.y, { hold: 1200 });
    await d.pause(600);
  }
  {
    const from = await d.center(grip("問い合わせ：権限申請の手順確認"));
    const to = await d.center(head("【B】運用ドキュメント整備"));
    await d.say("拖到另一个 task 那一行的中间，就变成它的子 task", 1800);
    await d.drag(from.x, from.y, to.x - from.x, to.y - from.y, { hold: 1200 });
    await d.pause(900);
  }

  // 5. Quick add.
  await d.click(box("【A】認証基盤刷新"), { x: 30, y: 8 });
  await d.say(
    "上方是快速新增条：选中一个 task，「放在哪」会自动变成它的子 task",
    4200,
  );
  const form = page.getByRole("form", { name: "New task" });
  await d.click(form.getByLabel("Task name"));
  await d.type("セキュリティレビュー");
  await d.click(form.getByLabel("Working days"));
  await page.keyboard.press("ControlOrMeta+a");
  await d.type("4");
  await d.say("填名称和工数，回车或点 Add 就建好了", 2200);
  await page.keyboard.press("Enter");
  await expect(form.getByLabel("Task name")).toHaveValue("");
  await d.pause(1200);
  await d.say("新 task 从今天开始，放进父框里第一个放得下的层", 3500);
  await d.click(form.getByRole("button", { name: "Put in" }));
  await d.type("監視");
  await d.say("「放在哪」可以搜索，按 Sprint 分组；Esc 关闭", 3200);
  await page.keyboard.press("Escape");
  await d.pause(500);

  // 6. Archive and undo.
  const created = (await kaneo.tasks(project)).find(
    (t) => t.title === "セキュリティレビュー",
  );
  if (!created) throw new Error("the new task was not created");
  ids.set(created.title, created.id);
  await d.click(bar("セキュリティレビュー"));
  await d.click(button("Archive selected"));
  await d.say(
    "不要的 task 可以归档：第二次点击才执行，按钮上写着 task 名",
    3000,
  );
  await d.click(button("Archive “セキュリティレビュー”"));
  await expect(button("Undo")).toBeVisible();
  await d.say(
    "归档不是删除：从看板上消失，评论和附件都还在，点「Undo」就放回来",
    4200,
  );
  await d.click(button("Undo"));
  await expect(bar("セキュリティレビュー")).toBeVisible();
  await d.pause(800);

  // 7. The name column.
  {
    const edge = page.getByRole("separator", {
      name: "Resize the name column",
    });
    const { x, y } = await d.center(edge);
    await d.say("拖左栏的右边缘可以调宽；鼠标停在名称上会显示全名和日期", 1800);
    await d.drag(x, y + 200, 120, 0, { steps: 20, hold: 300 });
    await d.hover(
      head("障害調査：12/10 夜間バッチ遅延").getByRole("button").last(),
      1800,
    );
  }

  // 8. History and versions.
  await d.click(button("History"));
  const history = page.getByRole("dialog", { name: "History", exact: true });
  await expect(history).toBeVisible();
  await d.say("历史：谁在什么时候改了什么。一分钟内连续的修改合成一条", 3800);
  await d.hover(history.getByRole("listitem").first(), 300);
  await d.say("每条都可以单独恢复：放回原来的日期、位置或父 task", 3800);
  await d.click(history.getByLabel("Version name"));
  await d.type("週次レビュー");
  await d.click(history.getByRole("button", { name: "Save", exact: true }));
  await d.say("也可以给当前的计划存一个版本，以后回头对比", 3200);
  await d.click(history.getByRole("button", { name: "Close", exact: true }));

  {
    const { x, y } = await d.center(bar("方式設計"));
    await d.drag(x, y, 3 * 10, 0);
  }
  await d.click(button("History"));
  await d.click(
    history
      .getByRole("region", { name: "Versions", exact: true })
      .getByRole("button", { name: /週次レビュー/ }),
  );
  await expect(page.locator(".ksg-past")).toBeVisible();
  await d.say("打开旧版本是只读的，和现在不一样的 task 会标出来", 4200);
  await d.click(button("Back to now"));
  await d.say("以上就是 Sprint 甘特 0.3.0 的基本用法", 3500);
  d.endCue();

  await context.close();
  const video = page.video();
  if (!video) throw new Error("no video");
  await video.saveAs(resolve(OUT, "sprint-gantt-demo.webm"));
  await writeFile(resolve(OUT, "sprint-gantt-demo.vtt"), d.vtt());
  await kaneo.dispose();
});
