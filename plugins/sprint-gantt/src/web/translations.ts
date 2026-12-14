import type { Translations } from "@kaneo/plugin-sdk/web";

const enUS = {
  view: { title: "Sprint gantt" },
  scale: { day: "Day", week: "Week", month: "Month", quarter: "Quarter" },
  toolbar: {
    hideOff: "Hide weekends and holidays",
    hideOffDayOnly: "Day view only",
    previous: "Previous",
    next: "Next",
    today: "Today",
    addSprint: "Add Sprint",
  },
  sprint: {
    namePrompt: "Sprint name",
    defaultName: "Sprint",
    none: "No Sprint",
    rename: "Rename",
    remove: "Delete",
    removeConfirm:
      "Delete Sprint “{{name}}”? Its tasks stay and move out of the Sprint.",
  },
  rows: { outsideSprints: "Not in any Sprint", today: "Today" },
  kind: { theme: "Theme", adhoc: "Ad hoc", other: "Task" },
  notice: {
    outOfBounds: "{{count}} task(s) fall outside their period box or Sprint",
    undated: "{{count}} task(s) without dates are not shown",
    clamped: "Stopped at the edge of the enclosing box",
    readOnly: "View only",
  },
  error: {
    load: "Could not load the gantt.",
    save: "Could not save the change. Try again.",
  },
};

const jaJP: typeof enUS = {
  view: { title: "スプリントガント" },
  scale: { day: "日", week: "週", month: "月", quarter: "四半期" },
  toolbar: {
    hideOff: "土日祝を隠す",
    hideOffDayOnly: "日表示のみ",
    previous: "前へ",
    next: "次へ",
    today: "今日",
    addSprint: "スプリント追加",
  },
  sprint: {
    namePrompt: "スプリント名",
    defaultName: "スプリント",
    none: "スプリントなし",
    rename: "名前変更",
    remove: "削除",
    removeConfirm:
      "スプリント「{{name}}」を削除しますか？タスクは残り、スプリント外に移ります。",
  },
  rows: { outsideSprints: "スプリント外", today: "今日" },
  kind: { theme: "テーマ", adhoc: "一時タスク", other: "タスク" },
  notice: {
    outOfBounds: "{{count}} 件が期限枠の外にあります",
    undated: "日付のない {{count}} 件は表示されていません",
    clamped: "外枠の端で止まりました",
    readOnly: "閲覧のみ",
  },
  error: {
    load: "ガントを読み込めませんでした。",
    save: "保存できませんでした。もう一度お試しください。",
  },
};

const zhCN: typeof enUS = {
  view: { title: "Sprint 甘特" },
  scale: { day: "日", week: "周", month: "月", quarter: "季度" },
  toolbar: {
    hideOff: "隐藏周末和假日",
    hideOffDayOnly: "仅日视图",
    previous: "上一页",
    next: "下一页",
    today: "今天",
    addSprint: "新建 Sprint",
  },
  sprint: {
    namePrompt: "Sprint 名称",
    defaultName: "Sprint",
    none: "不属于 Sprint",
    rename: "改名",
    remove: "删除",
    removeConfirm:
      "删除 Sprint「{{name}}」？其中的任务会保留，移到 Sprint 之外。",
  },
  rows: { outsideSprints: "不属于任何 Sprint", today: "今天" },
  kind: { theme: "テーマ", adhoc: "一時タスク", other: "任务" },
  notice: {
    outOfBounds: "{{count}} 个任务超出期限框",
    undated: "{{count}} 个没有日期的任务未显示",
    clamped: "已卡在外框边界",
    readOnly: "只读",
  },
  error: { load: "甘特图加载失败。", save: "保存失败，请重试。" },
};

export const translations: Translations = {
  "en-US": enUS,
  "ja-JP": jaJP,
  "zh-CN": zhCN,
};
