/**
 * 笔记本目录映射表。
 *
 * 侧栏、隐私锁、首页快捷入口这些地方一直用「工作/项目」这种给人看的路径；
 * 真正的磁盘目录则尽量换成稳定不变的 `nb-xxxxxxxx`。改名只改映射表里的 name，
 * 一个文件都不用搬，多设备之间也不会因为改名把同一批笔记拆成两个文件夹。
 *
 * - 新笔记本：建目录时直接使用 nb-xxxxxxxx；
 * - 旧笔记本：物理目录名保持原样，映射表里标记 legacy，设置页可手动刷新成 ID；
 * - 映射表放在 .glimnote/notebooks.json，跟着 Git 同步，合并规则是「每条以较新的为准」。
 */
import {
  META_DIR,
  NOTES,
  ensureDir,
  exists,
  listFiles,
  readBinary,
  readText,
  removePath,
  renamePath,
  scanPhysicalDirs,
  writeBinary,
  writeText,
} from './storage';

export interface NotebookEntry {
  id: string;
  name: string;
  parentId: string | null;
  /** 物理目录段名：ID 笔记本就是 id，旧笔记本暂时还是可读名字 */
  seg: string;
  legacy?: boolean;
  updatedAt: string;
  /** 删除墓碑：多设备合并时用它把另一台设备上的旧记录盖掉 */
  deletedAt?: string;
}

interface MapFile {
  schemaVersion?: number;
  updatedAt?: string;
  entries?: unknown;
}

const SCHEMA_VERSION = 1;
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_RE = /^nb-[a-z0-9]{8}$/;

let entries: NotebookEntry[] | null = null;
let loading: Promise<void> | null = null;
let writeChain: Promise<void> = Promise.resolve();

/**
 * 只存在于内存的临时记录：磁盘上有 nb-xxxxxxxx 目录，但映射表里还没有对应记录。
 * 它们绝不能写进 .glimnote/notebooks.json —— 一旦把猜测落盘并同步，别的设备会把它
 * 当成真的笔记本；等真名记录到达，仓库里就同时存在「未命名-xxxx」和真名两套记录，
 * 越同步越乱（新电脑重装 / 旧版本覆盖映射表时最容易触发）。
 */
let provisionalIds = new Set<string>();

/** 从 Git 历史找回被覆盖的映射表的加载器（由 git.ts 注册，避免循环依赖） */
export type NotebookHistoryLoader = () => Promise<unknown[] | null>;
let historyLoader: NotebookHistoryLoader | null = null;
const recoveryMisses = new Set<string>();

export function setNotebookMapHistoryLoader(fn: NotebookHistoryLoader | null) {
  historyLoader = fn;
  recoveryMisses.clear();
}

function mapFile() {
  return `${META_DIR}/notebooks.json`;
}

const nowIso = () => new Date().toISOString();

function normalizePath(path: string) {
  return String(path || '')
    .split('/')
    .map((seg) => seg.trim().replace(/[\\/:*?"<>|]/g, '-').slice(0, 80))
    .filter(Boolean)
    .join('/');
}

function isValidEntry(value: unknown): value is NotebookEntry {
  const e = value as NotebookEntry | null;
  return Boolean(
    e &&
      typeof e === 'object' &&
      typeof e.id === 'string' &&
      e.id &&
      typeof e.name === 'string' &&
      typeof e.seg === 'string' &&
      e.seg &&
      typeof e.updatedAt === 'string',
  );
}

function cloneEntry(e: NotebookEntry): NotebookEntry {
  return {
    id: e.id,
    name: e.name,
    parentId: typeof e.parentId === 'string' && e.parentId ? e.parentId : null,
    seg: e.seg,
    legacy: Boolean(e.legacy),
    updatedAt: e.updatedAt,
    ...(e.deletedAt ? { deletedAt: e.deletedAt } : {}),
  };
}

/** 父链（根 → 自己）；parentId 成环时及时截断，坏数据不至于把界面卡死 */
function chainOf(entry: NotebookEntry, list: NotebookEntry[]): NotebookEntry[] {
  const out: NotebookEntry[] = [];
  const byId = new Map(list.map((e) => [e.id, e]));
  let cur: NotebookEntry | undefined = entry;
  let guard = 0;
  while (cur && guard < 64) {
    out.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    guard += 1;
  }
  return out;
}

function displayPathOf(entry: NotebookEntry, list: NotebookEntry[]) {
  return chainOf(entry, list)
    .map((e) => e.name)
    .join('/');
}

function parentDisplayPathOf(entry: NotebookEntry, list: NotebookEntry[]) {
  const chain = chainOf(entry, list);
  return chain
    .slice(0, -1)
    .map((e) => e.name)
    .join('/');
}

function physicalPathOf(entry: NotebookEntry, list: NotebookEntry[]) {
  return chainOf(entry, list)
    .map((e) => e.seg)
    .join('/');
}

function liveEntries(list = entries || []) {
  return list.filter((e) => !e.deletedAt);
}

/**
 * 同一条记录出现两个版本时谁说了算：
 * - 真实（非 legacy）记录压过猜测记录，哪怕猜测记录更新时间更晚。旧版 reconcile
 *   给 nb- 目录造的「未命名-xxxx」记录只是没读到真名时的占位，不能因为看到得晚
 *   就把真名盖掉；用户删除重复的「未命名」留下的墓碑也不该把真实笔记本删掉。
 * - 都是同类记录时以 updatedAt 较新的为准，时间相同用内容做稳定兜底，保证收敛。
 */
function preferEntry(a: NotebookEntry, b: NotebookEntry): NotebookEntry {
  if (Boolean(a.legacy) !== Boolean(b.legacy)) return a.legacy ? b : a;
  const ta = a.updatedAt || '';
  const tb = b.updatedAt || '';
  if (ta !== tb) return ta > tb ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

/** 与顺序无关的内容指纹：用来判断一次规范化是否真的改动了映射表 */
function signature(list: NotebookEntry[]) {
  return list
    .map((e) => JSON.stringify(cloneEntry(e)))
    .sort()
    .join('\n');
}

/** 按 oldId → newId 把记录与 parentId 一起改道（最多追 8 跳，防止坏数据成环） */
function applyIdRemap(list: NotebookEntry[], remap: Map<string, string>) {
  if (!remap.size) return;
  const resolve = (id: string) => {
    let cur = id;
    const seen = new Set<string>([cur]);
    for (let i = 0; i < 8; i += 1) {
      const next = remap.get(cur);
      if (!next || next === cur || seen.has(next)) break;
      cur = next;
      seen.add(cur);
    }
    return cur;
  };
  for (const e of list) {
    e.id = resolve(e.id);
    if (e.parentId) e.parentId = resolve(e.parentId);
  }
}

/**
 * 把映射表整理成「各设备怎么合并都会得到同一份」的样子：
 * - 旧版 reconcile 给 nb- 目录造的猜测记录（随机 id + seg 是真实目录名）把 id 改回
 *   目录名，让它和真正的 ID 记录落在同一个 id 上，再由 preferEntry 决出真实记录；
 * - 同一个 id、同一条物理路径只留一条记录，被丢弃记录的子记录改挂到留下的那条；
 * - 指向不存在父记录的 parentId 置空，父链成环的直接断开。
 * 幂等：重复执行结果不变，所以可以放心在启动时和每次合并 Git 映射表时调用。
 */
function normalizeEntries(input: NotebookEntry[]): NotebookEntry[] {
  let list = input.map(cloneEntry);
  for (let round = 0; round < 8; round += 1) {
    const before = signature(list);

    // 1) 猜测记录的 id 改回目录名，和真实 ID 记录对齐
    const dirRemap = new Map<string, string>();
    for (const e of list) {
      if (e.legacy && ID_RE.test(e.seg) && e.id !== e.seg && !dirRemap.has(e.id)) {
        dirRemap.set(e.id, e.seg);
      }
    }
    if (dirRemap.size) applyIdRemap(list, dirRemap);

    // 2) 同 id 只留一条
    const byId = new Map<string, NotebookEntry>();
    for (const e of list) {
      const prev = byId.get(e.id);
      byId.set(e.id, prev ? preferEntry(e, prev) : e);
    }
    list = [...byId.values()];

    // 3) 同一条物理路径上只留一条存活记录：ID 记录优先，其次较新的
    const byPath = new Map<string, NotebookEntry>();
    const pathRemap = new Map<string, string>();
    const losers = new Set<NotebookEntry>();
    for (const e of list) {
      if (e.deletedAt) continue;
      const key = physicalPathOf(e, list);
      const prev = byPath.get(key);
      if (!prev) {
        byPath.set(key, e);
        continue;
      }
      const win = preferEntry(e, prev);
      const lose = win === e ? prev : e;
      byPath.set(key, win);
      losers.add(lose);
      if (lose.id !== win.id) pathRemap.set(lose.id, win.id);
    }
    if (losers.size) {
      list = list.filter((e) => !losers.has(e));
      if (pathRemap.size) applyIdRemap(list, pathRemap);
    }

    // 4) 断掉的父记录 / 自指 / 父链成环
    const mapById = new Map(list.map((e) => [e.id, e]));
    for (const e of list) {
      if (!e.parentId) continue;
      if (e.parentId === e.id || !mapById.has(e.parentId)) {
        e.parentId = null;
        continue;
      }
      const seen = new Set<string>();
      let cur: NotebookEntry | undefined = e;
      let guard = 0;
      while (cur && guard <= list.length + 1) {
        if (seen.has(cur.id)) {
          if (cur.id === e.id) e.parentId = null;
          break;
        }
        seen.add(cur.id);
        cur = cur.parentId ? mapById.get(cur.parentId) : undefined;
        guard += 1;
      }
    }

    if (signature(list) === before) break;
  }
  return list.sort((a, b) => a.id.localeCompare(b.id));
}

function findByDisplay(display: string, list = entries || []) {
  const clean = normalizePath(display);
  if (!clean) return null;
  // 同名的旧目录残留优先让位给 ID 目录：后者才是改名 / 移动后的权威记录
  const hits = liveEntries(list).filter((e) => displayPathOf(e, list) === clean);
  return hits.find((e) => !e.legacy) || hits[0] || null;
}

function newId(list: NotebookEntry[]) {
  const taken = new Set(list.flatMap((e) => [e.id, e.seg]));
  for (let tries = 0; tries < 32; tries += 1) {
    const bytes = new Uint8Array(8);
    globalThis.crypto.getRandomValues(bytes);
    const id = `nb-${[...bytes].map((b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('')}`;
    if (!taken.has(id)) return id;
  }
  return `nb-${Date.now().toString(36).slice(-8).padStart(8, '0')}`;
}

async function readMap(): Promise<{ entries: NotebookEntry[]; existed: boolean }> {
  try {
    const raw = await readText(mapFile());
    if (!raw.trim()) return { entries: [], existed: true };
    const parsed = JSON.parse(raw) as MapFile;
    const list = Array.isArray(parsed.entries) ? parsed.entries.filter(isValidEntry).map(cloneEntry) : [];
    return { entries: list, existed: true };
  } catch {
    return { entries: [], existed: false };
  }
}

function serialize(list: NotebookEntry[]) {
  // 只在内存里的猜测记录绝不写进文件：它们随 Git 同步出去就会变成别的设备上
  // 挥之不去的「未命名-xxxx」，把同一批笔记拆成两份
  const sorted = list.filter((e) => !provisionalIds.has(e.id)).sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify(
    {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: nowIso(),
      entries: sorted,
    },
    null,
    2,
  );
}

export async function saveNotebookMap(): Promise<void> {
  const data = serialize(entries || []);
  writeChain = writeChain
    .catch(() => {
      /* 上一次写入失败不阻断这一次 */
    })
    .then(async () => {
      // 先写临时文件再改名：写到一半退出时，Git 侧也不会读到半截 JSON
      const tmp = `${mapFile()}.${Date.now().toString(36)}.tmp`;
      await writeText(tmp, data);
      try {
        await renamePath(tmp, mapFile());
      } catch {
        await writeText(mapFile(), data);
        await removePath(tmp).catch(() => {});
      }
    });
  return writeChain;
}

/**
 * 把磁盘上真实存在、但映射表里没有的目录补登记，并整理整张映射表。
 *
 * 旧版本、MCP、手动拷进仓库的笔记都可能是这种情况；可读目录名补登记成 legacy
 * 之后侧栏看到的就是目录名。反过来，legacy 目录如果已经从磁盘消失，说明它在
 * 别处被改名或删除，这条记录要留删除墓碑，避免留下空壳笔记本。墓碑而不是直接
 * 抹掉：空目录不走 Git，别的设备上残留的空目录下次对账又会把它登记回来并推上
 * 来，不落墓碑的话两边就会一直「一边丢掉、一边补登记」来回拉锯（提交前风控还
 * 会把「凭空少了记录」拦下来）。有了墓碑，对方对账时 tombPhysical 会挡住旧目录
 * 的重新登记，两台设备自己收敛。ID 目录即使暂时不存在也保留：空的 ID 笔记本
 * 不会跟着 Git 同步，另一台设备上还没建目录时也应该照常显示。
 *
 * diskDirs 把「磁盘上一个目录都没扫到、映射表里却还有活着的旧式记录」当成读盘
 * 不可靠：此时不做清理，免得一次读盘异常把所有旧笔记本都打成删除。
 *
 * 只有 nb-xxxxxxxx 目录却没有对应记录时（映射表还没同步下来、被旧版本覆盖了），
 * 只给它一条内存里的临时记录（provisional），绝不写进映射表——猜测一旦落盘并
 * 同步，就会在每台设备上长出「未命名-xxxx」的重复笔记本。
 *
 * recovered 是从 Git 历史里找回的真实记录：只在本地没有真实记录（或只有 legacy
 * 猜测）时补上，并且只收编磁盘上确实有目录的（以及它们在历史里的祖先），
 * 避免把早已删除的旧笔记本复活出来。
 */
function reconcile(
  list: NotebookEntry[],
  diskDirs: string[] | null,
  recovered: NotebookEntry[] = [],
): { entries: NotebookEntry[]; changed: boolean; provisional: Set<string> } {
  const before = signature(list);
  const work = list.map(cloneEntry);
  const dirs = diskDirs || [];

  if (recovered.length) {
    const want = new Set(
      dirs.map((d) => d.split('/').pop() || '').filter((raw) => ID_RE.test(raw)),
    );
    let grew = true;
    while (grew) {
      grew = false;
      for (const r of recovered) {
        if (want.has(r.id) && r.parentId && !want.has(r.parentId)) {
          want.add(r.parentId);
          grew = true;
        }
      }
    }
    const position = new Map(work.map((e, i) => [e.id, i]));
    for (const r of recovered) {
      if (!want.has(r.id)) continue;
      if (!ID_RE.test(r.id) || r.seg !== r.id || r.legacy || r.deletedAt) continue;
      const at = position.get(r.id);
      if (at !== undefined && !work[at].legacy) continue;
      const real: NotebookEntry = { ...cloneEntry(r), legacy: false };
      delete real.deletedAt;
      if (at !== undefined) {
        work[at] = real;
      } else {
        position.set(r.id, work.length);
        work.push(real);
      }
    }
  }

  let out = normalizeEntries(work);
  // 「一个目录都没扫到、表里却有活着的旧式记录」多半是读盘不可靠，不据此清理
  const hasLiveLegacy = out.some((e) => e.legacy && !e.deletedAt);
  if (diskDirs && (diskDirs.length > 0 || !hasLiveLegacy)) {
    const diskSet = new Set(diskDirs);
    const at = nowIso();
    let pruned = false;
    const kept: NotebookEntry[] = [];
    for (const e of out) {
      if (e.deletedAt || !e.legacy || diskSet.has(physicalPathOf(e, out))) {
        kept.push(e);
        continue;
      }
      // 旧版落盘的「未命名-xxxx」猜测记录不是真实笔记本，目录没了直接丢掉；
      // 真正旧式（可读目录名）的记录留删除墓碑，而不是抹掉（原因见函数说明）
      if (ID_RE.test(e.seg)) {
        pruned = true;
        continue;
      }
      e.deletedAt = at;
      e.updatedAt = at;
      kept.push(e);
      pruned = true;
    }
    if (pruned) out = normalizeEntries(kept);
  }

  const provisional = new Set<string>();
  const liveNow = () => liveEntries(out);
  const hasPhysical = (dir: string) => liveNow().some((e) => physicalPathOf(e, out) === dir);
  // 已经留下删除墓碑的物理路径不再重新登记：删掉笔记本后别的设备上残留的空目录
  // 不该让它以「未命名」的身份复活
  const tombPhysical = new Set(out.filter((e) => e.deletedAt).map((e) => physicalPathOf(e, out)));
  const sorted = [...dirs].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  for (const dir of sorted) {
    if (hasPhysical(dir) || tombPhysical.has(dir)) continue;
    const parentDir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
    const parent = parentDir ? liveNow().find((e) => physicalPathOf(e, out) === parentDir) : null;
    const rawName = dir.split('/').pop() || dir;
    if (ID_RE.test(rawName)) {
      // 有 nb- 目录却没有映射记录（映射表还没同步下来、被旧版本覆盖了……）：
      // 先放内存里显示成未命名，等真实记录到达后自动恢复成真正的名字。
      // 不标记 changed、不落盘。
      const taken = new Set(out.flatMap((e) => [e.id, e.seg]));
      const id = taken.has(rawName) ? newId(out) : rawName;
      out.push({
        id,
        name: `未命名-${rawName.slice(-4)}`,
        parentId: parent ? parent.id : null,
        seg: rawName,
        legacy: true,
        updatedAt: nowIso(),
      });
      provisional.add(id);
      continue;
    }
    // 可读目录名（旧版本 / 手动拷进来的笔记）仍然按 legacy 登记并落盘
    out.push({
      id: newId(out),
      name: rawName,
      parentId: parent ? parent.id : null,
      seg: rawName,
      legacy: true,
      updatedAt: nowIso(),
    });
  }

  const persisted = out.filter((e) => !provisional.has(e.id));
  const changed = signature(persisted) !== before;
  return { entries: out, changed, provisional };
}

export async function ensureNotebookMap(force = false): Promise<void> {
  if (!force && entries) return;
  if (loading) {
    await loading.catch(() => {});
    if (!force && entries) return;
  }
  loading = (async () => {
    if (force) await writeChain.catch(() => {});
    const notesDirExists = await exists(NOTES).catch(() => false);
    // notes/ 还没建好时不要凭「磁盘为空」删任何旧记录：bootstrap 之前的一次读取
    // 会把整张映射表清掉，重启后所有旧笔记本都会变成未命名 ID。
    if (!notesDirExists) {
      if (!entries) entries = (await readMap()).entries;
      return;
    }
    const diskDirs = await scanPhysicalDirs(NOTES).catch(() => null);
    const local = await readMap();

    // 映射表比磁盘「晚到」：有 nb- 目录，但本地映射表里没有对应 ID 记录（新电脑还没
    // 同步到映射表、映射表被旧版本覆盖了……）。先从 Git 历史里把真实记录找回来。
    const covered = new Set(
      liveEntries(local.entries)
        .filter((e) => !e.legacy)
        .map((e) => physicalPathOf(e, local.entries)),
    );
    const orphans = (diskDirs || []).filter((dir) => {
      const raw = dir.split('/').pop() || dir;
      return ID_RE.test(raw) && !covered.has(dir);
    });
    let recovered: NotebookEntry[] = [];
    if (orphans.length && historyLoader) {
      const key = [...orphans].sort().join('|');
      if (!recoveryMisses.has(key)) {
        const rows = await historyLoader().catch(() => null);
        if (rows) {
          recovered = rows.filter(isValidEntry).map(cloneEntry);
          // 历史读得到但没有可用的真实记录：同一批目录不再反复回查
          if (!recovered.length) recoveryMisses.add(key);
        }
      }
    }

    const merged = reconcile(local.entries, diskDirs, recovered);
    entries = merged.entries;
    provisionalIds = merged.provisional;
    if (merged.changed || !local.existed) await saveNotebookMap();
    // ID 笔记本以映射表为准：目录被误删（或旧版本搬目录时清掉了空父目录）时
    // 在本机补回来，本地文件夹和侧栏都应继续看得到这个空笔记本。
    for (const e of liveEntries(entries)) {
      if (e.legacy) continue;
      const dir = `${NOTES}/${physicalPathOf(e, entries)}`;
      if (!(await exists(dir))) await ensureDir(dir).catch(() => {});
    }
  })();
  try {
    await loading;
  } finally {
    loading = null;
  }
}

/** 侧栏用的显示路径列表（含暂时没有目录的空 ID 笔记本，不含删除墓碑） */
export async function listNotebookPaths(): Promise<string[]> {
  await ensureNotebookMap();
  const list = liveEntries();
  return [...new Set(list.map((e) => displayPathOf(e, entries!)).filter(Boolean))];
}

/** 扫描笔记时把物理路径翻译成显示笔记本；找不到映射返回 null，由调用方保留原值 */
export function notebookOfNotePath(noteRelPath: string): string | null {
  if (!entries) return null;
  const rel = noteRelPath.replace(/^notes\//, '');
  const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
  if (!dir) return '';
  const hit = liveEntries().find((e) => physicalPathOf(e, entries!) === dir);
  return hit ? displayPathOf(hit, entries!) : null;
}

/** 用户明确操作到一条临时猜测记录时，把它（连同父链）收编为正式记录，之后可以正常落盘 */
function adoptEntry(entry: NotebookEntry) {
  provisionalIds.delete(entry.id);
}

function adoptChain(entry: NotebookEntry | null, list = entries || []) {
  if (!entry) return;
  const byId = new Map(list.map((e) => [e.id, e]));
  let cur: NotebookEntry | undefined = entry;
  let guard = 0;
  while (cur && guard < 64) {
    provisionalIds.delete(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    guard += 1;
  }
}

function ensureChain(display: string, list: NotebookEntry[]) {
  const segs = normalizePath(display).split('/').filter(Boolean);
  let parentId: string | null = null;
  let prefix = '';
  let leaf: NotebookEntry | null = null;
  let changed = false;
  const hits: NotebookEntry[] = [];
  for (const name of segs) {
    prefix = prefix ? `${prefix}/${name}` : name;
    let hit = findByDisplay(prefix, list);
    if (!hit) {
      const id = newId(list);
      hit = {
        id,
        name,
        parentId,
        seg: id,
        legacy: false,
        updatedAt: nowIso(),
      };
      list.push(hit);
      changed = true;
    }
    hits.push(hit);
    parentId = hit.id;
    leaf = hit;
  }
  // 新笔记挂在一条只在内存里的猜测记录下面时，整条父链要跟着落盘，
  // 否则下次读映射表时找不到父记录，子笔记本会被挪到根目录
  if (changed) for (const h of hits) adoptChain(h, list);
  return { entry: leaf, changed };
}

/** 把显示路径翻译成物理目录（不含 notes/ 前缀）；没有记录就新建一条 ID 记录 */
export async function physicalNotebookDir(displayPath: string): Promise<string> {
  const clean = normalizePath(displayPath);
  if (!clean) return '';
  await ensureNotebookMap();
  const hit = findByDisplay(clean);
  if (hit) return physicalPathOf(hit, entries!);
  const created = ensureChain(clean, entries!);
  if (created.entry) {
    if (created.changed) await saveNotebookMap();
    return physicalPathOf(created.entry, entries!);
  }
  return '';
}

/** 新建（或补建）笔记本：映射表和磁盘目录都要落地，空笔记本刷新后才不会消失 */
export async function ensureNotebook(displayPath: string): Promise<void> {
  const clean = normalizePath(displayPath);
  if (!clean) return;
  // 改映射前先从磁盘重读：MCP 可能刚加了笔记本，直接覆盖会把它的记录抹掉
  await ensureNotebookMap(true);
  const created = ensureChain(clean, entries!);
  if (created.changed) await saveNotebookMap();
  if (created.entry) {
    await ensureDir(`${NOTES}/${physicalPathOf(created.entry, entries!)}`).catch(() => {});
  }
}

/** 物理目录改名；目标已经存在时退化成逐个文件搬运，宁可慢也不覆盖 */
async function relocateDir(fromRel: string, toRel: string) {
  if (!fromRel || !toRel || fromRel === toRel) return;
  const from = `${NOTES}/${fromRel}`;
  const to = `${NOTES}/${toRel}`;
  const had = await exists(from);
  await ensureDir(to.slice(0, to.lastIndexOf('/')));
  if (!had) {
    await ensureDir(to);
    return;
  }
  const moveFiles = async () => {
    const files = await listFiles(from);
    let failed = false;
    for (const file of files) {
      const rel = file.slice(from.length + 1);
      const slash = rel.lastIndexOf('/');
      const dirPart = slash >= 0 ? rel.slice(0, slash + 1) : '';
      const name = slash >= 0 ? rel.slice(slash + 1) : rel;
      const dot = name.lastIndexOf('.');
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : '';
      let target = `${to}/${rel}`;
      let i = 2;
      // 目标已有同名文件时另起名字，绝不覆盖、也绝不把源文件直接删掉
      while (await exists(target)) {
        target = `${to}/${dirPart}${stem} (${i})${ext}`;
        i += 1;
      }
      await ensureDir(target.slice(0, target.lastIndexOf('/')));
      try {
        await renamePath(file, target);
      } catch {
        try {
          await writeBinary(target, await readBinary(file));
        } catch {
          failed = true;
        }
      }
    }
    // 有文件没搬成功就保留原目录，宁可留下重复也不能丢数据
    if (!failed) await removePath(from).catch(() => {});
  };
  if (await exists(to)) {
    await moveFiles();
  } else {
    try {
      await renamePath(from, to);
    } catch {
      await moveFiles();
    }
  }
  // 不清理旧父目录：父目录本身是一个笔记本，空着也要留在磁盘和侧栏里。
  // （原先这里会删空目录，把子笔记本移走后父笔记本会整个消失。）
}

/** 旧目录升级成 ID 目录：只改自己这一层，子目录跟着父目录一起搬走 */
async function promoteEntry(entry: NotebookEntry) {
  if (!entry.legacy) return;
  // 用户主动改名 / 升级一条临时猜测记录：收编它和父链，让这条改动真正落盘
  adoptChain(entry, entries!);
  const oldPhysical = physicalPathOf(entry, entries!);
  entry.seg = entry.id;
  entry.legacy = false;
  const newPhysical = physicalPathOf(entry, entries!);
  await relocateDir(oldPhysical, newPhysical);
}

/**
 * 改名或移动笔记本。ID 笔记本只改映射表；旧笔记本会顺手升级成 ID 目录，
 * 这样从这一次改名开始就再也不会因为改名字而搬动文件。
 */
export async function renameNotebookPath(oldPath: string, newPath: string): Promise<void> {
  await ensureNotebookMap(true);
  const from = normalizePath(oldPath);
  const to = normalizePath(newPath);
  if (!from || !to || from === to || to.startsWith(`${from}/`)) return;
  const entry = findByDisplay(from);
  if (!entry) {
    await ensureNotebook(to);
    return;
  }
  const targetParent = to.includes('/') ? to.slice(0, to.lastIndexOf('/')) : '';
  const targetName = to.split('/').pop() || '';
  if (!targetName) return;
  const currentParent = parentDisplayPathOf(entry, entries!);
  let changed = false;
  if (entry.legacy) {
    await promoteEntry(entry);
    changed = true;
  }
  const currentPhysical = physicalPathOf(entry, entries!);
  if (targetParent !== currentParent) {
    const parent = targetParent ? ensureChain(targetParent, entries!).entry : null;
    // 目标父路径要是临时猜测记录，收编后记录才能一起落盘
    if (parent) adoptChain(parent, entries!);
    entry.parentId = parent ? parent.id : null;
    changed = true;
  }
  if (entry.name !== targetName) {
    entry.name = targetName;
    changed = true;
  }
  if (!changed) return;
  entry.updatedAt = nowIso();
  await relocateDir(currentPhysical, physicalPathOf(entry, entries!));
  await saveNotebookMap();
}

/** 删除笔记本：自身和子树都留删除墓碑，物理目录一并清掉 */
export async function deleteNotebookPath(displayPath: string): Promise<void> {
  await ensureNotebookMap(true);
  const root = findByDisplay(displayPath);
  if (!root) return;
  const ids = new Set([root.id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of entries!) {
      if (e.parentId && ids.has(e.parentId) && !ids.has(e.id)) {
        ids.add(e.id);
        grew = true;
      }
    }
  }
  const dirs = entries!
    .filter((e) => ids.has(e.id))
    .map((e) => physicalPathOf(e, entries!))
    .sort((a, b) => b.split('/').length - a.split('/').length);
  const at = nowIso();
  for (const e of entries!) {
    if (!ids.has(e.id)) continue;
    // 删掉的可能是只在内存里的猜测记录：先收编，墓碑才能落盘，删完不会又冒出来
    adoptEntry(e);
    e.deletedAt = at;
    e.updatedAt = at;
  }
  await saveNotebookMap();
  for (const dir of dirs) {
    const abs = `${NOTES}/${dir}`;
    if (await exists(abs)) {
      await removePath(abs).catch(() => {});
      // 同样不动父目录：删除子笔记本不应连带删掉空的父笔记本
    }
  }
}

/** 设置页的「刷新笔记本索引」：把所有旧目录一次性升级成 ID 目录 */
export async function migrateLegacyNotebooks(): Promise<number> {
  await ensureNotebookMap(true);
  const list = entries!
    // 只在内存里的猜测记录本来就是 nb- 目录，没有可升级的旧目录，也不该借此落盘
    .filter((e) => e.legacy && !e.deletedAt && !provisionalIds.has(e.id))
    .slice()
    .sort((a, b) => displayPathOf(a, entries!).split('/').length - displayPathOf(b, entries!).split('/').length);
  let count = 0;
  for (const entry of list) {
    if (!entry.legacy || entry.deletedAt) continue;
    // 另一台设备可能已经把这本笔记本升级成 ID 目录并同步过来了（映射表同名、
    // 但物理目录是 nb-xxxx）。这时本机的旧目录再升级就会变成第二个 ID 目录，
    // 所以改成把旧目录里的文件并进既有 ID 目录，旧记录留墓碑即可。
    const display = displayPathOf(entry, entries!);
    const target = liveEntries(entries!).find(
      (e) => e.id !== entry.id && !e.legacy && displayPathOf(e, entries!) === display,
    );
    if (target) {
      const oldRel = physicalPathOf(entry, entries!);
      const targetRel = physicalPathOf(target, entries!);
      if (oldRel !== targetRel) {
        await relocateDir(oldRel, targetRel);
        // 没搬干净就保留旧记录，下次刷新再试，宁可重复也不能丢文件
        if (await exists(`${NOTES}/${oldRel}`)) continue;
      }
      // 旧记录改用目标记录的目录段：它的子笔记本计算物理路径时会跟着落到 ID 目录里，
      // 不会再去旧名字目录下新建一个空目录。
      adoptEntry(entry);
      entry.seg = target.seg;
      entry.deletedAt = nowIso();
      entry.updatedAt = nowIso();
      await saveNotebookMap();
      count += 1;
      continue;
    }
    await promoteEntry(entry);
    entry.updatedAt = nowIso();
    // 每升级一个就落盘：中途退出时磁盘和映射表不会错位
    await saveNotebookMap();
    count += 1;
  }
  return count;
}

function parseMapText(raw: string): NotebookEntry[] | null {
  try {
    const parsed = JSON.parse(raw) as MapFile;
    if (!Array.isArray(parsed.entries)) return null;
    return parsed.entries.filter(isValidEntry).map(cloneEntry);
  } catch {
    return null;
  }
}

/**
 * 合并两边的映射表：同一条记录按 preferEntry 决出胜者（真实记录压过「未命名」猜测，
 * 同类以 updatedAt 较新的为准），合并结果再过一遍 normalizeEntries。
 *
 * 这样即使某台设备（旧版本、映射表被覆盖）往仓库写了「未命名-xxxx」的猜测记录，
 * 和真实记录合并时也会被直接丢掉，而不是被并集原样保留、再同步回所有设备。
 */
export function mergeNotebookJson(ours: string, theirs: string): string | null {
  const a = parseMapText(ours);
  const b = parseMapText(theirs);
  if (!a || !b) return null;
  const map = new Map<string, NotebookEntry>();
  for (const entry of [...a, ...b]) {
    const prev = map.get(entry.id);
    map.set(entry.id, prev ? preferEntry(entry, prev) : entry);
  }
  const merged = normalizeEntries([...map.values()]);
  return JSON.stringify(
    {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: nowIso(),
      entries: merged,
    },
    null,
    2,
  );
}

/**
 * 升级自旧版本时的一次性自愈：旧版本 0.1.27 及更早的 reconcile 发现 legacy（可读
 * 目录名）记录的物理目录已经不在时，会把它从映射表里直接抹掉、不留墓碑。本机工作区
 * 可能刚好停在这个状态（相对 Git 里的上一份映射表「凭空少了记录」），提交前风控会
 * 一直把它当成异常改动拦下来，而新版本的对账也已经找不到这条记录可补墓碑。
 *
 * 这里对照上一份映射表（HEAD 里的内容）把这类已经消失的旧式记录补成删除墓碑：
 * 仅当它是 legacy、不是「未命名」猜测记录、且物理目录确实不存在时才补；真实 ID
 * 记录消失、目录还在、或者同路径已经有墓碑都不补。补完返回补上的条数。
 */
export async function tombstoneLostLegacyRecords(previousText: string | null | undefined): Promise<number> {
  if (!previousText) return 0;
  await ensureNotebookMap();
  const prev = parseMapText(previousText);
  const cur = entries || [];
  if (!prev || !prev.length || !cur.length) return 0;
  const have = new Set(cur.map((e) => e.id));
  const now = nowIso();
  let added = 0;
  for (const p of prev) {
    if (have.has(p.id) || p.deletedAt) continue;
    if (!p.legacy || ID_RE.test(p.seg)) continue;
    // 父记录也不在表里时算不准物理路径，保守跳过，交给风控
    if (p.parentId && !cur.some((e) => e.id === p.parentId)) continue;
    const probe = [...cur, p];
    const dir = physicalPathOf(p, probe);
    if (!dir) continue;
    if (await exists(`${NOTES}/${dir}`)) continue;
    if (cur.some((e) => e.deletedAt && physicalPathOf(e, probe) === dir)) continue;
    cur.push({ ...cloneEntry(p), updatedAt: now, deletedAt: now });
    have.add(p.id);
    added += 1;
  }
  if (added) {
    entries = cur;
    await saveNotebookMap();
  }
  return added;
}
