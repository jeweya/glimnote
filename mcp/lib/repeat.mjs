/**
 * 循环任务日期推导：与 src/lib/tasks.ts 保持同一套算法。
 * 两端推导出的「下一次」必须逐字节一致（stableId 决定文件 id），
 * 改动算法时务必同步修改 tasks.ts 与这里的测试。
 *
 * 这里只依赖 Node 内置能力，不引入任何第三方包。
 */

import { readFileSync } from 'node:fs';
import { dateKey, normalizeRepeatEvery, parseDateKey, taskPathOf } from './md.mjs';

const DAY_MS = 86400000;

/** ISO：1=周一 … 7=周日 */
export function weekdayIso(d) {
  return ((d.getDay() + 6) % 7) + 1;
}

function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - (weekdayIso(x) - 1));
  return x;
}

function addDaysKey(key, days) {
  const d = parseDateKey(key);
  if (!d) return key;
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

function daysInMonth(year, month0) {
  return new Date(year, month0 + 1, 0).getDate();
}

function makeDateKey(year, month0, day) {
  return dateKey(new Date(year, month0, Math.min(day, daysInMonth(year, month0))));
}

/* ---------------- 法定工作日 ----------------
 * 优先读仓库里的 data/workdays.json（和桌面端同一份表，每年更新一次）；
 * 单独分发 MCP、没有 data/ 目录时退回内置的 2026 / 2027 表；
 * 再没有收录的年份按「周一至周五」兜底。
 */
const BUILTIN_PLANS = {
  2026: {
    off: [
      ['2026-01-01', '2026-01-03'],
      ['2026-02-15', '2026-02-23'],
      ['2026-04-04', '2026-04-06'],
      ['2026-05-01', '2026-05-05'],
      ['2026-06-19', '2026-06-21'],
      ['2026-09-25', '2026-09-27'],
      ['2026-10-01', '2026-10-07'],
    ],
    work: ['2026-01-04', '2026-02-14', '2026-02-28', '2026-05-09', '2026-09-20', '2026-10-10'],
  },
  2027: {
    off: [
      ['2027-01-01', '2027-01-03'],
      ['2027-02-05', '2027-02-13'],
      ['2027-04-03', '2027-04-05'],
      ['2027-05-01', '2027-05-05'],
      ['2027-06-09', '2027-06-09'],
      ['2027-09-15', '2027-09-15'],
      ['2027-10-01', '2027-10-07'],
    ],
    work: ['2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09'],
  },
};

let plans = null;

function loadPlans() {
  if (plans) return plans;
  let source = BUILTIN_PLANS;
  try {
    const raw = JSON.parse(readFileSync(new URL('../../data/workdays.json', import.meta.url), 'utf8'));
    const years = raw && typeof raw.years === 'object' ? raw.years : raw;
    if (years && typeof years === 'object' && Object.keys(years).length) source = years;
  } catch {
    /* 没有 data/workdays.json：用内置表 */
  }
  plans = {};
  for (const [yearKey, plan] of Object.entries(source)) {
    if (!/^\d{4}$/.test(yearKey) || !plan || typeof plan !== 'object') continue;
    const off = new Set();
    const work = new Set();
    for (const pair of Array.isArray(plan.off) ? plan.off : []) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const [start, end] = pair;
      if (!parseDateKey(start) || !parseDateKey(end) || start > end) continue;
      let cursor = String(start);
      // 防御手写错误的数据：单段假期最多展开 60 天
      for (let i = 0; i < 60; i += 1) {
        off.add(cursor);
        if (cursor >= end) break;
        cursor = addDaysKey(cursor, 1);
      }
    }
    for (const day of Array.isArray(plan.work) ? plan.work : []) {
      if (parseDateKey(day)) work.add(day);
    }
    plans[yearKey] = { off, work };
  }
  return plans;
}

export function isChinaWorkday(key) {
  const year = Number(String(key).slice(0, 4));
  const plan = loadPlans()[year];
  if (plan) {
    if (plan.work.has(key)) return true;
    if (plan.off.has(key)) return false;
  }
  const d = parseDateKey(key);
  if (!d) return false;
  const weekday = d.getDay();
  return weekday !== 0 && weekday !== 6;
}

/** 严格晚于给定日期的下一个法定工作日 */
export function nextChinaWorkday(key) {
  let cursor = key;
  for (let i = 0; i < 400; i += 1) {
    cursor = addDaysKey(cursor, 1);
    if (isChinaWorkday(cursor)) return cursor;
  }
  return addDaysKey(key, 1);
}

/* ---------------- 周期推导 ---------------- */

/** 从 cursor 往后走一个周期；weekly 的「每 N 周」始终以原始截止日所在周为锚点，避免多次推进后漂移 */
function stepRepeat(task, cursorKey, anchorKey, every) {
  if (task.repeat === 'daily') return addDaysKey(cursorKey, every);

  // 法定工作日：跳过周末与节假日，调休补班日照常
  if (task.repeat === 'workday') return nextChinaWorkday(cursorKey);

  if (task.repeat === 'weekly') {
    const cursor = parseDateKey(cursorKey);
    const anchor = parseDateKey(anchorKey);
    if (!cursor || !anchor) return null;
    const days = task.repeatDays && task.repeatDays.length ? task.repeatDays : [weekdayIso(anchor)];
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
export function nextRepeatDate(task, fromKey = task && task.due, today = new Date()) {
  if (!task || !task.repeat || !fromKey) return null;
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

/** 12 位 base36 的确定性 id：系列 + 下一次日期相同，多端就会落到同一个文件 */
export function stableId(input) {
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
export function buildNextRepeatTask(task, nextDue) {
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

/* ---------------- 给工具输出用的文字摘要 ---------------- */

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const WEEKDAY_PREFIX = ['', '一', '二', '三', '四', '五', '六', '日'];

/** 「每周一、三、五」「每月 15 日」「每年 3 月 10 日」 */
export function repeatSummary(task) {
  if (!task || !task.repeat) return '';
  const every = normalizeRepeatEvery(task.repeatEvery);

  if (task.repeat === 'daily') return every > 1 ? `每 ${every} 天` : '每天';

  if (task.repeat === 'workday') return '每个工作日';

  if (task.repeat === 'weekly') {
    const dueDate = task.due ? parseDateKey(task.due) : null;
    const days = task.repeatDays && task.repeatDays.length ? task.repeatDays : dueDate ? [weekdayIso(dueDate)] : [];
    if (!days.length) return every > 1 ? `每 ${every} 周` : '每周';
    if (every > 1) return `每 ${every} 周的${days.map((d) => WEEKDAY_NAMES[d - 1]).join('、')}`;
    return `每周${days.map((d) => WEEKDAY_PREFIX[d]).join('、')}`;
  }

  if (task.repeat === 'monthly') {
    const dueDate = task.due ? parseDateKey(task.due) : null;
    const day = task.repeatDay ?? (dueDate ? dueDate.getDate() : undefined);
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
