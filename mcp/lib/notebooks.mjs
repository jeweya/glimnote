/**
 * MCP 侧的笔记本映射表。
 *
 * 和桌面端共用同一个 .glimnote/notebooks.json：界面里看到的「工作/项目」
 * 是显示路径，磁盘上对应的目录可能是 nb-xxxxxxxx。MCP 读写笔记时必须先翻译，
 * 否则会把 ID 目录当成笔记本名返回，甚至重新建出可读名字的旧目录。
 *
 * 每次调用都重新读文件：MCP 是独立进程，桌面端随时可能改名或新建笔记本。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const NOTES_DIR = 'notes';
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_RE = /^nb-[a-z0-9]{8}$/;

const clone = (e) => ({
  id: e.id,
  name: e.name,
  parentId: typeof e.parentId === 'string' && e.parentId ? e.parentId : null,
  seg: e.seg,
  legacy: Boolean(e.legacy),
  updatedAt: e.updatedAt,
  ...(e.deletedAt ? { deletedAt: e.deletedAt } : {}),
});

const valid = (e) =>
  Boolean(e && typeof e.id === 'string' && e.id && typeof e.name === 'string' && typeof e.seg === 'string' && e.seg);

function normalizePath(input) {
  return String(input || '')
    .split('/')
    .map((seg) => seg.trim().replace(/[\\/:*?"<>|]/g, '-').slice(0, 80))
    .filter(Boolean)
    .join('/');
}

function nowIso() {
  return new Date().toISOString();
}

function newId(list) {
  const taken = new Set(list.flatMap((e) => [e.id, e.seg]));
  for (let i = 0; i < 32; i += 1) {
    const bytes = randomBytes(8);
    const id = `nb-${[...bytes].map((b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('')}`;
    if (!taken.has(id)) return id;
  }
  return `nb-${Date.now().toString(36).slice(-8).padStart(8, '0')}`;
}

function chainOf(entry, list) {
  const out = [];
  const byId = new Map(list.map((e) => [e.id, e]));
  let cur = entry;
  let guard = 0;
  while (cur && guard < 64) {
    out.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    guard += 1;
  }
  return out;
}

const displayOfEntry = (entry, list) =>
  chainOf(entry, list)
    .map((e) => e.name)
    .join('/');

const physicalOfEntry = (entry, list) =>
  chainOf(entry, list)
    .map((e) => e.seg)
    .join('/');

const live = (list) => list.filter((e) => !e.deletedAt);

/**
 * 同一条记录出现两个版本时谁说了算：真实（非 legacy）记录压过猜测记录，
 * 同类以 updatedAt 较新的为准，时间相同用内容做稳定兜底（与桌面端 preferEntry 一致）。
 */
const prefer = (a, b) => {
  if (Boolean(a.legacy) !== Boolean(b.legacy)) return a.legacy ? b : a;
  const ta = a.updatedAt || '';
  const tb = b.updatedAt || '';
  if (ta !== tb) return ta > tb ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
};

/** 按 oldId → newId 把记录与 parentId 一起改道 */
function applyRemap(list, remap) {
  if (!remap.size) return;
  const resolve = (id) => {
    let cur = id;
    const seen = new Set([cur]);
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
 * 与桌面端 normalizeEntries 保持同一套规则：旧版 reconcile 给 nb- 目录造的猜测记录
 * （随机 id + seg 是真实目录名）把 id 改回目录名；同 id、同物理路径只留权威记录，
 * 被丢弃记录的子记录改挂到留下的那条。幂等，重复执行结果不变。
 */
function normalizeEntries(input) {
  let list = input.map(clone);
  for (let round = 0; round < 8; round += 1) {
    const before = list
      .map((e) => JSON.stringify(clone(e)))
      .sort()
      .join('\n');

    const dirRemap = new Map();
    for (const e of list) {
      if (e.legacy && ID_RE.test(e.seg) && e.id !== e.seg && !dirRemap.has(e.id)) {
        dirRemap.set(e.id, e.seg);
      }
    }
    if (dirRemap.size) applyRemap(list, dirRemap);

    const byId = new Map();
    for (const e of list) {
      const prev = byId.get(e.id);
      byId.set(e.id, prev ? prefer(e, prev) : e);
    }
    list = [...byId.values()];

    const byPath = new Map();
    const pathRemap = new Map();
    const losers = new Set();
    for (const e of list) {
      if (e.deletedAt) continue;
      const key = physicalOfEntry(e, list);
      const prev = byPath.get(key);
      if (!prev) {
        byPath.set(key, e);
        continue;
      }
      const win = prefer(e, prev);
      const lose = win === e ? prev : e;
      byPath.set(key, win);
      losers.add(lose);
      if (lose.id !== win.id) pathRemap.set(lose.id, win.id);
    }
    if (losers.size) {
      list = list.filter((e) => !losers.has(e));
      if (pathRemap.size) applyRemap(list, pathRemap);
    }

    const ids = new Set(list.map((e) => e.id));
    for (const e of list) {
      if (e.parentId && (e.parentId === e.id || !ids.has(e.parentId))) e.parentId = null;
    }

    const after = list
      .map((e) => JSON.stringify(clone(e)))
      .sort()
      .join('\n');
    if (after === before) break;
  }
  return list.sort((a, b) => a.id.localeCompare(b.id));
}

export function createNotebookMap(root) {
  const notesAbs = path.join(root, NOTES_DIR);
  const mapAbs = path.join(root, '.glimnote', 'notebooks.json');

  async function exists(full) {
    try {
      await fs.access(full);
      return true;
    } catch {
      return false;
    }
  }

  async function readMap() {
    try {
      const raw = await fs.readFile(mapAbs, 'utf8');
      if (!raw.trim()) return [];
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed?.entries) ? parsed.entries.filter(valid).map(clone) : [];
      return list;
    } catch {
      return [];
    }
  }

  async function saveMap(list) {
    // 只在内存里的临时记录（_provisional）绝不落盘：写进映射表并同步后，
    // 别的设备上会多出一批「未命名-xxxx」的重复笔记本
    const kept = list.filter((e) => !e._provisional);
    const data = JSON.stringify(
      {
        schemaVersion: 1,
        updatedAt: nowIso(),
        entries: [...kept].sort((a, b) => a.id.localeCompare(b.id)),
      },
      null,
      2,
    );
    await fs.mkdir(path.dirname(mapAbs), { recursive: true });
    const tmp = path.join(
      path.dirname(mapAbs),
      `.notebooks.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`,
    );
    await fs.writeFile(tmp, data, 'utf8');
    try {
      await fs.rename(tmp, mapAbs);
    } catch {
      await fs.writeFile(mapAbs, data, 'utf8');
      await fs.unlink(tmp).catch(() => {});
    }
  }

  async function scanDirs(dir = notesAbs, prefix = '', out = []) {
    let list = [];
    try {
      list = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return out;
    }
    for (const item of list) {
      const name = item.name;
      if (!name || name.startsWith('.')) continue;
      const full = path.join(dir, name);
      const st = item.isDirectory() ? item : await fs.stat(full).catch(() => null);
      if (!st || !st.isDirectory()) continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      out.push(rel);
      await scanDirs(full, rel, out);
    }
    return out;
  }

  function reconcile(list, diskDirs) {
    const fingerprint = (items) =>
      items
        .filter((e) => !e._provisional)
        .map((e) => JSON.stringify(clone(e)))
        .sort()
        .join('\n');
    const before = fingerprint(list);
    const diskSet = new Set(diskDirs);
    let out = normalizeEntries(list);
    const surviving = out.filter((e) => {
      if (e.deletedAt || !e.legacy) return true;
      return diskSet.has(physicalOfEntry(e, out));
    });
    if (surviving.length !== out.length) out = normalizeEntries(surviving);

    const hasPhysical = (dir) => live(out).some((e) => physicalOfEntry(e, out) === dir);
    // 已经留下删除墓碑的物理路径不再重新登记，残留空目录不让已删笔记本以「未命名」复活
    const tombPhysical = new Set(out.filter((e) => e.deletedAt).map((e) => physicalOfEntry(e, out)));
    const sorted = [...diskDirs].sort(
      (a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b),
    );
    for (const dir of sorted) {
      if (hasPhysical(dir) || tombPhysical.has(dir)) continue;
      const parentDir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
      const parent = parentDir ? live(out).find((e) => physicalOfEntry(e, out) === parentDir) : null;
      const rawName = dir.split('/').pop() || dir;
      if (ID_RE.test(rawName)) {
        // 只有 nb- 目录、还没有映射记录：只放内存里当临时记录，等真实记录到达自动恢复真名。
        // 不标记 changed、不落盘 —— 与桌面端保持一致，猜测绝不写进 notebooks.json。
        const taken = new Set(out.flatMap((e) => [e.id, e.seg]));
        const id = taken.has(rawName) ? newId(out) : rawName;
        out.push({
          id,
          name: `未命名-${rawName.slice(-4)}`,
          parentId: parent ? parent.id : null,
          seg: rawName,
          legacy: true,
          updatedAt: nowIso(),
          _provisional: true,
        });
        continue;
      }
      // 可读目录名（旧版本 / 手动拷进来的笔记）仍按 legacy 登记并落盘
      out.push({
        id: newId(out),
        name: rawName,
        parentId: parent ? parent.id : null,
        seg: rawName,
        legacy: true,
        updatedAt: nowIso(),
      });
    }
    return { list: out, changed: fingerprint(out) !== before };
  }

  async function load() {
    const existsNotes = await exists(notesAbs);
    const local = await readMap();
    if (!existsNotes) return local;
    const diskDirs = await scanDirs();
    const result = reconcile(local, diskDirs);
    if (result.changed) await saveMap(result.list);
    return result.list;
  }

  function findDisplay(list, display) {
    const clean = normalizePath(display);
    if (!clean) return null;
    const hits = live(list).filter((e) => displayOfEntry(e, list) === clean);
    return hits.find((e) => !e.legacy) || hits[0] || null;
  }

  function ensureChain(list, display) {
    const segs = normalizePath(display).split('/').filter(Boolean);
    let parentId = null;
    let prefix = '';
    let leaf = null;
    let changed = false;
    const hits = [];
    for (const name of segs) {
      prefix = prefix ? `${prefix}/${name}` : name;
      let hit = findDisplay(list, prefix);
      if (!hit) {
        const id = newId(list);
        hit = { id, name, parentId, seg: id, legacy: false, updatedAt: nowIso() };
        list.push(hit);
        changed = true;
      }
      hits.push(hit);
      parentId = hit.id;
      leaf = hit;
    }
    // 新建的笔记挂在临时记录下面时，整条父链要一起落盘，否则 parentId 在别的设备上找不到父记录
    if (changed) for (const h of hits) delete h._provisional;
    return { entry: leaf, changed };
  }

  let entries = [];

  return {
    async reload() {
      entries = await load();
      return entries;
    },
    /** 扫描笔记前调用：保证 entries 是最新的 */
    get entries() {
      return entries;
    },
    async list() {
      entries = await load();
      return [...new Set(live(entries).map((e) => displayOfEntry(e, entries)).filter(Boolean))];
    },
    /** 显示笔记本名 → 物理目录（相对 notes/）；没有记录就补一条 ID 记录 */
    async physicalDir(notebook) {
      const clean = normalizePath(notebook);
      if (!clean) return '';
      entries = await load();
      const hit = findDisplay(entries, clean);
      if (hit) return physicalOfEntry(hit, entries);
      const created = ensureChain(entries, clean);
      if (!created.entry) return '';
      if (created.changed) await saveMap(entries);
      return physicalOfEntry(created.entry, entries);
    },
    /**
     * 给 scanNotes 用：先 reload，再逐条翻译。
     * 一次扫描里别为每篇笔记重读一遍映射表。
     */
    async translateNotes(notes) {
      entries = await load();
      const cache = new Map();
      for (const note of notes) {
        const rel = String(note.path || '').replace(/^notes\//, '');
        const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
        if (!cache.has(dir)) {
          const hit = live(entries).find((e) => physicalOfEntry(e, entries) === dir);
          cache.set(dir, hit ? displayOfEntry(hit, entries) : null);
        }
        const display = cache.get(dir);
        if (display !== null) note.notebook = display;
      }
      return notes;
    },
  };
}
