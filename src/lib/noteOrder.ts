import type { Note } from './markdown';
import { META_DIR, readText, removePath, renamePath, writeText } from './storage';

/**
 * 笔记的手动顺序与排序方式。
 *
 * 记录放在 .glimnote/note-order.json，跟着 Git 一起同步：在一台设备上拖好的顺序，
 * 另一台设备拉取之后也是同样的顺序。存储结构是
 * 「笔记本显示路径 → { mode, order, updatedAt }」，只记笔记 id，不改笔记文件本身。
 *
 * 没排过的笔记排在最前面（通常是刚新建的那一篇），已排过的按记录顺序。
 * 合并规则和笔记本映射表一样：同一个笔记本以 updatedAt 较新的整条记录为准。
 */
export type NoteSortMode = 'updated' | 'title' | 'manual';

export interface NoteOrderView {
  mode: NoteSortMode;
  order: string[];
  updatedAt: string;
}

export type NoteOrderBook = Record<string, NoteOrderView>;

interface OrderFile {
  schemaVersion?: number;
  updatedAt?: string;
  views?: unknown;
}

const SCHEMA_VERSION = 1;
const FILE = `${META_DIR}/note-order.json`;
const LEGACY_ORDER_KEY = 'glimnote.noteOrder';
const LEGACY_MODE_KEY = 'glimnote.noteSortMode';
const CHANGED_EVENT = 'glimnote:note-order-changed';

let book: NoteOrderBook | null = null;
let loading: Promise<void> | null = null;
let writeChain: Promise<void> = Promise.resolve();

const nowIso = () => new Date().toISOString();

function cleanIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of value) {
    if (typeof v !== 'string' || !v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

function cloneBook(source: NoteOrderBook): NoteOrderBook {
  const out: NoteOrderBook = {};
  for (const [key, view] of Object.entries(source)) {
    out[key] = { mode: view.mode, order: [...view.order], updatedAt: view.updatedAt };
  }
  return out;
}

/** 旧版只存在 localStorage：第一次读到文件缺失时把它迁进来，用户不用重排 */
function readLegacyObject(key: string): Record<string, unknown> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '{}') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return raw as Record<string, unknown>;
  } catch {
    return {};
  }
}

function legacyBook(): NoteOrderBook {
  const orders = readLegacyObject(LEGACY_ORDER_KEY);
  const modes = readLegacyObject(LEGACY_MODE_KEY);
  const out: NoteOrderBook = {};
  for (const key of new Set([...Object.keys(orders), ...Object.keys(modes)])) {
    if (!key) continue;
    const order = cleanIds(orders[key]);
    const mode: NoteSortMode = modes[key] === 'manual' || order.length ? 'manual' : 'updated';
    if (!order.length && mode !== 'manual') continue;
    out[key] = { mode, order, updatedAt: nowIso() };
  }
  return out;
}

function clearLegacy() {
  try {
    localStorage.removeItem(LEGACY_ORDER_KEY);
    localStorage.removeItem(LEGACY_MODE_KEY);
  } catch {
    /* 没有 localStorage 时无所谓 */
  }
}

/** 文件读不懂时返回 null，交给 Git 合并驱动生成冲突副本，绝不静默清空记录 */
function parseBook(raw: string): NoteOrderBook | null {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as OrderFile;
    const views = parsed && typeof parsed === 'object' ? parsed.views : null;
    if (!views || typeof views !== 'object' || Array.isArray(views)) return null;
    const out: NoteOrderBook = {};
    for (const [key, value] of Object.entries(views as Record<string, unknown>)) {
      if (!key || !value || typeof value !== 'object') continue;
      const v = value as Partial<NoteOrderView>;
      const mode: NoteSortMode =
        v.mode === 'manual' ? 'manual' : v.mode === 'title' ? 'title' : 'updated';
      const order = cleanIds(v.order);
      // 「按修改时间」没有顺序可记；标题 / 自定义顺序即使暂时为空也要保留用户的选择
      if (!order.length && mode === 'updated') continue;
      out[key] = {
        mode,
        order,
        updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : '',
      };
    }
    return out;
  } catch {
    return null;
  }
}

function serialize(source: NoteOrderBook) {
  const views: NoteOrderBook = {};
  const keys = Object.keys(source).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  for (const key of keys) {
    const view = source[key];
    views[key] = {
      mode: view.mode === 'manual' ? 'manual' : view.mode === 'title' ? 'title' : 'updated',
      order: [...view.order],
      updatedAt: view.updatedAt || nowIso(),
    };
  }
  return JSON.stringify({ schemaVersion: SCHEMA_VERSION, updatedAt: nowIso(), views }, null, 2);
}

function saveBook(): Promise<void> {
  writeChain = writeChain
    .catch(() => {
      /* 上一次写入失败不阻断这一次 */
    })
    .then(async () => {
      const data = serialize(book || {});
      // 先写临时文件再改名：同步提交时不会把半截 JSON 写进 Git
      const tmp = `${FILE}.${Date.now().toString(36)}.tmp`;
      await writeText(tmp, data);
      try {
        await renamePath(tmp, FILE);
      } catch {
        await writeText(FILE, data);
        await removePath(tmp).catch(() => {});
      }
    });
  return writeChain;
}

function emitChanged() {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(CHANGED_EVENT));
    }
  } catch {
    /* 非浏览器环境忽略 */
  }
}

async function ensureBook(force = false): Promise<void> {
  if (force) {
    // 拉取 / 外部改动之后以磁盘版本为准；先把本机正在写的顺序落完，免得读回旧值
    await writeChain.catch(() => {});
  } else if (book) {
    return;
  }
  if (loading) {
    await loading.catch(() => {});
    if (!force && book) return;
  }
  loading = (async () => {
    let existed = false;
    let next: NoteOrderBook;
    try {
      const raw = await readText(FILE);
      existed = true;
      next = parseBook(raw) || {};
    } catch {
      // 文件还不存在（第一次升级）：先接住旧版 localStorage 里的记录
      next = legacyBook();
    }
    book = next;
    // 旧版本没有任何自定义顺序时不必凭空建一个空文件，等用户第一次排序再写
    if (!existed && Object.keys(next).length) {
      await saveBook().catch(() => {});
      clearLegacy();
    }
  })();
  try {
    await loading;
  } finally {
    loading = null;
  }
}

/** 界面读取用：返回一份拷贝，避免组件直接改到模块缓存 */
export async function loadNoteOrderBook(force = false): Promise<NoteOrderBook> {
  await ensureBook(force);
  return cloneBook(book || {});
}

/** 当前缓存里的排序方式（加载完成前一律按修改时间） */
export function noteSortModeOf(key: string): NoteSortMode {
  return book?.[key]?.mode || 'updated';
}

export function noteOrderIdsOf(key: string): string[] {
  return book?.[key]?.order || [];
}

export async function setNoteSortMode(key: string, mode: NoteSortMode, initialIds?: string[]) {
  if (!key) return;
  await ensureBook();
  const prev = book![key];
  book![key] = {
    mode,
    order: cleanIds(initialIds ?? prev?.order ?? []),
    updatedAt: nowIso(),
  };
  await saveBook();
  emitChanged();
}

export async function setNoteOrderIds(key: string, ids: string[]) {
  if (!key) return;
  await ensureBook();
  book![key] = {
    mode: 'manual',
    order: cleanIds(ids),
    updatedAt: nowIso(),
  };
  await saveBook();
  emitChanged();
}

/** 笔记本改名 / 移动：把旧显示路径及其子路径上的顺序整体换到新前缀 */
export async function remapNoteOrderViews(oldPath: string, newPath: string) {
  if (!oldPath || !newPath || oldPath === newPath) return;
  await ensureBook();
  const next: NoteOrderBook = {};
  let changed = false;
  for (const [key, view] of Object.entries(book || {})) {
    const mapped =
      key === oldPath || key.startsWith(`${oldPath}/`) ? newPath + key.slice(oldPath.length) : key;
    if (mapped !== key) changed = true;
    next[mapped] = view;
  }
  if (!changed) return;
  book = next;
  await saveBook();
  emitChanged();
}

/** 删除笔记本：连同子笔记本的顺序一起清掉 */
export async function removeNoteOrderViews(path: string) {
  if (!path) return;
  await ensureBook();
  const next: NoteOrderBook = {};
  let changed = false;
  for (const [key, view] of Object.entries(book || {})) {
    if (key === path || key.startsWith(`${path}/`)) {
      changed = true;
      continue;
    }
    next[key] = view;
  }
  if (!changed) return;
  book = next;
  await saveBook();
  emitChanged();
}

/** 有记录的按记录顺序，没记录的（新笔记）放到最前面，保持传入的先后 */
export function applyManualOrder(notes: Note[], ids: string[]): Note[] {
  if (!ids.length) return notes;
  const rank = new Map(ids.map((id, i) => [id, i]));
  const ranked = notes
    .filter((n) => rank.has(n.id))
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  if (ranked.length === notes.length) return ranked;
  const rest = notes.filter((n) => !rank.has(n.id));
  return [...rest, ...ranked];
}

/**
 * Git 合并驱动：两边各自调整过顺序时，按笔记本逐条取 updatedAt 较新的那一份。
 * 同一个笔记本两边都同时调整时这份记录只能留一边；不同笔记本互不影响。
 */
export function mergeNoteOrderJson(ours: string, theirs: string): string | null {
  const a = parseBook(ours);
  const b = parseBook(theirs);
  if (!a || !b) return null;
  const map = new Map<string, NoteOrderView>(Object.entries(a));
  for (const [key, view] of Object.entries(b)) {
    const prev = map.get(key);
    if (!prev) {
      map.set(key, view);
      continue;
    }
    if ((view.updatedAt || '') !== (prev.updatedAt || '')) {
      map.set(key, (view.updatedAt || '') > (prev.updatedAt || '') ? view : prev);
      continue;
    }
    const merged = JSON.stringify(view) >= JSON.stringify(prev) ? view : prev;
    map.set(key, merged);
  }
  return serialize(Object.fromEntries(map));
}
