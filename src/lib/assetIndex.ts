/**
 * 资源登记表：assets/ 下每个文件的元数据（大小、是否上传过、云端地址、引用情况）。
 *
 * 存在 .glimnote/assets-index.json —— 这个目录会跟着 Git 同步，换一台设备登录
 * 同一个仓库也能看到哪些图片传过七牛云、各被哪几篇笔记引用。只有「本机现在还有
 * 没有这个文件」不写进表里：它按当前目录当场判断，换设备不会误报。
 *
 * 引用信息按「笔记 id → 链接次数」记在每条资源下面，由 assetRefs.ts 增量维护：
 * 正文里删掉图片链接后，这里对应的记录也会跟着消失，存储管理不必每次重扫全文。
 *
 * 两台设备同时改表时由 mergeAssetsIndexJson 按条目合并，避免为一张 JSON 生成
 * 冲突副本；合并结果里的引用计数可能暂时重复，各设备启动后会全量校对一次。
 */
import { ROOT, listFiles, pathSize, readText, removePath, writeText } from './storage';

export const INDEX_ASSETS_DIR = `${ROOT}/assets`;
const INDEX_PATH = `${ROOT}/.glimnote/assets-index.json`;
/** 老版本把表放在本机目录里，第一次读到时搬进同步区 */
const LEGACY_INDEX_PATH = `${ROOT}/.glimnote/local/assets-index.json`;
const INDEX_VERSION = 4;
const GROUP_NAME_MAX = 60;
const GROUP_NOTE_MAX = 2000;
const GROUP_CAPTION_MAX = 20;
/** 更老版本把「已上传」记录存在 localStorage，读到后搬进表里 */
const LEGACY_UPLOADED_KEY = 'glimnote.assets.uploaded';
/** 两次全量对账之间的最短间隔：应用内的增删会直接改表，这里只兜底外部改动 */
const RECONCILE_TTL = 5 * 60 * 1000;
/** 被「从列表移除」的云端记录保留一段时间，方便合并时压掉另一台设备的旧副本 */
const FORGOTTEN_TTL = 30 * 24 * 60 * 60 * 1000;

export type AssetRefs = Record<string, number>;

/** 素材库的分类：单选树，靠 parentId 组成多级目录；id 稳定，改名不会丢归属 */
export interface MediaCategory {
  id: string;
  name: string;
  parentId?: string;
  updatedAt: string;
}

/**
 * 图组：同一对象的一组关联图片（不同角度、颜色、规格等）。
 * 同时充当素材库里的「文件夹」：靠 parentId 组成多级目录，可以装图片和子文件夹。
 * 只是素材之间的关联关系，不复制文件、不改文件名，也不影响笔记里的链接。
 */
export interface MediaGroup {
  id: string;
  name: string;
  /** 上级文件夹；为空表示在素材库根目录 */
  parentId?: string;
  /** 整组说明，例如这组图是什么、用在哪、主图选哪张 */
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssetEntry {
  /** 相对仓库根：assets/年/月/哈希-名.png */
  rel: string;
  /** 字节；本机副本已删除但云端还在时保留上传时的大小 */
  size: number;
  /** 本机仓库里现在是否还有这个文件（false 表示只在七牛云上） */
  local: boolean;
  uploaded?: string;
  uploadedAt?: string;
  /** 笔记 id → 这篇笔记里指向本资源的链接数；空对象表示没人引用 */
  refs: AssetRefs;
  /** ---------- 素材库附加信息（v3 起） ---------- */
  /** 用户改过的展示名；为空时沿用文件名 */
  title?: string;
  /** 备注 */
  note?: string;
  tags: string[];
  categoryId?: string;
  favorite?: boolean;
  /** 第一次进入素材库的时间 */
  addedAt?: string;
  /** 附加信息最后一次改动时间，多设备合并时用它判断谁更新 */
  metaAt?: string;
  /** ---------- 图组（v4 起，一张图最多属于一个组） ---------- */
  groupId?: string;
  /** 组内顺序；第一张就是封面 */
  groupOrder?: number;
  /** 组内短说明，例如「正面 / 红色款 / 64GB」 */
  groupCaption?: string;
}

interface StoredEntry {
  size?: number;
  uploaded?: string;
  uploadedAt?: string;
  /** 用户点过「从列表移除」的时间：比上传时间新就不再显示云端地址 */
  forgottenAt?: string;
  refs?: AssetRefs;
  title?: string;
  note?: string;
  tags?: string[];
  categoryId?: string;
  favorite?: boolean;
  addedAt?: string;
  metaAt?: string;
  groupId?: string;
  groupOrder?: number;
  groupCaption?: string;
}

interface IndexFile {
  v: number;
  updatedAt: string;
  assets: Record<string, StoredEntry>;
  categories: MediaCategory[];
  groups: MediaGroup[];
}

let cache: Map<string, AssetEntry> | null = null;
let lastReconcile = 0;
/** 读到的还是本机旧表：写新表成功后把它删掉 */
let legacySource = false;
/** 所有写表操作串成一条链，避免两个操作同时读改写同一个 JSON */
let writeChain: Promise<void> = Promise.resolve();

function toEntry(rel: string, stored: StoredEntry, local: boolean): AssetEntry {
  const refs: AssetRefs = {};
  for (const [noteId, count] of Object.entries(stored.refs || {})) {
    if (typeof count === 'number' && count > 0) refs[noteId] = count;
  }
  return {
    rel,
    size: typeof stored.size === 'number' && stored.size > 0 ? stored.size : 0,
    local,
    ...(stored.uploaded ? { uploaded: stored.uploaded } : {}),
    ...(stored.uploadedAt ? { uploadedAt: stored.uploadedAt } : {}),
    refs,
    ...(stored.title ? { title: stored.title } : {}),
    ...(stored.note ? { note: stored.note } : {}),
    tags: cleanTags(stored.tags),
    ...(stored.categoryId ? { categoryId: stored.categoryId } : {}),
    ...(stored.favorite ? { favorite: true } : {}),
    ...(stored.addedAt ? { addedAt: stored.addedAt } : {}),
    ...(stored.metaAt ? { metaAt: stored.metaAt } : {}),
    ...(stored.groupId ? { groupId: stored.groupId } : {}),
    ...(typeof stored.groupOrder === 'number' ? { groupOrder: stored.groupOrder } : {}),
    ...(stored.groupCaption ? { groupCaption: stored.groupCaption } : {}),
  };
}

const TAG_MAX = 24;
const TAG_COUNT_MAX = 30;

/** 标签统一去空白、去重、限长；顺手挡掉只由空白组成的标签 */
export function cleanTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim().slice(0, TAG_MAX);
    if (!tag || out.includes(tag)) continue;
    out.push(tag);
    if (out.length >= TAG_COUNT_MAX) break;
  }
  return out;
}

function cleanCategories(list: unknown): MediaCategory[] {
  if (!Array.isArray(list)) return [];
  const out: MediaCategory[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<MediaCategory>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 60) : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name,
      ...(typeof item.parentId === 'string' && item.parentId && item.parentId !== id
        ? { parentId: item.parentId }
        : {}),
      updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : new Date().toISOString(),
    });
  }
  // 父级不存在时提成顶层，避免分类树里出现永远展开不了的孤儿
  const ids = new Set(out.map((item) => item.id));
  return out.map((item) => (item.parentId && !ids.has(item.parentId) ? { ...item, parentId: undefined } : item));
}

export function cleanGroupCaption(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const text = raw.trim().slice(0, GROUP_CAPTION_MAX);
  return text || undefined;
}

function cleanGroups(list: unknown): MediaGroup[] {
  if (!Array.isArray(list)) return [];
  const out: MediaGroup[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<MediaGroup>;
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 80) : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, GROUP_NAME_MAX) : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const note = typeof item.note === 'string' ? item.note.trim().slice(0, GROUP_NOTE_MAX) : '';
    const parentId =
      typeof item.parentId === 'string' ? item.parentId.trim().slice(0, 80) : '';
    const now = new Date().toISOString();
    out.push({
      id,
      name,
      ...(parentId && parentId !== id ? { parentId } : {}),
      ...(note ? { note } : {}),
      createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : now,
      updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : now,
    });
  }
  // 父级不存在或指成环时退回根目录，避免文件夹树里出现永远进不去的孤儿
  const byId = new Map(out.map((item) => [item.id, item]));
  for (const item of out) {
    if (!item.parentId) continue;
    if (!byId.has(item.parentId)) {
      delete item.parentId;
      continue;
    }
    const seen = new Set([item.id]);
    let parent: string | undefined = item.parentId;
    while (parent) {
      if (seen.has(parent)) {
        delete item.parentId;
        break;
      }
      seen.add(parent);
      parent = byId.get(parent)?.parentId;
    }
  }
  return out;
}

/**
 * 清理图组关系：成员指向不存在的组时把归属摘掉；
 * 组内序号重排成 0..n-1，第一张就是封面。多设备合并后也靠它兜底。
 * 组本身就是文件夹，允许为空或只放一张图，不再按成员数自动解散。
 */
function normalizeGroups(
  assets: Record<string, StoredEntry>,
  groups: MediaGroup[],
): { groups: MediaGroup[]; changed: boolean; touched: string[] } {
  const touched = new Set<string>();
  const byId = new Map(groups.map((group) => [group.id, group]));
  for (const [rel, entry] of Object.entries(assets)) {
    if (entry.groupId && !byId.has(entry.groupId)) {
      delete entry.groupId;
      delete entry.groupOrder;
      delete entry.groupCaption;
      touched.add(rel);
    }
  }

  const members = new Map<string, { rel: string; order: number }[]>();
  for (const [rel, entry] of Object.entries(assets)) {
    if (!entry.groupId) continue;
    const list = members.get(entry.groupId) || [];
    list.push({ rel, order: typeof entry.groupOrder === 'number' ? entry.groupOrder : Number.MAX_SAFE_INTEGER });
    members.set(entry.groupId, list);
  }

  for (const group of groups) {
    const list = members.get(group.id) || [];
    list.sort((a, b) => a.order - b.order || a.rel.localeCompare(b.rel));
    list.forEach((row, index) => {
      const entry = assets[row.rel];
      if (!entry) return;
      if (entry.groupOrder !== index) {
        entry.groupOrder = index;
        touched.add(row.rel);
      }
    });
  }
  return { groups, changed: touched.size > 0, touched: [...touched] };
}

/** 老版本存在 localStorage 里的上传记录：搬进登记表后就地删掉 */
function takeLegacyUploaded(): Record<string, { url: string; at?: string; size?: number }> {
  try {
    const raw = localStorage.getItem(LEGACY_UPLOADED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, { url: string; at?: string; size?: number }> = {};
    for (const [rel, value] of Object.entries(parsed || {})) {
      const item = value as { url?: unknown; at?: unknown; size?: unknown } | null;
      if (!item || typeof item.url !== 'string' || !item.url) continue;
      out[rel] = {
        url: item.url,
        ...(typeof item.at === 'string' ? { at: item.at } : {}),
        ...(typeof item.size === 'number' && item.size > 0 ? { size: item.size } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

async function parseIndex(
  text: string,
): Promise<{
  assets: Record<string, StoredEntry>;
  categories: MediaCategory[];
  groups: MediaGroup[];
} | null> {
  try {
    const parsed = JSON.parse(text) as Partial<IndexFile> | null;
    if (parsed && typeof parsed === 'object' && parsed.assets && typeof parsed.assets === 'object') {
      return {
        assets: parsed.assets,
        categories: cleanCategories(parsed.categories),
        groups: cleanGroups(parsed.groups),
      };
    }
  } catch {
    /* 表不存在或坏掉：交给调用方从空白开始 */
  }
  return null;
}

/** 分类表：和资源记录存在同一个 JSON 里，同步、合并都走同一条通道 */
let categoryCache: MediaCategory[] | null = null;
/** 图组表：同样随 assets-index.json 同步 */
let groupCache: MediaGroup[] | null = null;

async function readIndex(): Promise<IndexFile> {
  let parsed: {
    assets: Record<string, StoredEntry>;
    categories: MediaCategory[];
    groups: MediaGroup[];
  } | null = null;
  try {
    parsed = await parseIndex(await readText(INDEX_PATH));
  } catch {
    /* 没有这张表 */
  }
  if (!parsed) {
    try {
      parsed = await parseIndex(await readText(LEGACY_INDEX_PATH));
      if (parsed) legacySource = true;
    } catch {
      /* 也没有旧表 */
    }
  }
  const index: IndexFile = {
    v: INDEX_VERSION,
    updatedAt: '',
    assets: parsed?.assets || {},
    categories: parsed?.categories || [],
    groups: parsed?.groups || [],
  };
  // 第一次读到表时把分类装进缓存；之后分类由 saveMediaCategories 主动维护
  if (categoryCache === null) categoryCache = index.categories;
  if (groupCache === null) groupCache = index.groups;

  const legacy = takeLegacyUploaded();
  for (const [rel, value] of Object.entries(legacy)) {
    const entry = index.assets[rel] || {};
    if (!entry.uploaded) {
      entry.uploaded = value.url;
      entry.uploadedAt = value.at || '';
    }
    if (!entry.size && value.size) entry.size = value.size;
    index.assets[rel] = entry;
  }
  return index;
}

function writeIndex(index: IndexFile): Promise<void> {
  index.v = INDEX_VERSION;
  index.updatedAt = new Date().toISOString();
  index.categories = categoryCache || index.categories || [];
  index.groups = groupCache || index.groups || [];
  const body = JSON.stringify(index);
  writeChain = writeChain
    .catch(() => {
      /* 上一次写失败不能堵住后面的写入 */
    })
    .then(() => writeText(INDEX_PATH, body))
    .then(async () => {
      // 老记录已经落进表里，这时候才删旧数据，避免写盘失败丢东西
      try {
        localStorage.removeItem(LEGACY_UPLOADED_KEY);
      } catch {
        /* 隐私模式下 localStorage 可能不可用 */
      }
      if (legacySource) {
        legacySource = false;
        await removePath(LEGACY_INDEX_PATH).catch(() => {});
      }
    });
  return writeChain;
}

/** 所有「读表 → 改表 → 写表」排进同一条链：上传、删除、对账、引用更新可能同时发生 */
let opChain: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = opChain.then(task, task);
  opChain = next.catch(() => {
    /* 上一次失败不能堵住后面的操作 */
  });
  return next;
}

async function runMutate(
  fn: (assets: Record<string, StoredEntry>, groups: MediaGroup[]) => string[] | null,
  localHint?: boolean,
): Promise<void> {
  const index = await readIndex();
  const result = fn(index.assets, index.groups);
  // 顺手整理文件夹关系（成员排序、无效的上级指针）
  const normalized = normalizeGroups(index.assets, index.groups);
  index.groups = normalized.groups;
  if (groupCache !== null) groupCache = [...normalized.groups];
  // null = 没变化；[] = 强制落盘（例如只改了分类/图组表）
  if (result === null && !normalized.changed) return;
  await writeIndex(index);
  if (!cache) return;
  for (const rel of new Set([...(result || []), ...normalized.touched])) {
    const stored = index.assets[rel];
    if (!stored) {
      cache.delete(rel);
      continue;
    }
    const prev = cache.get(rel);
    cache.set(rel, toEntry(rel, stored, localHint === undefined ? Boolean(prev?.local) : localHint));
  }
}

/** 读改写一条记录；fn 返回 null 表示没变化，不落盘 */
function mutate(
  fn: (assets: Record<string, StoredEntry>, groups: MediaGroup[]) => string[] | null,
  localHint?: boolean,
): Promise<void> {
  return enqueue(() => runMutate(fn, localHint));
}

function entriesOf(index: IndexFile, present: Set<string>): AssetEntry[] {
  return Object.entries(index.assets).map(([rel, stored]) => toEntry(rel, stored, present.has(rel)));
}

/** 引用记录是否完全一致（避免每次启动都无谓重写表） */
function sameRefs(a: AssetRefs, b: AssetRefs) {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((key) => a[key] === b[key]);
}

/**
 * 拿到登记表；必要时和真实目录对一次账。
 *
 * force = true 时忽略缓存（「重新扫描」按钮）；平时一个会话只对账一次，
 * 其余时间只读表，打开存储管理不再逐个 stat 文件。
 */
export async function ensureAssetIndex(force = false): Promise<AssetEntry[]> {
  const stale = Date.now() - lastReconcile > RECONCILE_TTL;
  if (!force && cache && !stale) return [...cache.values()];

  return enqueue(() => reconcile());
}

export interface MediaIndex {
  assets: AssetEntry[];
  categories: MediaCategory[];
  groups: MediaGroup[];
}

/**
 * 素材库用的完整索引：资源记录 + 分类树 + 图组。
 * 资源由 ensureAssetIndex 对账；分类和图组只在本会话第一次打开时读一次。
 */
export async function ensureMediaIndex(force = false): Promise<MediaIndex> {
  const assets = await ensureAssetIndex(force);
  if (categoryCache === null || groupCache === null) {
    await enqueue(async () => {
      if (categoryCache !== null && groupCache !== null) return;
      const index = await readIndex();
      if (categoryCache === null) categoryCache = index.categories;
      if (groupCache === null) groupCache = index.groups;
    });
  }
  return {
    assets,
    categories: [...(categoryCache || [])],
    groups: [...(groupCache || [])],
  };
}

export async function getMediaCategories(): Promise<MediaCategory[]> {
  const { categories } = await ensureMediaIndex();
  return categories;
}

export async function getMediaGroups(): Promise<MediaGroup[]> {
  const { groups } = await ensureMediaIndex();
  return groups;
}

export interface MediaMetaPatch {
  title?: string;
  note?: string;
  tags?: string[];
  /** null 表示移出分类 */
  categoryId?: string | null;
  favorite?: boolean;
  addedAt?: string;
}

/** 改标题 / 备注 / 标签 / 分类 / 收藏；一次读改写，metaAt 用来做多设备合并 */
export async function updateAssetMeta(rel: string, patch: MediaMetaPatch): Promise<void> {
  await mutate((assets) => {
    const entry = assets[rel] || {};
    if (patch.title !== undefined) {
      const title = patch.title.trim().slice(0, 120);
      if (title) entry.title = title;
      else delete entry.title;
    }
    if (patch.note !== undefined) {
      const note = patch.note.trim().slice(0, 4000);
      if (note) entry.note = note;
      else delete entry.note;
    }
    if (patch.tags !== undefined) {
      const tags = cleanTags(patch.tags);
      if (tags.length) entry.tags = tags;
      else delete entry.tags;
    }
    if (patch.categoryId !== undefined) {
      if (patch.categoryId) entry.categoryId = patch.categoryId;
      else delete entry.categoryId;
    }
    if (patch.favorite !== undefined) {
      if (patch.favorite) entry.favorite = true;
      else delete entry.favorite;
    }
    if (patch.addedAt && !entry.addedAt) entry.addedAt = patch.addedAt;
    entry.metaAt = new Date().toISOString();
    assets[rel] = entry;
    return [rel];
  });
}

/** 整棵分类树保存；调用方负责检查重名和循环引用 */
export async function saveMediaCategories(list: MediaCategory[]): Promise<MediaCategory[]> {
  const clean = cleanCategories(list);
  categoryCache = clean;
  // 即使没有任何资源变化也要落盘，传空数组让 mutate 照常写入
  await mutate(() => []);
  return clean;
}

/** 删除分类（含子树由调用方展开），同时把这些资源清成「未分类」 */
export async function removeMediaCategories(ids: string[]): Promise<void> {
  const drop = new Set(ids);
  if (!drop.size) return;
  categoryCache = (categoryCache || []).filter((item) => !drop.has(item.id));
  await mutate((assets) => {
    const now = new Date().toISOString();
    const touched: string[] = [];
    for (const [rel, entry] of Object.entries(assets)) {
      if (!entry.categoryId || !drop.has(entry.categoryId)) continue;
      delete entry.categoryId;
      entry.metaAt = now;
      assets[rel] = entry;
      touched.push(rel);
    }
    return touched;
  });
}

const IMAGE_REL_RE = /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i;

function isImageRel(rel: string): boolean {
  return IMAGE_REL_RE.test(rel);
}

function makeGroupId(): string {
  return `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** 图组成员只收图片，去重，不限制数量 */
function pickGroupMembers(rels: string[]): string[] {
  const out: string[] = [];
  for (const rel of rels) {
    if (typeof rel !== 'string' || !rel || !isImageRel(rel) || out.includes(rel)) continue;
    out.push(rel);
  }
  return out;
}

/** 上级文件夹必须真实存在；指到自己或空值都按根目录处理 */
function resolveGroupParent(
  groups: MediaGroup[],
  parentId: string | null | undefined,
  selfId?: string,
): string | undefined {
  const id = typeof parentId === 'string' ? parentId.trim().slice(0, 80) : '';
  if (!id || id === selfId) return undefined;
  return groups.some((group) => group.id === id) ? id : undefined;
}

/** 把 groupId 挂到 ancestorId 下面会不会形成环（groupId 是不是 ancestorId 的后代） */
function isDescendantGroup(groups: MediaGroup[], groupId: string, ancestorId: string): boolean {
  const byId = new Map(groups.map((group) => [group.id, group]));
  const seen = new Set<string>([groupId]);
  let parent = byId.get(groupId)?.parentId;
  while (parent) {
    if (parent === ancestorId) return true;
    if (seen.has(parent)) return false;
    seen.add(parent);
    parent = byId.get(parent)?.parentId;
  }
  return false;
}

/**
 * 把几张图片装进一个新文件夹（图组），返回组 id。
 * 文件夹允许只放一张图；同一张图只能属于一个组，原来在别处的会先被摘出来。
 */
export async function createMediaGroup(
  rels: string[],
  name?: string,
  parentId?: string | null,
): Promise<string | null> {
  const entries = await ensureAssetIndex();
  // 用 ensureAssetIndex 的返回值判断成员是否存在，不依赖会话缓存是否已经装好
  const existing = new Set(entries.map((entry) => entry.rel));
  const members = pickGroupMembers(rels).filter((rel) => existing.has(rel));
  if (!members.length) return null;
  const id = makeGroupId();
  await mutate((assets, groups) => {
    const now = new Date().toISOString();
    const groupName =
      (name || '').trim().slice(0, GROUP_NAME_MAX) || `文件夹 ${groups.length + 1}`;
    const parent = resolveGroupParent(groups, parentId);
    groups.push({ id, name: groupName, ...(parent ? { parentId: parent } : {}), createdAt: now, updatedAt: now });
    const touched: string[] = [];
    members.forEach((rel, index) => {
      const entry = assets[rel];
      if (!entry) return;
      entry.groupId = id;
      entry.groupOrder = index;
      entry.metaAt = now;
      assets[rel] = entry;
      touched.push(rel);
    });
    return touched;
  });
  return id;
}

/** 新建一个空文件夹（图组）；parentId 为空表示建在根目录 */
export async function createMediaFolder(
  name: string,
  parentId?: string | null,
): Promise<string> {
  const id = makeGroupId();
  await mutate((_assets, groups) => {
    const now = new Date().toISOString();
    const folderName =
      (name || '').trim().slice(0, GROUP_NAME_MAX) || `文件夹 ${groups.length + 1}`;
    const parent = resolveGroupParent(groups, parentId);
    groups.push({ id, name: folderName, ...(parent ? { parentId: parent } : {}), createdAt: now, updatedAt: now });
    return [];
  });
  return id;
}

/**
 * 把图片追加到已有图组末尾，返回实际加入的数量。
 * 已经在目标组里的跳过；原来在别的组里的会移过来（一张图只属于一个组）。
 */
export async function appendMediaGroupMembers(id: string, rels: string[]): Promise<number> {
  const entries = await ensureAssetIndex();
  const existing = new Set(entries.map((entry) => entry.rel));
  const members = pickGroupMembers(rels).filter((rel) => existing.has(rel));
  if (!members.length) return 0;
  let added = 0;
  await mutate((assets, groups) => {
    const group = groups.find((item) => item.id === id);
    if (!group) return null;
    let maxOrder = -1;
    for (const entry of Object.values(assets)) {
      if (entry.groupId !== id) continue;
      const order = typeof entry.groupOrder === 'number' ? entry.groupOrder : 0;
      if (order > maxOrder) maxOrder = order;
    }
    const now = new Date().toISOString();
    const touched: string[] = [];
    for (const rel of members) {
      const entry = assets[rel];
      if (!entry || entry.groupId === id) continue;
      entry.groupId = id;
      entry.groupOrder = maxOrder + 1;
      maxOrder += 1;
      // 从别的组挪过来时，原来的组内说明已经不对应当前语境
      delete entry.groupCaption;
      entry.metaAt = now;
      assets[rel] = entry;
      touched.push(rel);
      added += 1;
    }
    if (!touched.length) return null;
    group.updatedAt = now;
    return touched;
  });
  return added;
}

export interface MediaGroupPatch {
  name?: string;
  /** null 表示清空说明 */
  note?: string | null;
  /** 目标上级文件夹；null 表示移到根目录。不能移到自己或自己的子文件夹里。 */
  parentId?: string | null;
}

/** 改文件夹名 / 说明 / 上级文件夹 */
export async function updateMediaGroup(id: string, patch: MediaGroupPatch): Promise<void> {
  await mutate((_assets, groups) => {
    const group = groups.find((item) => item.id === id);
    if (!group) return null;
    let changed = false;
    if (patch.name !== undefined) {
      const name = patch.name.trim().slice(0, GROUP_NAME_MAX);
      if (name && name !== group.name) {
        group.name = name;
        changed = true;
      }
    }
    if (patch.note !== undefined) {
      const note = (patch.note || '').trim().slice(0, GROUP_NOTE_MAX);
      const prev = group.note || '';
      if (note !== prev) {
        if (note) group.note = note;
        else delete group.note;
        changed = true;
      }
    }
    if (patch.parentId !== undefined) {
      const parent = resolveGroupParent(groups, patch.parentId, id);
      // 移进自己的子文件夹会把这一支从树上剪断，直接忽略
      const invalid = parent ? isDescendantGroup(groups, parent, id) : false;
      const prev = group.parentId || '';
      if (!invalid && (parent || '') !== prev) {
        if (parent) group.parentId = parent;
        else delete group.parentId;
        changed = true;
      }
    }
    if (!changed) return null;
    group.updatedAt = new Date().toISOString();
    return [];
  });
}

/** 改组内短说明（如「正面 / 红色款 / 64GB」）；清空传空串 */
export async function setGroupCaption(rel: string, caption: string): Promise<void> {
  const text = cleanGroupCaption(caption);
  await mutate((assets) => {
    const entry = assets[rel];
    if (!entry || !entry.groupId) return null;
    if (text === entry.groupCaption) return null;
    if (text) entry.groupCaption = text;
    else delete entry.groupCaption;
    entry.metaAt = new Date().toISOString();
    assets[rel] = entry;
    return [rel];
  });
}

/** 按给定顺序重排组内成员；第一张就是封面 */
export async function reorderMediaGroup(id: string, rels: string[]): Promise<void> {
  await mutate((assets, groups) => {
    const group = groups.find((item) => item.id === id);
    if (!group) return null;
    const order: string[] = [];
    const current = new Set<string>();
    for (const [rel, entry] of Object.entries(assets)) {
      if (entry.groupId === id) current.add(rel);
    }
    for (const rel of rels) {
      if (current.has(rel) && !order.includes(rel)) order.push(rel);
    }
    for (const rel of current) {
      if (!order.includes(rel)) order.push(rel);
    }
    const now = new Date().toISOString();
    const touched: string[] = [];
    order.forEach((rel, index) => {
      const entry = assets[rel];
      if (!entry) return;
      if (entry.groupOrder === index) return;
      entry.groupOrder = index;
      entry.metaAt = now;
      assets[rel] = entry;
      touched.push(rel);
    });
    if (!touched.length) return null;
    group.updatedAt = now;
    return touched;
  });
}

/** 设为封面：把这张图挪到组内第一位 */
export async function setGroupCover(id: string, rel: string): Promise<void> {
  await mutate((assets, groups) => {
    const group = groups.find((item) => item.id === id);
    if (!group) return null;
    const rows: { rel: string; order: number }[] = [];
    for (const [key, entry] of Object.entries(assets)) {
      if (entry.groupId !== id) continue;
      rows.push({ rel: key, order: typeof entry.groupOrder === 'number' ? entry.groupOrder : Number.MAX_SAFE_INTEGER });
    }
    if (!rows.some((row) => row.rel === rel)) return null;
    rows.sort((a, b) => a.order - b.order || a.rel.localeCompare(b.rel));
    const order = [rel, ...rows.map((row) => row.rel).filter((item) => item !== rel)];
    const now = new Date().toISOString();
    const touched: string[] = [];
    order.forEach((key, index) => {
      const entry = assets[key];
      if (!entry) return;
      if (entry.groupOrder === index) return;
      entry.groupOrder = index;
      entry.metaAt = now;
      assets[key] = entry;
      touched.push(key);
    });
    if (!touched.length) return null;
    group.updatedAt = now;
    return touched;
  });
}

/** 把一张图移出文件夹；文件夹保留，可以暂时是空的 */
export async function removeFromMediaGroup(rel: string): Promise<void> {
  await mutate((assets) => {
    const entry = assets[rel];
    if (!entry || !entry.groupId) return null;
    delete entry.groupId;
    delete entry.groupOrder;
    delete entry.groupCaption;
    entry.metaAt = new Date().toISOString();
    assets[rel] = entry;
    return [rel];
  });
}

/**
 * 删除文件夹（图组）：里面的图片和子文件夹移到它的上一级；
 * 根目录的文件夹删除后，图片回到未分组，子文件夹回到根目录。
 * 图片本身和笔记里的链接都不受影响。
 */
export async function dissolveMediaGroup(id: string): Promise<void> {
  await mutate((assets, groups) => {
    const index = groups.findIndex((item) => item.id === id);
    if (index < 0) return null;
    const group = groups[index];
    const parent = resolveGroupParent(groups, group.parentId);
    const now = new Date().toISOString();
    const touched: string[] = [];

    // 子文件夹挂到上一级，保持整棵子树完整
    for (const child of groups) {
      if (child.parentId !== id) continue;
      if (parent) child.parentId = parent;
      else delete child.parentId;
      child.updatedAt = now;
    }

    let maxOrder = -1;
    if (parent) {
      for (const entry of Object.values(assets)) {
        if (entry.groupId !== parent) continue;
        const order = typeof entry.groupOrder === 'number' ? entry.groupOrder : 0;
        if (order > maxOrder) maxOrder = order;
      }
      const parentGroup = groups.find((item) => item.id === parent);
      if (parentGroup) parentGroup.updatedAt = now;
    }

    const members: { rel: string; order: number }[] = [];
    for (const [rel, entry] of Object.entries(assets)) {
      if (entry.groupId !== id) continue;
      members.push({
        rel,
        order: typeof entry.groupOrder === 'number' ? entry.groupOrder : Number.MAX_SAFE_INTEGER,
      });
    }
    members.sort((a, b) => a.order - b.order || a.rel.localeCompare(b.rel));

    groups.splice(index, 1);
    for (const [memberIndex, member] of members.entries()) {
      const entry = assets[member.rel];
      if (!entry) continue;
      if (parent) {
        entry.groupId = parent;
        entry.groupOrder = maxOrder + 1 + memberIndex;
      } else {
        delete entry.groupId;
        delete entry.groupOrder;
        delete entry.groupCaption;
      }
      entry.metaAt = now;
      assets[member.rel] = entry;
      touched.push(member.rel);
    }
    return touched;
  });
}

async function reconcile(): Promise<AssetEntry[]> {
  const index = await readIndex();
  const files = await listFiles(INDEX_ASSETS_DIR);
  const present = new Set<string>();
  let changed = false;

  for (const abs of files) {
    const rel = abs.slice(ROOT.length + 1);
    present.add(rel);
    const entry = index.assets[rel];
    if (entry) {
      // 已有记录只在大小时才需要 stat；平时沿用表里的值
      if (!entry.size) {
        try {
          entry.size = (await pathSize(abs)).bytes;
          changed = true;
        } catch {
          /* 读不到大小就先记 0 */
        }
      }
      continue;
    }
    try {
      index.assets[rel] = { size: (await pathSize(abs)).bytes };
      changed = true;
    } catch {
      /* 刚被删掉的文件跳过 */
    }
  }

  for (const rel of Object.keys(index.assets)) {
    if (present.has(rel)) continue;
    const entry = index.assets[rel];
    // 本机副本没了、云端还有：保留记录，「云端文件」页签要用
    if (entry.uploaded) continue;
    // 「从列表移除」留下的墓碑只保留一段时间，之后随对账清掉
    const forgottenAt = Date.parse(entry.forgottenAt || '');
    if (entry.forgottenAt && Number.isFinite(forgottenAt) && Date.now() - forgottenAt < FORGOTTEN_TTL) {
      continue;
    }
    delete index.assets[rel];
    changed = true;
  }

  // 文件增删后成员可能不足两张：顺手整理图组
  const normalized = normalizeGroups(index.assets, index.groups);
  index.groups = normalized.groups;
  groupCache = [...normalized.groups];
  if (normalized.changed) changed = true;

  if (changed || !index.updatedAt) {
    try {
      await writeIndex(index);
    } catch {
      /* 写不进去也不影响本次展示，下次再补 */
    }
  }
  const entries = entriesOf(index, present);
  cache = new Map(entries.map((entry) => [entry.rel, entry]));
  lastReconcile = Date.now();
  return entries;
}

/** 新文件落盘后登记；已存在的同名文件只更新大小 */
export async function upsertAssetEntry(rel: string, size: number) {
  await mutate((assets) => {
    const entry = assets[rel] || {};
    entry.size = size;
    if (!entry.addedAt) entry.addedAt = new Date().toISOString();
    assets[rel] = entry;
    return [rel];
  }, true);
}

/**
 * 直接上传到七牛云、本机不留文件的资源：登记成「只在云端」。
 * localHint 必须是 false，否则本次会话的缓存会把它当成有本地副本。
 * categoryId 传 null 表示明确不归类；省略则不动原有分类（用于重复转存同一张图）。
 */
export async function registerCloudAsset(
  rel: string,
  url: string,
  size?: number,
  categoryId?: string | null,
) {
  await mutate((assets) => {
    const entry = assets[rel] || {};
    entry.uploaded = url;
    entry.uploadedAt = new Date().toISOString();
    if (size && size > 0) entry.size = size;
    if (!entry.addedAt) entry.addedAt = entry.uploadedAt;
    delete entry.forgottenAt;
    if (categoryId !== undefined) {
      if (categoryId) entry.categoryId = categoryId;
      else delete entry.categoryId;
      entry.metaAt = entry.uploadedAt;
    }
    assets[rel] = entry;
    return [rel];
  }, false);
}

/** 上传成功后记下云端地址；size 只在表里还没有大小时才用 */
export async function markUploadedEntry(rel: string, url: string, size?: number) {
  await mutate((assets) => {
    const entry = assets[rel] || {};
    entry.uploaded = url;
    entry.uploadedAt = new Date().toISOString();
    if (!entry.addedAt) entry.addedAt = entry.uploadedAt;
    delete entry.forgottenAt;
    if (size && size > 0) entry.size = size;
    assets[rel] = entry;
    return [rel];
  });
}

/** 不再认这条上传记录：本地还在就只清云端地址，本地也没了就连记录一起删 */
export async function forgetUploadedEntry(rel: string) {
  await mutate((assets) => {
    const entry = assets[rel];
    if (!entry || !entry.uploaded) return null;
    delete entry.uploaded;
    delete entry.uploadedAt;
    entry.forgottenAt = new Date().toISOString();
    assets[rel] = entry;
    return [rel];
  });
}

/** 本机文件删除后同步登记表；上传过的记录保留，转到「云端文件」 */
export async function removeAssetEntries(rels: string[]) {
  await mutate((assets) => {
    const touched: string[] = [];
    for (const rel of rels) {
      const entry = assets[rel];
      if (!entry) continue;
      if (entry.uploaded) {
        // 有云端副本：记录留着，界面里会把它转到「仅在七牛云」
        touched.push(rel);
        continue;
      }
      delete assets[rel];
      touched.push(rel);
    }
    return touched.length ? touched : null;
  });
  if (!cache) return;
  for (const rel of rels) {
    const entry = cache.get(rel);
    if (entry) cache.set(rel, { ...entry, local: false });
  }
}

/**
 * 一批笔记的引用变化：对每个资源先清掉这些笔记的旧记录，再写入新的。
 * 合在一次读改写里完成，连续编辑多篇笔记时不会出现互相覆盖的中间态。
 */
export async function applyNoteRefsBatch(items: [string, Map<string, number>][]) {
  if (!items.length) return;
  await mutate((assets) => {
    const touched: string[] = [];
    for (const [rel, entry] of Object.entries(assets)) {
      const refs = entry.refs || {};
      let changed = false;
      for (const [noteId, links] of items) {
        const prev = refs[noteId] || 0;
        const next = links.get(rel) || 0;
        if (prev === next) continue;
        if (next > 0) refs[noteId] = next;
        else delete refs[noteId];
        changed = true;
      }
      if (!changed) continue;
      if (Object.keys(refs).length) entry.refs = refs;
      else delete entry.refs;
      assets[rel] = entry;
      touched.push(rel);
    }
    return touched.length ? touched : null;
  });
}

/** 全量校对：用当前正文算出的引用表替换表里的旧值 */
export async function replaceAllRefs(computed: Map<string, AssetRefs>) {
  await mutate((assets) => {
    const touched: string[] = [];
    for (const [rel, entry] of Object.entries(assets)) {
      const next = computed.get(rel) || {};
      if (sameRefs(entry.refs || {}, next)) continue;
      if (Object.keys(next).length) entry.refs = next;
      else delete entry.refs;
      assets[rel] = entry;
      touched.push(rel);
    }
    return touched.length ? touched : null;
  });
}

/** 手动让下一次读取重新对账（同步完仓库、或用户要求刷新时） */
export function invalidateAssetIndex() {
  cache = null;
  categoryCache = null;
  groupCache = null;
  lastReconcile = 0;
}

/**
 * 两台设备同时改表时的按条目合并（给 isomorphic-git 的 mergeDriver 用）。
 *
 * 文件记录取并集；上传 / 移除按时间取最新的一次操作，避免另一台设备把已经
 * 移除的记录又带回来。引用计数不做精细合并——各设备启动时的全量校对公司正。
 *
 * 素材信息：标题 / 备注 / 分类 / 收藏取 metaAt 较新的一份；标签取两边并集，
 * 多设备分别补的标签不会互相覆盖。分类树按 id 合并，同名不同 id 各自保留。
 */
export function mergeAssetsIndexJson(ours: string, theirs: string): string | null {
  try {
    const a = JSON.parse(ours) as Partial<IndexFile> | null;
    const b = JSON.parse(theirs) as Partial<IndexFile> | null;
    if (!a?.assets || !b?.assets) return null;
    const assets: Record<string, StoredEntry> = {};
    for (const rel of new Set([...Object.keys(a.assets), ...Object.keys(b.assets)])) {
      const x = a.assets[rel] || {};
      const y = b.assets[rel] || {};
      const entry: StoredEntry = {};
      const size = Math.max(x.size || 0, y.size || 0);
      if (size) entry.size = size;

      const events: { at: number; url?: string; forgotten?: boolean }[] = [];
      if (x.uploadedAt) events.push({ at: Date.parse(x.uploadedAt) || 0, url: x.uploaded || undefined });
      if (y.uploadedAt) events.push({ at: Date.parse(y.uploadedAt) || 0, url: y.uploaded || undefined });
      if (x.forgottenAt) events.push({ at: Date.parse(x.forgottenAt) || 0, forgotten: true });
      if (y.forgottenAt) events.push({ at: Date.parse(y.forgottenAt) || 0, forgotten: true });
      events.sort((m, n) => m.at - n.at);
      const last = events[events.length - 1];
      if (last?.forgotten) {
        entry.forgottenAt = new Date(last.at || Date.now()).toISOString();
      } else if (last?.url) {
        entry.uploaded = last.url;
        entry.uploadedAt = new Date(last.at || Date.now()).toISOString();
      }

      // 素材信息：更新时间较新的一份说了算；时间相同则优先有 metaAt 的一方
      const xAt = Date.parse(x.metaAt || '') || 0;
      const yAt = Date.parse(y.metaAt || '') || 0;
      const meta = yAt > xAt ? y : x;
      const other = meta === x ? y : x;
      if (meta.title) entry.title = meta.title;
      if (meta.note) entry.note = meta.note;
      if (meta.categoryId) entry.categoryId = meta.categoryId;
      if (meta.favorite) entry.favorite = true;
      // 图组归属跟着素材信息一起走：较新的一次操作说了算
      if (meta.groupId) entry.groupId = meta.groupId;
      if (typeof meta.groupOrder === 'number') entry.groupOrder = meta.groupOrder;
      if (meta.groupCaption) entry.groupCaption = meta.groupCaption;
      const added = [x.addedAt, y.addedAt].filter(Boolean).sort();
      if (added[0]) entry.addedAt = added[0];
      if (meta.metaAt) entry.metaAt = meta.metaAt;
      const tags = cleanTags([...(meta.tags || []), ...(other.tags || [])]);
      if (tags.length) entry.tags = tags;

      const refs: AssetRefs = { ...(x.refs || {}), ...(y.refs || {}) };
      if (Object.keys(refs).length) entry.refs = refs;
      assets[rel] = entry;
    }

    const categories: MediaCategory[] = [];
    const byId = new Map<string, MediaCategory>();
    for (const item of [...cleanCategories(a.categories), ...cleanCategories(b.categories)]) {
      const prev = byId.get(item.id);
      if (!prev || (Date.parse(item.updatedAt) || 0) >= (Date.parse(prev.updatedAt) || 0)) {
        byId.set(item.id, item);
      }
    }
    categories.push(...byId.values());

    // 图组按 id 合并，更新时间较新的一份说了算
    const groupsById = new Map<string, MediaGroup>();
    for (const item of [...cleanGroups(a.groups), ...cleanGroups(b.groups)]) {
      const prev = groupsById.get(item.id);
      if (!prev || (Date.parse(item.updatedAt) || 0) >= (Date.parse(prev.updatedAt) || 0)) {
        groupsById.set(item.id, item);
      }
    }
    const normalized = normalizeGroups(assets, [...groupsById.values()]);

    const merged: IndexFile = {
      v: INDEX_VERSION,
      updatedAt: new Date().toISOString(),
      assets,
      categories,
      groups: normalized.groups,
    };
    return JSON.stringify(merged);
  } catch {
    return null;
  }
}
