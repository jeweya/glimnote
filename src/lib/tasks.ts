import { parseFrontmatter, stripFrontmatter } from './markdown';
import { t } from './i18n';
import { pad, parseDateKey, dateKey } from './utils';
import { nextChinaWorkday } from './chinaWorkdays';

/** 四态：待整理（时间未定）/ 待办 / 跟进中 / 已完成，见 docs/11 4.5 */
export type TaskStatus = 'inbox' | 'todo' | 'doing' | 'done';
/** 未完成的三态；勾选完成时记进 prevStatus，取消完成时还原 */
export type OpenStatus = Exclude<TaskStatus, 'done'>;
export type TaskPriority = 'high' | 'normal' | 'low';

/** 到点提醒可以同时发到这些群机器人；Webhook 地址统一在设置里配置 */
export type TaskNotifyChannel = 'wecom' | 'feishu' | 'dingtalk';

export const TASK_NOTIFY_CHANNELS: TaskNotifyChannel[] = ['wecom', 'feishu', 'dingtalk'];

export const NOTIFY_CHANNEL_LABEL: Record<TaskNotifyChannel, string> = {
  wecom: '企业微信',
  feishu: '飞书',
  dingtalk: '钉钉',
};

/** 手改 frontmatter 可能写成字符串，统一收成去重的合法渠道列表 */
export function normalizeNotifyChannels(value: unknown): TaskNotifyChannel[] {
  const list = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.replace(/^\[|\]$/g, '').split(/[,，\s]+/)
      : [];
  const out: TaskNotifyChannel[] = [];
  for (const item of list) {
    const id = String(item).trim().toLowerCase();
    if ((TASK_NOTIFY_CHANNELS as string[]).includes(id) && !out.includes(id as TaskNotifyChannel)) {
      out.push(id as TaskNotifyChannel);
    }
  }
  return out;
}

export const OPEN_STATUSES: OpenStatus[] = ['inbox', 'todo', 'doing'];

/**
 * 循环频率；循环任务必须有截止日期，下一次由本文件里的算法推导。
 * workday = 每天循环 + 跳过节假日（界面上的「跳过节假日」开关），
 * 跳过周末与法定节假日，调休补班日照常提醒。
 */
export type TaskRepeat = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'workday';

/** 循环弹窗里的频率 tab；workday 不再单独占一格，由「每天 + 跳过节假日」表达 */
export const TASK_REPEATS: TaskRepeat[] = ['daily', 'weekly', 'monthly', 'yearly'];

export const REPEAT_LABEL: Record<TaskRepeat, string> = {
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
  yearly: '每年',
  workday: '工作日',
};

/** ISO：1=周一 … 7=周日，与保存进文件的口径一致 */
export const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
export const WEEKDAY_SHORT = ['一', '二', '三', '四', '五', '六', '日'];

/** 提前提醒的固定档位（分钟）；「自定义」另算 */
export const REMIND_BEFORE_PRESETS = [5, 15, 30, 60, 1440] as const;

export const STATUS_LABEL: Record<TaskStatus, string> = {
  inbox: '待整理',
  todo: '待办',
  doing: '跟进中',
  done: '已完成',
};

/** 不变量：待整理 = 时间未定，所以它永远没有截止日期 */
export function normalizeStatus(status: TaskStatus, due?: string): TaskStatus {
  if (status === 'done') return 'done';
  if (status === 'inbox') return due ? 'todo' : 'inbox';
  return status;
}

/**
 * 一条任务 = 一个 Markdown 文件：frontmatter 放结构化字段，正文是备注。
 * 与笔记无关，独立成库（docs/11 方案 C）。
 */
export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  due?: string;
  /** 具体到分钟的提醒时间 HH:mm；只有设了截止日期的待办才有 */
  dueTime?: string;
  priority: TaskPriority;
  /** 所属分类（工作 / 家庭 …）；空表示未分类。分类本身可增删改，见 lib/taskCategories */
  category?: string;
  /** 到点时额外发送到哪些群机器人；空表示只弹本地提醒 */
  notify?: TaskNotifyChannel[];
  /** 纳入每日云端推送摘要；本机到点提醒与群通知照常，云端只在早上多推一份汇总 */
  cloudPush?: boolean;
  /** 循环规则；缺省表示一次性任务 */
  repeat?: TaskRepeat;
  /** 每隔几个周期一次，默认 1（如每 2 周） */
  repeatEvery?: number;
  /** 周几重复，ISO 1=周一 … 7=周日；仅 weekly 使用 */
  repeatDays?: number[];
  /** 月内第几天，或当月最后一天；仅 monthly（yearly 也用它表示日）使用 */
  repeatDay?: number | 'last';
  /** 年内第几月；仅 yearly 使用 */
  repeatMonth?: number;
  /** 循环结束日期（含当天）；空表示永不结束 */
  repeatUntil?: string;
  /** 同一循环系列共享的 id，用于多端生成同一条下一次 */
  seriesId?: string;
  /** 提前提醒的分钟数，可多档；空表示只到点提醒 */
  remindBefore?: number[];
  /** 仅「跳过本次」写入；完成组里显示为已跳过 */
  skippedAt?: string;
  /**
   * 循环任务欠账汇总：这条任务从第一次错过起，一共漏了几次（含第一次）。
   * 只写在系列里最老的那条逾期任务上；完成或跳过它就算销账。
   */
  missedCount?: number;
  tags: string[];
  noteId?: string;
  noteTitle?: string;
  created: string;
  updated: string;
  doneAt?: string;
  /** 完成前处于哪一态；取消完成时按它还原 */
  prevStatus?: OpenStatus;
  deletedAt?: string;
  deletedFrom?: string;
  /** 备注正文（frontmatter 之后的内容） */
  notes: string;
  /** 运行时字段：仓库内相对路径，不写回文件 */
  path: string;
  size: number;
  /** 运行时字段：由冲突副本派生出来的 id */
  conflict?: boolean;
  /** 运行时字段：本版本不认识的 frontmatter 原文行，写回时原样保留 */
  extra?: string[];
}

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** 循环系列 id：和任务 id 同一套字符集，便于肉眼区分度与排序 */
export function newSeriesId() {
  return newTaskId();
}

/** 12 位 base36：前 8 位是时间前缀，后 4 位随机 */
export function newTaskId() {
  const time = Date.now().toString(36).padStart(8, '0').slice(-8);
  let rand = '';
  for (let i = 0; i < 4; i += 1) rand += ID_ALPHABET[Math.floor(Math.random() * 36)];
  return `${time}${rand}`;
}

export function taskDirOf(created: string) {
  const d = new Date(created);
  const date = Number.isNaN(d.getTime()) ? new Date() : d;
  return `tasks/${date.getFullYear()}/${pad(date.getMonth() + 1)}`;
}

/** 正常任务的路径可由 created + id 推导；冲突副本以运行时 path 为准 */
export function taskPathOf(created: string, id: string) {
  return `${taskDirOf(created)}/${id}.md`;
}

function cleanTitle(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

/** 兜底：正文第一行（去掉 Markdown 记号）当标题 */
function titleFromBody(body: string) {
  const line = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  if (!line) return '';
  return cleanTitle(line.replace(/^#{1,6}\s+/, '').replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, ''));
}

export function isTaskConflict(task: Task) {
  return Boolean(task.conflict) || /（冲突副本）|\(冲突副本/.test(task.path);
}

function normalizeRepeat(value: unknown): TaskRepeat | undefined {
  return value === 'daily' ||
    value === 'weekly' ||
    value === 'monthly' ||
    value === 'yearly' ||
    value === 'workday'
    ? value
    : undefined;
}

/** 间隔限制在 1–99，手改出 0 或负数时按 1 处理 */
export function normalizeRepeatEvery(value: unknown) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.min(99, Math.max(1, Math.round(n))) : 1;
}

export function normalizeRepeatDays(value: unknown): number[] {
  const list = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,，\s]+/)
      : [];
  const out: number[] = [];
  for (const item of list) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 1 && n <= 7 && !out.includes(n)) out.push(n);
  }
  return out.sort((a, b) => a - b);
}

export function normalizeRepeatDay(value: unknown): number | 'last' | undefined {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'last') return 'last';
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
}

export function normalizeRepeatMonth(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : undefined;
}

/** 提前提醒分钟数：去重、升序，最多 30 天 */
export function normalizeRemindBefore(value: unknown): number[] {
  const list = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,，\s]+/)
      : [];
  const out: number[] = [];
  for (const item of list) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 1 && n <= 30 * 24 * 60 && !out.includes(n)) out.push(n);
  }
  return out.sort((a, b) => a - b);
}

const KNOWN_TASK_KEYS = new Set([
  'id',
  'title',
  'status',
  'due',
  'dueTime',
  'priority',
  'category',
  'notify',
  'cloudPush',
  'tags',
  'noteId',
  'noteTitle',
  'created',
  'updated',
  'doneAt',
  'prevStatus',
  'deletedAt',
  'deletedFrom',
  'repeat',
  'repeatEvery',
  'repeatDays',
  'repeatDay',
  'repeatMonth',
  'repeatUntil',
  'seriesId',
  'remindBefore',
  'skippedAt',
  'missedCount',
]);

const TASK_FM_RE = /^﻿?---\r?\n([\s\S]*?)\r?\n---/;

/** 收集本版本不认识的 frontmatter 行，避免其他版本/工具写的字段被我们改写时丢掉 */
function extraFrontmatterLines(raw: string) {
  const m = raw.match(TASK_FM_RE);
  if (!m) return undefined;
  const out: string[] = [];
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    if (key && !KNOWN_TASK_KEYS.has(key) && line.trim()) out.push(line.trimEnd());
  }
  return out.length ? out : undefined;
}

/** 解析一个任务文件；缺字段时尽量兜底，不抛异常 */
export function parseTask(path: string, raw: string, fallbackTime = new Date().toISOString()): Task {
  const fm = parseFrontmatter(raw);
  const body = stripFrontmatter(raw);
  const fileName = (path.split('/').pop() || '').replace(/\.md$/, '');
  const id = typeof fm.id === 'string' && fm.id.trim() ? fm.id.trim() : fileName;
  const rawTitle = typeof fm.title === 'string' ? cleanTitle(fm.title) : '';
  const created = typeof fm.created === 'string' && fm.created ? fm.created : fallbackTime;
  const updated = typeof fm.updated === 'string' && fm.updated ? fm.updated : created;
  const due = typeof fm.due === 'string' && parseDateKey(fm.due) ? fm.due.slice(0, 10) : undefined;
  const rawTime = typeof fm.dueTime === 'string' ? fm.dueTime.trim() : '';
  // 日期被清掉或时间格式不对时，提醒时间也一并当作没有
  let dueTime = due && /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : undefined;
  const priority: TaskPriority =
    fm.priority === 'high' || fm.priority === 'low' || fm.priority === 'normal'
      ? (fm.priority as TaskPriority)
      : 'normal';
  // 手改过 / 旧版本的文件可能带未知状态：当作待办，不让它从列表里消失
  const rawStatus: TaskStatus =
    fm.status === 'inbox' || fm.status === 'todo' || fm.status === 'doing' || fm.status === 'done'
      ? (fm.status as TaskStatus)
      : 'todo';
  const prevStatus: OpenStatus | undefined =
    fm.prevStatus === 'inbox' || fm.prevStatus === 'todo' || fm.prevStatus === 'doing'
      ? (fm.prevStatus as OpenStatus)
      : undefined;
  const notify = normalizeNotifyChannels(fm.notify);
  const cloudPush = fm.cloudPush === true || fm.cloudPush === 'true';
  const repeat = normalizeRepeat(fm.repeat);
  // 全天循环任务默认 09:00 提醒；手写的旧文件也按这个口径显示与调度
  if (due && !dueTime && repeat) dueTime = '09:00';
  const repeatDays = normalizeRepeatDays(fm.repeatDays);
  const repeatDay = normalizeRepeatDay(fm.repeatDay);
  const repeatMonth = normalizeRepeatMonth(fm.repeatMonth);
  const remindBefore = normalizeRemindBefore(fm.remindBefore);
  return {
    id,
    title: rawTitle || titleFromBody(body),
    status: normalizeStatus(rawStatus, due),
    due,
    dueTime,
    priority,
    category:
      typeof fm.category === 'string' && fm.category.trim()
        ? fm.category
            .replace(/[\[\]\n\r]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 16)
        : undefined,
    notify: notify.length ? notify : undefined,
    cloudPush: cloudPush || undefined,
    ...(repeat
      ? {
          repeat,
          repeatEvery: normalizeRepeatEvery(fm.repeatEvery),
          repeatDays: repeat === 'weekly' && repeatDays.length ? repeatDays : undefined,
          repeatDay: repeat === 'monthly' || repeat === 'yearly' ? repeatDay : undefined,
          repeatMonth: repeat === 'yearly' ? repeatMonth : undefined,
          repeatUntil:
            typeof fm.repeatUntil === 'string' && parseDateKey(fm.repeatUntil)
              ? fm.repeatUntil.slice(0, 10)
              : undefined,
          // 手工写的循环文件可能没有 seriesId：用任务 id 兜底，保证多端推导一致
          seriesId:
            typeof fm.seriesId === 'string' && fm.seriesId.trim()
              ? fm.seriesId.trim().slice(0, 32)
              : id,
        }
      : {}),
    remindBefore: remindBefore.length ? remindBefore : undefined,
    skippedAt: typeof fm.skippedAt === 'string' && fm.skippedAt ? fm.skippedAt : undefined,
    missedCount:
      Number.isInteger(Number(fm.missedCount)) && Number(fm.missedCount) >= 1
        ? Number(fm.missedCount)
        : undefined,
    tags: Array.isArray(fm.tags) ? fm.tags.map((t) => String(t).trim()).filter(Boolean) : [],
    noteId: typeof fm.noteId === 'string' && fm.noteId ? fm.noteId : undefined,
    noteTitle: typeof fm.noteTitle === 'string' && fm.noteTitle ? fm.noteTitle : undefined,
    created,
    updated,
    doneAt: typeof fm.doneAt === 'string' && fm.doneAt ? fm.doneAt : undefined,
    prevStatus,
    deletedAt: typeof fm.deletedAt === 'string' && fm.deletedAt ? fm.deletedAt : undefined,
    deletedFrom: typeof fm.deletedFrom === 'string' && fm.deletedFrom ? fm.deletedFrom : undefined,
    notes: body.replace(/^\n+/, ''),
    path,
    size: raw.length,
    conflict: /（冲突副本）|\(冲突副本/.test(fileName) || undefined,
    extra: extraFrontmatterLines(raw),
  };
}

/** 序列化为任务文件；字段顺序固定，diff 才好读 */
export function buildTaskFile(task: Task) {
  const meta: string[] = [
    '---',
    `id: ${task.id}`,
    `title: ${cleanTitle(task.title).replace(/\n/g, ' ')}`,
    `status: ${task.status}`,
  ];
  if (task.due) meta.push(`due: ${task.due}`);
  if (task.due && task.dueTime) meta.push(`dueTime: ${task.dueTime}`);
  meta.push(`priority: ${task.priority}`);
  // 分类放在标签前：粗分在前、细分在后，读 frontmatter 时顺序也符合直觉
  if (task.category) meta.push(`category: ${cleanTitle(task.category).slice(0, 16)}`);
  if (task.notify?.length) meta.push(`notify: [${task.notify.join(', ')}]`);
  if (task.cloudPush) meta.push('cloudPush: true');
  if (task.repeat) {
    meta.push(`repeat: ${task.repeat}`);
    if ((task.repeatEvery ?? 1) > 1) meta.push(`repeatEvery: ${task.repeatEvery}`);
    if (task.repeat === 'weekly' && task.repeatDays?.length) {
      meta.push(`repeatDays: ${task.repeatDays.join(',')}`);
    }
    if ((task.repeat === 'monthly' || task.repeat === 'yearly') && task.repeatDay !== undefined) {
      meta.push(`repeatDay: ${task.repeatDay}`);
    }
    if (task.repeat === 'yearly' && task.repeatMonth) meta.push(`repeatMonth: ${task.repeatMonth}`);
    if (task.repeatUntil) meta.push(`repeatUntil: ${task.repeatUntil}`);
    if (task.seriesId) meta.push(`seriesId: ${task.seriesId}`);
  }
  if (task.remindBefore?.length) meta.push(`remindBefore: ${task.remindBefore.join(',')}`);
  if (task.skippedAt) meta.push(`skippedAt: ${task.skippedAt}`);
  // 1 也要写：否则下次打开会把「下一次」漏掉的次数重复算进欠账
  if (task.missedCount && task.missedCount >= 1) meta.push(`missedCount: ${task.missedCount}`);
  if (task.tags.length) meta.push(`tags: [${task.tags.map((t) => t.replace(/[,\]]/g, ' ')).join(', ')}]`);
  if (task.noteId) meta.push(`noteId: ${task.noteId}`);
  if (task.noteTitle) meta.push(`noteTitle: ${cleanTitle(task.noteTitle).replace(/\n/g, ' ')}`);
  meta.push(`created: ${task.created}`, `updated: ${task.updated}`);
  if (task.doneAt) meta.push(`doneAt: ${task.doneAt}`);
  if (task.status === 'done' && task.prevStatus) meta.push(`prevStatus: ${task.prevStatus}`);
  if (task.deletedAt) meta.push(`deletedAt: ${task.deletedAt}`);
  if (task.deletedFrom) meta.push(`deletedFrom: ${task.deletedFrom}`);
  // 未知字段原样保留，避免别的版本或手工加的自定义字段被这次保存吃掉
  for (const line of task.extra || []) {
    const key = line.slice(0, line.indexOf(':')).trim();
    if (key && !KNOWN_TASK_KEYS.has(key)) meta.push(line);
  }
  meta.push('---', '');
  return meta.join('\n') + task.notes.replace(/^\n+/, '');
}

export function newTask(title = ''): Task {
  const now = new Date().toISOString();
  const id = newTaskId();
  return {
    id,
    title: cleanTitle(title),
    status: 'inbox',
    priority: 'normal',
    tags: [],
    created: now,
    updated: now,
    notes: '',
    path: taskPathOf(now, id),
    size: 0,
  };
}

/* ---------- 循环任务：日期推导 ---------- */

const DAY_MS = 86400000;

function weekdayIso(d: Date) {
  return ((d.getDay() + 6) % 7) + 1;
}

function mondayOf(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - (weekdayIso(x) - 1));
  return x;
}

function addDaysKey(key: string, days: number) {
  const d = parseDateKey(key);
  if (!d) return key;
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

function daysInMonth(year: number, month0: number) {
  return new Date(year, month0 + 1, 0).getDate();
}

function makeDateKey(year: number, month0: number, day: number) {
  return dateKey(new Date(year, month0, Math.min(day, daysInMonth(year, month0))));
}

/** 从 cursor 往后走一个周期；weekly 的「每 N 周」始终以原始截止日所在周为锚点，避免多次推进后漂移 */
function stepRepeat(task: Task, cursorKey: string, anchorKey: string, every: number): string | null {
  if (task.repeat === 'daily') return addDaysKey(cursorKey, every);

  // 法定工作日：跳过周末与节假日，调休补班日照常
  if (task.repeat === 'workday') return nextChinaWorkday(cursorKey);

  if (task.repeat === 'weekly') {
    const cursor = parseDateKey(cursorKey);
    const anchor = parseDateKey(anchorKey);
    if (!cursor || !anchor) return null;
    const days = task.repeatDays?.length ? task.repeatDays : [weekdayIso(anchor)];
    const anchorMonday = mondayOf(anchor);
    // 最多找 4 个周期，足够覆盖「一周只选一天 + 间隔较大」的情况
    for (let i = 1; i <= 7 * every * 4 + 21; i += 1) {
      const key = addDaysKey(cursorKey, i);
      const d = parseDateKey(key);
      if (!d || !days.includes(weekdayIso(d))) continue;
      if (every > 1) {
        const weeks = Math.round((mondayOf(d).getTime() - anchorMonday.getTime()) / DAY_MS / 7);
        if (weeks % every !== 0) continue;
      }
      return key;
    }
    return null;
  }

  if (task.repeat === 'monthly') {
    const cursor = parseDateKey(cursorKey);
    const anchor = parseDateKey(anchorKey);
    if (!cursor || !anchor) return null;
    const target = task.repeatDay ?? anchor.getDate();
    for (let i = 1; i <= 240; i += 1) {
      const base = new Date(cursor.getFullYear(), cursor.getMonth() + every * i, 1);
      const day = target === 'last' ? daysInMonth(base.getFullYear(), base.getMonth()) : target;
      const key = makeDateKey(base.getFullYear(), base.getMonth(), day);
      if (key > cursorKey) return key;
    }
    return null;
  }

  if (task.repeat === 'yearly') {
    const cursor = parseDateKey(cursorKey);
    const anchor = parseDateKey(anchorKey);
    if (!cursor || !anchor) return null;
    const month0 = (task.repeatMonth ?? anchor.getMonth() + 1) - 1;
    const target = task.repeatDay ?? anchor.getDate();
    for (let i = 1; i <= 200; i += 1) {
      const year = cursor.getFullYear() + every * i;
      const day = target === 'last' ? daysInMonth(year, month0) : target;
      const key = makeDateKey(year, month0, day);
      if (key > cursorKey) return key;
    }
    return null;
  }

  return null;
}

/**
 * 下一次截止日：严格晚于当前这次，且不早于今天（逾期很久的任务完成后直接跳到未来）。
 * repeatUntil 之后不再生成，返回 null。
 */
export function nextRepeatDate(task: Task, fromKey = task.due, today = new Date()): string | null {
  if (!task.repeat || !fromKey) return null;
  if (!parseDateKey(fromKey)) return null;
  const every = normalizeRepeatEvery(task.repeatEvery);
  const todayKey = dateKey(today);
  let cursor = fromKey;
  for (let guard = 0; guard < 10000; guard += 1) {
    const next = stepRepeat(task, cursor, fromKey, every);
    if (!next) return null;
    if (task.repeatUntil && next > task.repeatUntil) return null;
    cursor = next;
    if (cursor >= todayKey) return cursor;
  }
  return cursor;
}

const WEEKDAY_PREFIX = ['', '一', '二', '三', '四', '五', '六', '日'];

/** 「每周一、三、五」「每月 15 日」「每年 3 月 10 日」 */
export function repeatSummary(task: Task): string {
  if (!task.repeat) return '';
  const every = normalizeRepeatEvery(task.repeatEvery);

  if (task.repeat === 'daily') {
    return every > 1 ? `每 ${every} 天` : '每天';
  }

  if (task.repeat === 'workday') return '每个工作日';

  if (task.repeat === 'weekly') {
    const dueDate = task.due ? parseDateKey(task.due) : null;
    const days = task.repeatDays?.length
      ? task.repeatDays
      : dueDate
        ? [weekdayIso(dueDate)]
        : [];
    if (!days.length) return every > 1 ? `每 ${every} 周` : '每周';
    if (every > 1) return `每 ${every} 周的${days.map((d) => WEEKDAY_NAMES[d - 1]).join('、')}`;
    return `每周${days.map((d) => WEEKDAY_PREFIX[d]).join('、')}`;
  }

  if (task.repeat === 'monthly') {
    const dueDate = task.due ? parseDateKey(task.due) : null;
    const day = task.repeatDay ?? dueDate?.getDate();
    const dayText = day === 'last' ? '最后一天' : day ? `${day} 日` : '';
    if (every > 1) return `每 ${every} 月的${dayText}`;
    if (day === 'last') return '每月最后一天';
    return dayText ? `每月 ${dayText}` : '每月';
  }

  const dueDate = task.due ? parseDateKey(task.due) : null;
  const month = task.repeatMonth ?? (dueDate ? dueDate.getMonth() + 1 : 1);
  const day = task.repeatDay ?? (dueDate ? dueDate.getDate() : 1);
  const dayText = day === 'last' ? '最后一天' : `${day} 日`;
  const body = `${month} 月 ${dayText}`;
  return every > 1 ? `每 ${every} 年的 ${body}` : `每年 ${body}`;
}

/** 12 位 base36 的确定性 id：系列 + 下一次日期相同，多端就会落到同一个文件 */
function stableId(input: string) {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b);
  }
  const n = (BigInt(a >>> 0) << 32n) | BigInt(b >>> 0);
  return n.toString(36).padStart(12, '0').slice(-12);
}

/**
 * 由完成的那次派生下一次：保留规则、分类、标签与备注，换日期、换 id。
 * seriesId 缺省时用当前 id 兜底，保证同一文件在不同设备推导出同一个系列。
 */
export function buildNextRepeatTask(task: Task, nextDue: string): Task {
  const now = new Date().toISOString();
  const seriesId = task.seriesId || task.id;
  const id = stableId(`${seriesId}:${nextDue}`);
  return {
    ...task,
    id,
    status: 'todo',
    due: nextDue,
    dueTime: task.dueTime || '09:00',
    seriesId,
    created: now,
    updated: now,
    doneAt: undefined,
    prevStatus: undefined,
    skippedAt: undefined,
    // 欠账次数只属于被冻结的那条，新的下一次不能继承
    missedCount: undefined,
    deletedAt: undefined,
    deletedFrom: undefined,
    conflict: undefined,
    extra: undefined,
    path: taskPathOf(now, id),
    size: 0,
  };
}

/** 从 fromKey（含）数到今天之前，一共漏了几次；规则结束或找不到下一次就停 */
function countMissedOccurrences(task: Task, fromKey: string, todayKey: string): number {
  if (!task.repeat || !parseDateKey(fromKey)) return 0;
  const every = normalizeRepeatEvery(task.repeatEvery);
  let cursor = fromKey;
  let count = 0;
  for (let guard = 0; guard < 10000; guard += 1) {
    if (cursor >= todayKey) break;
    count += 1;
    const next = stepRepeat(task, cursor, fromKey, every);
    if (!next) break;
    if (task.repeatUntil && next > task.repeatUntil) break;
    cursor = next;
  }
  return count;
}

export interface RepeatRolloverPlan {
  /** 需要写回的任务：欠账标记、下一次顺延 */
  updates: Task[];
  /** 需要新建的下一次任务（系列里还没有未来任务时） */
  creates: Task[];
}

/**
 * 循环任务逾期整理（「欠账 1 条 + 下一次」）：
 * - 系列里最老的那条逾期任务冻结成欠账，记下总共错过几次，不再自动往后滚；
 * - 其余逾期任务（通常是「下一次」那条）顺延到未来最近一次，漏掉的次数累加进欠账；
 * - 系列里没有未来任务时补一条，保证到点提醒不断；
 * - 每条系列最多两条未完成任务，不会越积越多。
 *
 * 只动还开着的循环任务；已完成 / 已跳过、冲突副本、规则已到期的不碰。
 */
export function planRepeatRollover(tasks: Task[], now = new Date()): RepeatRolloverPlan {
  const todayKey = dateKey(now);
  const nowIso = now.toISOString();
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    // 冲突副本留给用户处理：它的 id 是为列表去重临时改过的，自动回写会把文件写坏
    if (!isOpenTask(task) || task.conflict || !task.repeat || !task.due) continue;
    const series = task.seriesId || task.id;
    const list = groups.get(series);
    if (list) list.push(task);
    else groups.set(series, [task]);
  }

  const updates: Task[] = [];
  const creates: Task[] = [];
  const knownIds = new Set(tasks.map((t) => t.id));

  for (const series of groups.keys()) {
    const list = groups.get(series)!;
    const overdue = list
      .filter((t) => t.due! < todayKey)
      .sort((a, b) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : 0));
    if (!overdue.length) continue;

    // 已经记过数的欠账保持不变；否则把最老的那条逾期任务定为欠账
    const rep = overdue.find((t) => (t.missedCount ?? 0) >= 1) || overdue[0];
    let missed = rep.missedCount ?? countMissedOccurrences(rep, rep.due!, todayKey);
    if (missed < 1) missed = 1;

    // 其余逾期任务顺延到未来；它们漏掉的次数累加到欠账上
    for (const task of overdue) {
      if (task.id === rep.id) continue;
      missed += Math.max(1, countMissedOccurrences(task, task.due!, todayKey));
      const nextDue = nextRepeatDate(task, task.due, now);
      if (nextDue && nextDue !== task.due) {
        updates.push({
          ...task,
          due: nextDue,
          dueTime: task.dueTime || '09:00',
          updated: nowIso,
        });
      }
    }

    // 次数没变就不写盘：提醒轮询 20 秒一次，别把文件反复改写
    if ((rep.missedCount ?? 0) !== missed) {
      updates.push({ ...rep, missedCount: missed, updated: nowIso });
    }

    // 系列里没有任何未来任务：补一条，下一次提醒才接得上
    const hasFuture =
      list.some((t) => t.due! >= todayKey) ||
      updates.some((t) => (t.seriesId || t.id) === series && t.id !== rep.id && t.due! >= todayKey);
    if (!hasFuture) {
      const nextDue = nextRepeatDate(rep, rep.due, now);
      if (nextDue) {
        const next = buildNextRepeatTask(rep, nextDue);
        if (!knownIds.has(next.id)) {
          knownIds.add(next.id);
          creates.push(next);
        }
      }
    }
  }

  return { updates, creates };
}

/** 同系列是否已经有一条更靠后的未完成任务：欠账完成时不需要再生成下一次 */
export function hasLaterOpenRepeat(tasks: Task[], task: Task): boolean {
  if (!task.repeat || !task.due) return false;
  const series = task.seriesId || task.id;
  return tasks.some(
    (t) =>
      t.id !== task.id &&
      isOpenTask(t) &&
      !t.conflict &&
      (t.seriesId || t.id) === series &&
      !!t.due &&
      t.due > task.due!,
  );
}

/** 「11 月 18 日（周二）」 */
export function shortDateWithWeekday(key: string) {
  const d = parseDateKey(key);
  if (!d) return key;
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEKDAY_NAMES[weekdayIso(d) - 1]}）`;
}

/** 「15 分钟」「1 小时」「1 天」 */
export function remindBeforeLabel(minutes: number) {
  if (minutes % 1440 === 0) return `${minutes / 1440} 天`;
  if (minutes % 60 === 0) return `${minutes / 60} 小时`;
  return `${minutes} 分钟`;
}

/**
 * 把一次改动落到任务上，同时维持「待整理 = 时间未定」这条不变量：
 * 设为待整理 → 清空日期并提示；在待整理上定日期 → 自动升为待办。
 */
export function applyTaskPatch(task: Task, patch: Partial<Task>): { next: Task; notice?: string } {
  let next: Task = { ...task, ...patch };
  let notice: string | undefined;
  if (patch.status === 'inbox') {
    if (next.due) {
      // 日期没了，提醒时间也不能留着，否则会变成一条永远不响的提醒
      next = { ...next, due: undefined, dueTime: undefined };
      notice = '待整理不设截止日期，已清空日期';
    }
  } else if (patch.due && next.status === 'inbox') {
    next = { ...next, status: 'todo' };
  }
  if ('due' in patch && !patch.due && next.dueTime) {
    next = { ...next, dueTime: undefined };
  }
  return { next, notice };
}

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 };

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: '高',
  normal: '普通',
  low: '低',
};

export function taskTitle(task: Task) {
  return task.title || t('未命名待办');
}

export function todayStart(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function dayDiff(due: string, now = new Date()) {
  const d = parseDateKey(due);
  if (!d) return NaN;
  return Math.round((d.getTime() - todayStart(now).getTime()) / 86400000);
}

/** 「已过期 3 天 / 今天 / 明天 / 周五 / 11-12 / 2027-01-05」 */
export function dueLabel(due: string, now = new Date()) {
  const diff = dayDiff(due, now);
  if (!Number.isFinite(diff)) return '';
  if (diff < 0) return t('已过期 {n} 天', { n: -diff });
  if (diff === 0) return t('今天');
  if (diff === 1) return t('明天');
  const d = parseDateKey(due)!;
  const weekEnd = new Date(todayStart(now));
  // 周一为一周起点：距离本周日还有几天
  const toSunday = (7 - ((now.getDay() + 6) % 7) - 1 + 7) % 7;
  weekEnd.setDate(weekEnd.getDate() + toSunday);
  if (d.getTime() <= weekEnd.getTime()) {
    return t(['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]);
  }
  if (d.getFullYear() === now.getFullYear()) {
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dueFullLabel(due: string | undefined, dueTime?: string) {
  if (!due) return t('无日期');
  const d = parseDateKey(due);
  if (!d) return t('无日期');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${t(['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()])}`;
  return isTimeKey(dueTime) ? `${date} ${dueTime}` : date;
}

/** 「近 7 天」的终点：今天 + 6 天的零点（含今天正好 7 天），和筛选 chip 的口径一致 */
export function nearWeekEndOf(now = new Date()) {
  const end = todayStart(now);
  end.setDate(end.getDate() + 6);
  return end;
}

/** 「近 1 月」的终点：今天往后翻一个月的零点（含今天到同一天） */
export function nearMonthEndOf(now = new Date()) {
  const end = todayStart(now);
  end.setMonth(end.getMonth() + 1);
  return end;
}

export interface TaskGroups {
  overdue: Task[];
  today: Task[];
  week: Task[];
  month: Task[];
  later: Task[];
  someday: Task[];
  inbox: Task[];
  /** 最近 14 天的完成项，供导出沿用旧口径；列表展示改用 completedTasks() */
  done: Task[];
  /** 全部已完成数量（不受 14 天窗口限制），折叠组头上显示它 */
  doneTotal: number;
  /** 最近 14 天完成数，给「都做完了」空态用 */
  doneRecent: number;
}

/** 未完成且未删除的「活任务」，筛选与计数都以它为底 */
export function isOpenTask(task: Task) {
  return task.status !== 'done' && !task.deletedAt;
}

/** 有没有合法的 HH:mm；表单与解析共用一套规则 */
export function isTimeKey(value: string | undefined) {
  return Boolean(value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
}

/* ---------- 快速录入：自然语言日期 / 时间 ---------- */

const CN_NUM: Record<string, number> = {
  零: 0,
  一: 1,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

/** 只覆盖日常输入里的中文数字（1–99），不追求完整中文数字语法 */
function parseCnNumber(text: string): number | null {
  if (/^\d{1,3}$/.test(text)) return Number(text);
  if (text === '十') return 10;
  if (text.length === 1) return CN_NUM[text] ?? null;
  const m = /^([一二两三四五六七八九])?十([一二三四五六七八九])?$/.exec(text);
  if (!m) return null;
  return (m[1] ? CN_NUM[m[1]] : 1) * 10 + (m[2] ? CN_NUM[m[2]] : 0);
}

function quickWeekdayKey(now: Date, iso: number, weekOffset: number) {
  const today = todayStart(now);
  const todayIso = ((today.getDay() + 6) % 7) + 1;
  const monday = new Date(today);
  monday.setDate(today.getDate() - (todayIso - 1) + weekOffset * 7);
  const target = new Date(monday);
  target.setDate(monday.getDate() + (iso - 1));
  // 没写「下周」时，已经过去的周几顺延到下周；写了「下周」「下下周」则始终在未来
  if (weekOffset === 0 && target.getTime() < today.getTime()) target.setDate(target.getDate() + 7);
  return dateKey(target);
}

function quickMonthDayKey(now: Date, year: number | undefined, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let target = new Date(year ?? now.getFullYear(), month - 1, day);
  // 2 月 30 日这类不存在的日期直接放弃识别
  if (target.getMonth() !== month - 1 || target.getDate() !== day) return null;
  // 不写年份且日期已过：按下一年的同一天理解
  if (year === undefined && target.getTime() < todayStart(now).getTime()) {
    target = new Date(target.getFullYear() + 1, month - 1, day);
    if (target.getMonth() !== month - 1 || target.getDate() !== day) return null;
  }
  return dateKey(target);
}

/** 上午 / 下午 / 晚上等时段换算成 24 小时制 */
function applyDayPeriod(hour: number, period?: string) {
  if (!period) return hour;
  if (period === '凌晨') return hour === 12 ? 0 : hour;
  if (period === '中午') return hour < 11 ? hour + 12 : hour;
  if (period === '下午' || period === '傍晚') return hour < 12 ? hour + 12 : hour;
  if (period === '晚上' || period === '夜里' || period === '夜间') {
    if (hour === 12) return 0;
    return hour < 12 ? hour + 12 : hour;
  }
  // 早上 / 早晨 / 上午
  return hour;
}

/** 把一段匹配从输入里挖掉，最后统一收拢空白 */
function cutText(text: string, start: number, end: number) {
  return `${text.slice(0, start)} ${text.slice(end)}`;
}

function tidyTitle(text: string) {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[\s,，。；;、:：]+|[\s,，。；;、:：]+$/g, '')
    .trim();
}

export interface QuickTaskParse {
  /** 去掉日期 / 时间片段后的标题 */
  title: string;
  /** 识别出的截止日期 YYYY-MM-DD */
  due?: string;
  /** 识别出的提醒时间 HH:mm */
  dueTime?: string;
}

/**
 * 快速录入时识别自然语言日期与时间：
 * - 今天 / 明天 / 后天 / 大后天、周一 / 下周三、3 天后、一周后；
 * - 3 月 5 日、2027 年 3 月 5 日、2027-03-05；
 * - 18:00、下午 3 点、晚上 8 点半。
 * 识别出的片段会从标题里移除；整句都是日期时间时保持原样，避免生成空标题。
 */
export function parseQuickTaskInput(raw: string, now = new Date()): QuickTaskParse {
  const original = raw.trim();
  if (!original) return { title: '' };

  let text = original;
  let due: string | undefined;
  let dueTime: string | undefined;

  // 「今晚 8 点」先补成「今天晚上 8 点」，日期与时段就都能按常规规则识别
  text = text
    .replace(/今晚/g, '今天晚上')
    .replace(/明晚/g, '明天晚上')
    .replace(/明早/g, '明天早上');

  const tryDate = (re: RegExp, resolve: (m: RegExpExecArray) => string | null) => {
    if (due) return;
    const m = re.exec(text);
    if (!m) return;
    const key = resolve(m);
    if (!key) return;
    due = key;
    text = cutText(text, m.index, m.index + m[0].length);
  };

  // 带年份的完整日期优先，避免被「3 月 5 日」抢先截走
  tryDate(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/, (m) =>
    quickMonthDayKey(now, Number(m[1]), Number(m[2]), Number(m[3])),
  );
  tryDate(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/, (m) =>
    quickMonthDayKey(now, Number(m[1]), Number(m[2]), Number(m[3])),
  );
  tryDate(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/, (m) =>
    quickMonthDayKey(now, undefined, Number(m[1]), Number(m[2])),
  );
  tryDate(/(今天|今日|明天|明日|后天|大后天)/, (m) => {
    const offset = m[1] === '今天' || m[1] === '今日' ? 0 : m[1] === '明天' || m[1] === '明日' ? 1 : m[1] === '后天' ? 2 : 3;
    return addDaysKey(dateKey(now), offset);
  });
  tryDate(/(本|这|下下|下)?\s*(?:星期|礼拜|周)\s*([一二三四五六日天])/, (m) => {
    const prefix = m[1];
    const weekOffset = prefix === '下' ? 1 : prefix === '下下' ? 2 : 0;
    const iso = m[2] === '天' || m[2] === '日' ? 7 : ['一', '二', '三', '四', '五', '六'].indexOf(m[2]) + 1;
    return quickWeekdayKey(now, iso, weekOffset);
  });
  tryDate(/(\d{1,3}|[一二两三四五六七八九十]{1,2})\s*天(?:之)?后/, (m) => {
    const n = parseCnNumber(m[1]);
    return n !== null && n >= 0 && n <= 3650 ? addDaysKey(dateKey(now), n) : null;
  });
  tryDate(/(\d{1,2}|[一二两三四五六七八九十]{1,2})\s*(?:个)?(?:星期|礼拜|周)(?:之)?后/, (m) => {
    const n = parseCnNumber(m[1]);
    return n !== null && n >= 0 && n <= 520 ? addDaysKey(dateKey(now), n * 7) : null;
  });
  tryDate(/(下|下下)(?:个)?月\s*(\d{1,2})\s*[日号]/, (m) => {
    const base = new Date(now.getFullYear(), now.getMonth() + (m[1] === '下下' ? 2 : 1), 1);
    return quickMonthDayKey(now, base.getFullYear(), base.getMonth() + 1, Number(m[2]));
  });

  const setTime = (hour: number, minute: number) => {
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) return false;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return false;
    dueTime = `${pad(hour)}:${pad(minute)}`;
    return true;
  };

  // 先处理带时段前缀的写法：「下午 3 点」「晚上 8 点半」「下午三点」
  if (!dueTime) {
    const m = /(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|夜间)\s*(\d{1,2}|[一二两三四五六七八九十]{1,2})\s*(?:点|时|[:：])\s*(半|(\d{1,2})\s*分?)?/.exec(text);
    if (m) {
      const hour = parseCnNumber(m[2]);
      const minute = m[3] === '半' ? 30 : m[3] ? Number(m[4]) : 0;
      if (hour !== null && setTime(applyDayPeriod(hour, m[1]), minute)) {
        text = cutText(text, m.index, m.index + m[0].length);
      }
    }
  }

  // 「18:00」「18：30」
  if (!dueTime) {
    const m = /(?:^|[^\d])([01]?\d|2[0-3])[:：]([0-5]\d)(?!\d)/.exec(text);
    if (m) {
      const start = m.index + m[0].indexOf(m[1]);
      const end = m.index + m[0].length;
      if (setTime(Number(m[1]), Number(m[2]))) text = cutText(text, start, end);
    }
  }

  // 「3 点半」「3 点 30 分」——有分钟数时不会误伤「3 点建议」
  if (!dueTime) {
    const m = /(\d{1,2}|[一二两三四五六七八九十]{1,2})\s*(?:点|时)\s*(半|(\d{1,2})\s*分)/.exec(text);
    if (m) {
      const hour = parseCnNumber(m[1]);
      const minute = m[2] === '半' ? 30 : Number(m[3]);
      if (hour !== null && setTime(hour, minute)) text = cutText(text, m.index, m.index + m[0].length);
    }
  }

  // 裸「3 点」：只有写在结尾、或同一句里已经识别出日期时才认，降低误判
  if (!dueTime) {
    const re = due
      ? /(\d{1,2}|[一二两三四五六七八九十]{1,2})\s*(?:点|时)/
      : /(\d{1,2}|[一二两三四五六七八九十]{1,2})\s*(?:点|时)(?=\s*$|[\s,，。；;、])/;
    const m = re.exec(text);
    if (m) {
      const hour = parseCnNumber(m[1]);
      if (hour !== null && setTime(hour, 0)) text = cutText(text, m.index, m.index + m[0].length);
    }
  }

  const title = tidyTitle(text);
  // 整句都是日期 / 时间（如只输入「明天」）时保留原文当标题，但识别结果照常生效
  if (!title) return { title: original, due, dueTime };
  return { title, due, dueTime };
}

/**
 * 到点提醒的绝对时间。只有「日期 + 时间」都齐全才返回；
 * 只设日期不设时间的待办不猜时间，避免在用户没约定的时刻打扰。
 */
export function taskDueAt(task: Task): Date | null {
  if (!task.due || !isTimeKey(task.dueTime)) return null;
  const d = parseDateKey(task.due);
  if (!d) return null;
  const [h, m] = task.dueTime!.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

/** 同一天里按提醒时间排，没设时间的排在当天最后 */
function sortDueMs(task: Task) {
  if (!task.due) return Infinity;
  const d = parseDateKey(task.due);
  if (!d) return Infinity;
  const at = taskDueAt(task);
  return at ? at.getTime() : d.getTime() + 86399999;
}

function sortGroup(list: Task[]) {
  return [...list].sort((a, b) => {
    const da = sortDueMs(a);
    const db = sortDueMs(b);
    if (da !== db) return da - db;
    const pa = PRIORITY_RANK[a.priority] ?? 1;
    const pb = PRIORITY_RANK[b.priority] ?? 1;
    if (pa !== pb) return pa - pb;
    return +new Date(b.created) - +new Date(a.created);
  });
}

const DONE_WINDOW = 14 * 86400000;

/** 今天 / 已过期 / 7 天内 / 1 个月内 / 以后 / 无日期 / 待整理 / 已完成 */
export function groupTasks(tasks: Task[], now = new Date()): TaskGroups {
  const today = todayStart(now);
  const weekEnd = nearWeekEndOf(now);
  const monthEnd = nearMonthEndOf(now);
  const groups: TaskGroups = {
    overdue: [],
    today: [],
    week: [],
    month: [],
    later: [],
    someday: [],
    inbox: [],
    done: [],
    doneTotal: 0,
    doneRecent: 0,
  };
  const recentDone: Task[] = [];
  for (const task of tasks) {
    if (task.deletedAt) continue;
    if (task.status === 'done') {
      groups.doneTotal += 1;
      const t = Date.parse(task.doneAt || task.updated);
      if (!Number.isFinite(t) || now.getTime() - t <= DONE_WINDOW) {
        groups.doneRecent += 1;
        // 导出只带最近 200 条，避免几千条完成记录把 Markdown 撑得没法读
        if (recentDone.length < 200) recentDone.push(task);
      }
      continue;
    }
    if (!task.due || !parseDateKey(task.due)) {
      if (task.status === 'inbox') groups.inbox.push(task);
      else groups.someday.push(task);
      continue;
    }
    const d = parseDateKey(task.due)!.getTime();
    if (d < today.getTime()) groups.overdue.push(task);
    else if (d === today.getTime()) groups.today.push(task);
    else if (d <= weekEnd.getTime()) groups.week.push(task);
    else if (d <= monthEnd.getTime()) groups.month.push(task);
    else groups.later.push(task);
  }
  recentDone.sort((a, b) => doneMsOf(b) - doneMsOf(a));
  groups.done = recentDone;
  (['overdue', 'today', 'week', 'month', 'later', 'someday', 'inbox'] as const).forEach((k) => {
    groups[k] = sortGroup(groups[k]);
  });
  return groups;
}

/* ---------- 已完成：区间、按天分组（列表展示用） ---------- */

export type DoneRange = '7d' | '30d' | 'all';

export const DONE_RANGES: DoneRange[] = ['7d', '30d', 'all'];

export const DONE_RANGE_LABEL: Record<DoneRange, string> = {
  '7d': '近 7 天',
  '30d': '近 30 天',
  all: '全部',
};

const DONE_RANGE_KEY = 'glimnote.todo.doneRange';

/** 记住用户上次选的完成区间；默认近 30 天，既不淹没列表，也不至于什么都看不到 */
export function loadDoneRange(): DoneRange {
  try {
    const value = localStorage.getItem(DONE_RANGE_KEY);
    return value === '7d' || value === '30d' || value === 'all' ? value : '30d';
  } catch {
    return '30d';
  }
}

export function saveDoneRange(range: DoneRange) {
  try {
    localStorage.setItem(DONE_RANGE_KEY, range);
  } catch {
    /* 隐私模式下 localStorage 可能不可写，区间退回默认即可 */
  }
}

/** 完成时间毫秒；旧文件没有 doneAt 就退回 updated */
export function doneMsOf(task: Task) {
  const t = Date.parse(task.doneAt || task.updated);
  return Number.isFinite(t) ? t : NaN;
}

/** 分组的完成时刻 HH:mm；没有可用时间就不显示 */
export function doneTimeLabel(task: Task) {
  const ms = doneMsOf(task);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function doneCutoff(range: DoneRange, now: Date) {
  if (range === 'all') return -Infinity;
  return now.getTime() - (range === '7d' ? 7 : 30) * 86400000;
}

function inDoneRange(task: Task, range: DoneRange, now: Date) {
  const ms = doneMsOf(task);
  // 时间字段损坏的旧文件宁可显示出来，也不能悄悄吞掉一条完成记录
  return !Number.isFinite(ms) || ms >= doneCutoff(range, now);
}

/** 已完成任务：默认按完成时间新→旧；列表只在展开后调用 */
export function completedTasks(tasks: Task[], range: DoneRange, now = new Date()) {
  return tasks
    .filter((t) => !t.deletedAt && t.status === 'done' && inDoneRange(t, range, now))
    .sort((a, b) => {
      const am = doneMsOf(a);
      const bm = doneMsOf(b);
      if (!Number.isFinite(am) && !Number.isFinite(bm)) return 0;
      if (!Number.isFinite(am)) return 1;
      if (!Number.isFinite(bm)) return -1;
      return bm - am;
    });
}

/** 三个区间各有多少条，给切换按钮上的数字用 */
export function doneRangeCounts(tasks: Task[], now = new Date()): Record<DoneRange, number> {
  const counts: Record<DoneRange, number> = { '7d': 0, '30d': 0, all: 0 };
  for (const task of tasks) {
    if (task.deletedAt || task.status !== 'done') continue;
    counts.all += 1;
    if (inDoneRange(task, '30d', now)) counts['30d'] += 1;
    if (inDoneRange(task, '7d', now)) counts['7d'] += 1;
  }
  return counts;
}

export interface DoneDayGroup {
  /** 本地日期键；时间字段不可用时为 unknown */
  key: string;
  label: string;
  /** 组内最新一条的完成时刻，用于组排序；unknown 为 -Infinity */
  ms: number;
  items: Task[];
}

const DONE_WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/**
 * 按「完成日」分组：今天 / 昨天 / 10月28日 周三。
 * 上千条完成记录按天折叠后，扫起来像一份工作日志，也不会一次铺满屏幕。
 */
export function groupDoneByDay(tasks: Task[], now = new Date()): DoneDayGroup[] {
  const today = todayStart(now).getTime();
  const map = new Map<string, DoneDayGroup>();
  for (const task of tasks) {
    const ms = doneMsOf(task);
    let key = 'unknown';
    let label = '时间未知';
    let groupMs = -Infinity;
    if (Number.isFinite(ms)) {
      const d = new Date(ms);
      key = dateKey(d);
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const diff = Math.round((today - dayStart) / 86400000);
      const date = `${d.getMonth() + 1}月${d.getDate()}日`;
      if (diff === 0) label = '今天';
      else if (diff === 1) label = '昨天';
      else if (d.getFullYear() !== now.getFullYear()) label = `${d.getFullYear()}年${date}`;
      else label = `${date} ${DONE_WEEKDAYS[d.getDay()]}`;
      groupMs = dayStart;
    }
    const group = map.get(key);
    if (group) group.items.push(task);
    else map.set(key, { key, label, ms: groupMs, items: [task] });
  }
  return [...map.values()].sort((a, b) => b.ms - a.ms);
}

export function overdueCount(tasks: Task[], now = new Date()) {
  const today = todayStart(now).getTime();
  return tasks.filter((t) => isOpenTask(t) && t.due && parseDateKey(t.due) && parseDateKey(t.due)!.getTime() < today)
    .length;
}

/* ---------- 筛选（docs/11 6.5）：时间 × 状态，两个维度取交集 ---------- */

export type TaskTimeFilter = 'all' | 'today' | 'week' | 'month' | 'overdue';
export type TaskStatusFilter = 'all' | OpenStatus;

export interface TaskFilter {
  time: TaskTimeFilter;
  status: TaskStatusFilter;
}

export function isFilterActive(filter: TaskFilter) {
  return filter.time !== 'all' || filter.status !== 'all';
}

const TIME_END = {
  today: (now: Date) => todayStart(now).getTime(),
  week: (now: Date) => nearWeekEndOf(now).getTime(),
  month: (now: Date) => nearMonthEndOf(now).getTime(),
} as const;

/** 时间维度：今天 = 当天到期；近 7 天 / 近 1 月为「含今天」的滚动区间；已过期 = 到期日早于今天 */
export function matchTimeFilter(task: Task, filter: TaskTimeFilter, now = new Date()) {
  if (filter === 'all') return true;
  if (!task.due) return false;
  const d = parseDateKey(task.due);
  if (!d) return false;
  const today = todayStart(now).getTime();
  if (filter === 'overdue') return d.getTime() < today;
  const end = TIME_END[filter](now);
  return d.getTime() >= today && d.getTime() <= end;
}

export function matchStatusFilter(task: Task, filter: TaskStatusFilter) {
  return filter === 'all' || task.status === filter;
}

/** 只看未完成的任务：筛选永远不含已完成（已完成的去底部折叠组看） */
export function filterTasks(tasks: Task[], filter: TaskFilter, now = new Date()) {
  return tasks.filter(
    (t) => isOpenTask(t) && matchTimeFilter(t, filter.time, now) && matchStatusFilter(t, filter.status),
  );
}

export type TimeFilterCounts = Record<TaskTimeFilter, number>;
export type StatusFilterCounts = Record<TaskStatusFilter, number>;

/** 计数是「结果预览」：在当前另一维度的选择下，点它会得到多少条 */
export function timeFilterCounts(tasks: Task[], status: TaskStatusFilter = 'all', now = new Date()): TimeFilterCounts {
  const base = tasks.filter((t) => isOpenTask(t) && matchStatusFilter(t, status));
  const counts: TimeFilterCounts = { all: base.length, today: 0, week: 0, month: 0, overdue: 0 };
  for (const task of base) {
    (['today', 'week', 'month', 'overdue'] as const).forEach((f) => {
      if (matchTimeFilter(task, f, now)) counts[f] += 1;
    });
  }
  return counts;
}

export function statusFilterCounts(tasks: Task[], time: TaskTimeFilter = 'all', now = new Date()): StatusFilterCounts {
  const base = tasks.filter((t) => isOpenTask(t) && matchTimeFilter(t, time, now));
  const counts: StatusFilterCounts = { all: base.length, inbox: 0, todo: 0, doing: 0 };
  for (const task of base) {
    if (task.status === 'inbox' || task.status === 'todo' || task.status === 'doing') counts[task.status] += 1;
  }
  return counts;
}

export const TIME_FILTER_LABEL: Record<TaskTimeFilter, string> = {
  all: '全部',
  today: '今天',
  week: '近7天',
  month: '近1月',
  overdue: '已过期',
};

export function matchTask(task: Task, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [task.title, task.notes, task.noteTitle || '', ...task.tags].join('\n').toLowerCase();
  return haystack.includes(q);
}

export function parseTagsInput(raw: string) {
  return [
    ...new Set(
      raw
        .split(/[,，\s]+/)
        .map((t) => t.trim().replace(/^#/, '').slice(0, 20))
        .filter(Boolean),
    ),
  ];
}

/** 导出为 Markdown 清单：按分组排列，完成后加 x */
export function exportTasksMarkdown(tasks: Task[], now = new Date()) {
  const groups = groupTasks(tasks, now);
  const sections: { label: string; list: Task[] }[] = [
    { label: '已过期', list: groups.overdue },
    { label: '今天', list: groups.today },
    { label: '7 天内', list: groups.week },
    { label: '1 个月内', list: groups.month },
    { label: '以后', list: groups.later },
    { label: '无日期', list: groups.someday },
    { label: '待整理', list: groups.inbox },
    { label: '已完成', list: groups.done },
  ];
  const lines = [`# 待办清单 · ${dateKey(now)}`, ''];
  for (const section of sections) {
    if (!section.list.length) continue;
    lines.push(`## ${section.label}`, '');
    for (const task of section.list) {
      const extras: string[] = [];
      if (task.due) extras.push(`截止 ${task.due}`);
      if (task.status === 'doing') extras.push(STATUS_LABEL.doing);
      if (task.priority !== 'normal') extras.push(PRIORITY_LABEL[task.priority]);
      if (task.noteTitle) extras.push(`关联 ${task.noteTitle}`);
      const suffix = extras.length ? ` · ${extras.join(' · ')}` : '';
      lines.push(`- [${task.status === 'done' ? 'x' : ' '}] ${taskTitle(task)}${suffix}`);
    }
    lines.push('');
  }
  if (lines.length <= 2) lines.push('（暂无待办）', '');
  return lines.join('\n');
}
