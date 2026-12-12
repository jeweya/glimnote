/**
 * 素材库的数据层：把仓库里的图片 / 附件、七牛云上的资源、素材备注与 OCR 文字
 * 汇成一份可筛选、可搜索的列表。
 *
 * 哪些东西存在哪里：
 * - 文件本身仍在 assets/ 或七牛云；传过七牛云的原图会移出 Git，缓存在 .glimnote/local/
 * - 标题 / 备注 / 标签 / 分类 / 收藏写在 .glimnote/assets-index.json（跟着 Git 同步）；
 * - OCR 文字一张图一个 JSON，放在 .glimnote/ocr/（同样同步，换设备可搜）；
 * - 图片指纹、缩略图与原图缓存只在本机 .glimnote/local/ 下，属于可重建的缓存，不进仓库。
 */
import { ROOT, listFiles, readBinary, readText, removePath, writeBinary, writeText } from './storage';
import {
  appendMediaGroupMembers,
  cleanTags,
  createMediaFolder,
  createMediaGroup,
  dissolveMediaGroup,
  ensureMediaIndex,
  getMediaCategories,
  registerCloudAsset,
  removeFromMediaGroup,
  removeMediaCategories,
  reorderMediaGroup,
  saveMediaCategories,
  setGroupCaption,
  setGroupCover,
  updateAssetMeta,
  updateMediaGroup,
  type MediaCategory,
  type MediaGroup,
} from './assetIndex';
import {
  ASSETS_CHANGED_EVENT,
  deleteLocalAsset,
  forgetAssetUploaded,
  replaceAssetReferences,
  scanCloudOnlyAssets,
  scanLocalAssets,
  type LocalAsset,
} from './assetLibrary';
import { loadOcrRecords } from './mediaOcr';
import { assetLocation } from './editorBridge';
import { mimeOf } from './assets';
import { loadQiniuConfig, readQiniuConfig, uploadQiniuFile } from './qiniu';

export const MEDIA_CHANGED_EVENT = ASSETS_CHANGED_EVENT;
export type { MediaCategory, MediaGroup };

export interface MediaItem extends LocalAsset {
  /** 本机仓库（Git）里有这个文件；false 表示已移出仓库 */
  local: boolean;
  /** 仓库里没有了，但 .glimnote/local 还留着一份原图缓存，可离线查看 */
  cached?: boolean;
  title?: string;
  note?: string;
  tags: string[];
  categoryId?: string;
  favorite: boolean;
  addedAt?: string;
  metaAt?: string;
  /** 所属图组；同一张图最多属于一个组 */
  groupId?: string;
  /** 组内顺序，0 是封面 */
  groupOrder?: number;
  /** 组内短说明，例如「正面 / 红色款 / 64GB」 */
  groupCaption?: string;
  /** OCR 文字（没识别过为空） */
  ocr?: string;
  ocrAt?: string;
}

export interface MediaCatalog {
  items: MediaItem[];
  categories: MediaCategory[];
  groups: MediaGroup[];
}

/** 一次加载整个素材库；force 会重新对账 assets/ 并全量校对引用 */
export async function loadMediaCatalog(force = false): Promise<MediaCatalog> {
  await ensureMediaIndex(force);
  const local = await scanLocalAssets(false);
  const localRels = new Set(local.map((row) => row.rel));
  const cloud = await scanCloudOnlyAssets(localRels);
  const [index, ocr, cachedRels] = await Promise.all([
    ensureMediaIndex(false),
    loadOcrRecords(force),
    scanCachedOriginals(),
  ]);
  const meta = new Map(index.assets.map((entry) => [entry.rel, entry]));

  const toItem = (row: LocalAsset, local: boolean): MediaItem => {
    const extra = meta.get(row.rel);
    const record = ocr.get(row.rel);
    return {
      ...row,
      local,
      ...(local ? {} : { cached: cachedRels.has(row.rel) }),
      ...(extra?.title ? { title: extra.title } : {}),
      ...(extra?.note ? { note: extra.note } : {}),
      tags: extra?.tags || [],
      ...(extra?.categoryId ? { categoryId: extra.categoryId } : {}),
      favorite: Boolean(extra?.favorite),
      ...(extra?.addedAt ? { addedAt: extra.addedAt } : {}),
      ...(extra?.metaAt ? { metaAt: extra.metaAt } : {}),
      ...(extra?.groupId ? { groupId: extra.groupId } : {}),
      ...(typeof extra?.groupOrder === 'number' ? { groupOrder: extra.groupOrder } : {}),
      ...(extra?.groupCaption ? { groupCaption: extra.groupCaption } : {}),
      ...(record?.text ? { ocr: record.text } : {}),
      ...(record?.at ? { ocrAt: record.at } : {}),
    };
  };

  const items = [
    ...local.map((row) => toItem(row, true)),
    ...cloud.map((row) => toItem(row, false)),
  ];
  return { items, categories: index.categories, groups: index.groups };
}

/* ---------------- 搜索 / 筛选 ---------------- */

export type MediaKind = 'all' | 'image' | 'file';
export type MediaStatus = 'all' | 'local' | 'cloud' | 'unused' | 'favorite';
export type MediaSort = 'new' | 'name' | 'size' | 'refs';

export interface MediaFilters {
  query: string;
  kind: MediaKind;
  status: MediaStatus;
  sort: MediaSort;
  categoryId: string | null;
  tag: string | null;
}

export const DEFAULT_MEDIA_FILTERS: MediaFilters = {
  query: '',
  kind: 'all',
  status: 'all',
  sort: 'new',
  categoryId: null,
  tag: null,
};

interface ParsedMediaQuery {
  terms: string[];
  tags: string[];
  categories: string[];
  kinds: MediaKind[];
  statuses: MediaStatus[];
}

const MAX_TERMS = 8;

/** 支持 tag:、cat:、type:（image/file）、is:（local/cloud/unused/favorite），其余当正文关键词 */
export function parseMediaQuery(raw: string): ParsedMediaQuery {
  const out: ParsedMediaQuery = { terms: [], tags: [], categories: [], kinds: [], statuses: [] };
  const tokens = raw.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
  for (const token of tokens) {
    const m = /^(tag|cat|type|is):(.+)$/i.exec(token);
    if (!m) {
      out.terms.push(token.replace(/^"|"$/g, '').toLowerCase());
      continue;
    }
    const key = m[1].toLowerCase();
    const value = m[2].replace(/^"|"$/g, '').trim();
    if (!value) continue;
    if (key === 'tag') out.tags.push(value.toLowerCase());
    else if (key === 'cat') out.categories.push(value.toLowerCase());
    else if (key === 'type') {
      if (/^(image|图片|img)$/i.test(value)) out.kinds.push('image');
      else if (/^(file|附件|文件)$/i.test(value)) out.kinds.push('file');
    } else if (key === 'is') {
      if (/^(local|本地)$/i.test(value)) out.statuses.push('local');
      else if (/^(cloud|云端)$/i.test(value)) out.statuses.push('cloud');
      else if (/^(unused|未引用)$/i.test(value)) out.statuses.push('unused');
      else if (/^(favorite|starred|收藏)$/i.test(value)) out.statuses.push('favorite');
    }
  }
  out.terms = out.terms.filter(Boolean).slice(0, MAX_TERMS);
  return out;
}

/** 分类的整棵子树（含自己），筛选父分类时子分类的素材也要出现 */
export function descendantCategoryIds(categories: MediaCategory[], rootId: string): Set<string> {
  const out = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of categories) {
      if (!item.parentId || out.has(item.id) || !out.has(item.parentId)) continue;
      out.add(item.id);
      changed = true;
    }
  }
  return out;
}

/** 分类的完整路径，例如「旅行 / 日本 / 京都」；找不到时返回空串 */
export function categoryLabel(categories: MediaCategory[], id: string | undefined, sep = ' / '): string {
  if (!id) return '';
  const map = new Map(categories.map((item) => [item.id, item]));
  const parts: string[] = [];
  const seen = new Set<string>();
  let cursor = map.get(id);
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    parts.unshift(cursor.name);
    cursor = cursor.parentId ? map.get(cursor.parentId) : undefined;
  }
  return parts.join(sep);
}

function categoryMatches(
  categories: MediaCategory[],
  categoryId: string | undefined,
  queryValue: string,
): boolean {
  if (!categoryId) return false;
  if (categoryId.toLowerCase() === queryValue) return true;
  return categoryLabel(categories, categoryId).toLowerCase() === queryValue;
}

export function filterMedia(
  items: MediaItem[],
  categories: MediaCategory[],
  filters: MediaFilters,
  groups: MediaGroup[] = [],
): MediaItem[] {
  const parsed = parseMediaQuery(filters.query);
  const catIds = filters.categoryId && filters.categoryId !== 'none'
    ? descendantCategoryIds(categories, filters.categoryId)
    : null;
  const tag = filters.tag?.toLowerCase() || '';
  const kinds = [...parsed.kinds];
  if (filters.kind !== 'all') kinds.push(filters.kind);
  const statuses = [...parsed.statuses];
  if (filters.status !== 'all') statuses.push(filters.status);
  const groupMap = new Map(groups.map((group) => [group.id, group]));

  const scored: { item: MediaItem; score: number }[] = [];
  for (const item of items) {
    if (kinds.length && !kinds.every((kind) => (kind === 'image' ? item.image : !item.image))) continue;
    if (statuses.length) {
      const ok = statuses.every((status) => {
        if (status === 'local') return item.local;
        if (status === 'cloud') return !item.local;
        if (status === 'unused') return item.refs === 0;
        return item.favorite;
      });
      if (!ok) continue;
    }
    if (catIds) {
      if (!item.categoryId || !catIds.has(item.categoryId)) continue;
    } else if (filters.categoryId === 'none' && item.categoryId) {
      continue;
    }
    if (tag && !item.tags.some((value) => value.toLowerCase() === tag)) continue;
    if (parsed.tags.length) {
      const own = item.tags.map((value) => value.toLowerCase());
      if (!parsed.tags.every((value) => own.includes(value))) continue;
    }
    if (parsed.categories.length) {
      if (!parsed.categories.every((value) => categoryMatches(categories, item.categoryId, value))) continue;
    }

    const title = (item.title || item.name).toLowerCase();
    const name = item.name.toLowerCase();
    const rel = item.rel.toLowerCase();
    const note = (item.note || '').toLowerCase();
    const ocr = (item.ocr || '').toLowerCase();
    const tags = item.tags.join(' ').toLowerCase();
    const caption = (item.groupCaption || '').toLowerCase();
    const group = item.groupId ? groupMap.get(item.groupId) : undefined;
    const groupText = group ? `${group.name} ${group.note || ''}`.toLowerCase() : '';
    let score = 0;
    let missing = false;
    for (const term of parsed.terms) {
      const hitTitle = title.includes(term);
      const hitName = name.includes(term);
      const hitRel = rel.includes(term);
      const hitNote = note.includes(term);
      const hitOcr = ocr.includes(term);
      const hitTag = tags.includes(term);
      const hitCaption = caption.includes(term);
      const hitGroup = groupText.includes(term);
      if (!hitTitle && !hitName && !hitRel && !hitNote && !hitOcr && !hitTag && !hitCaption && !hitGroup) {
        missing = true;
        break;
      }
      if (title.startsWith(term)) score += 10;
      else if (hitTitle) score += 7;
      if (hitName) score += 5;
      if (hitTag) score += 4;
      if (hitCaption) score += 4;
      if (hitNote) score += 3;
      if (hitGroup) score += 2;
      if (hitOcr) score += 2;
      if (hitRel) score += 1;
    }
    if (missing) continue;
    scored.push({ item, score });
  }

  const primary = (a: MediaItem, b: MediaItem) => {
    if (filters.sort === 'name') return (a.title || a.name).localeCompare(b.title || b.name, 'zh-Hans-CN');
    if (filters.sort === 'size') return b.size - a.size;
    if (filters.sort === 'refs') return b.refs - a.refs;
    const ta = Date.parse(a.addedAt || '') || 0;
    const tb = Date.parse(b.addedAt || '') || 0;
    if (ta !== tb) return tb - ta;
    return (a.title || a.name).localeCompare(b.title || b.name, 'zh-Hans-CN');
  };

  return scored
    .sort((a, b) => {
      if (parsed.terms.length && b.score !== a.score) return b.score - a.score;
      return primary(a.item, b.item);
    })
    .map((row) => row.item);
}

/** 素材库里的标签统计：筛选栏只展示有素材的标签 */
export function tagCounts(items: MediaItem[]): { tag: string; count: number }[] {
  const map = new Map<string, number>();
  for (const item of items) {
    for (const tag of item.tags) map.set(tag, (map.get(tag) || 0) + 1);
  }
  return [...map.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-Hans-CN'));
}

/* ---------------- 备注 / 标签 / 分类 ---------------- */

export function updateMediaMeta(rel: string, patch: Parameters<typeof updateAssetMeta>[1]) {
  return updateAssetMeta(rel, patch);
}

export async function assignMediaCategory(rels: string[], categoryId: string | null): Promise<void> {
  for (const rel of rels) await updateAssetMeta(rel, { categoryId });
}

export async function addTagsToMedia(rels: string[], tags: string[], existing: Map<string, string[]>): Promise<void> {
  const clean = cleanTags(tags);
  if (!clean.length) return;
  for (const rel of rels) {
    const merged = cleanTags([...(existing.get(rel) || []), ...clean]);
    await updateAssetMeta(rel, { tags: merged });
  }
}

export async function createMediaCategory(name: string, parentId?: string): Promise<MediaCategory[]> {
  const title = name.trim().slice(0, 60);
  if (!title) return getMediaCategories();
  const categories = await getMediaCategories();
  const item: MediaCategory = {
    id: `cat-${crypto.randomUUID()}`,
    name: title,
    ...(parentId ? { parentId } : {}),
    updatedAt: new Date().toISOString(),
  };
  return saveMediaCategories([...categories, item]);
}

export async function renameMediaCategory(id: string, name: string): Promise<MediaCategory[]> {
  const title = name.trim().slice(0, 60);
  const categories = await getMediaCategories();
  if (!title) return categories;
  return saveMediaCategories(
    categories.map((item) =>
      item.id === id ? { ...item, name: title, updatedAt: new Date().toISOString() } : item,
    ),
  );
}

export async function deleteMediaCategory(id: string): Promise<MediaCategory[]> {
  const categories = await getMediaCategories();
  const drop = descendantCategoryIds(categories, id);
  await removeMediaCategories([...drop]);
  return (await getMediaCategories()).filter((item) => !drop.has(item.id));
}

export function mediaChanged() {
  window.dispatchEvent(new Event(MEDIA_CHANGED_EVENT));
}

/* ---------------- 图组 ---------------- */

/** 把选中的图片装进一个新文件夹（图组）；一张图片也能建，没有图片返回 null */
export async function groupMediaItems(
  rels: string[],
  name?: string,
  parentId?: string | null,
): Promise<string | null> {
  const id = await createMediaGroup(rels, name, parentId);
  if (id) mediaChanged();
  return id;
}

/** 新建空文件夹（图组） */
export async function createFolder(name: string, parentId?: string | null): Promise<string> {
  const id = await createMediaFolder(name, parentId);
  mediaChanged();
  return id;
}

/** 把文件夹移到另一个文件夹下；parentId 为 null 表示移到根目录 */
export async function moveMediaGroup(id: string, parentId: string | null): Promise<void> {
  await updateMediaGroup(id, { parentId });
  mediaChanged();
}

/** 把图片追加到已有图组末尾；返回实际加入的数量 */
export async function addMediaToGroup(id: string, rels: string[]): Promise<number> {
  const added = await appendMediaGroupMembers(id, rels);
  if (added) mediaChanged();
  return added;
}

export async function renameMediaGroup(id: string, name: string): Promise<void> {
  await updateMediaGroup(id, { name });
  mediaChanged();
}

/** 整组说明：写清这组图是什么、用在哪、主图选哪张 */
export async function describeMediaGroup(id: string, note: string): Promise<void> {
  await updateMediaGroup(id, { note });
  mediaChanged();
}

/** 改组内短说明（如「正面 / 红色款 / 64GB」） */
export async function captionMedia(rel: string, caption: string): Promise<void> {
  await setGroupCaption(rel, caption);
  mediaChanged();
}

export async function reorderGroupMedia(id: string, rels: string[]): Promise<void> {
  await reorderMediaGroup(id, rels);
  mediaChanged();
}

/** 设为封面：把这张图挪到组内第一位 */
export async function coverGroupMedia(id: string, rel: string): Promise<void> {
  await setGroupCover(id, rel);
  mediaChanged();
}

export async function removeMediaFromGroup(rel: string): Promise<void> {
  await removeFromMediaGroup(rel);
  mediaChanged();
}

/** 解散图组：图片本身与笔记链接不受影响 */
export async function dissolveGroup(id: string): Promise<void> {
  await dissolveMediaGroup(id);
  mediaChanged();
}

/** 组内成员按 groupOrder 排好（第一张即封面） */
export function groupMembersOf(items: MediaItem[], groupId: string): MediaItem[] {
  return items
    .filter((item) => item.groupId === groupId)
    .sort((a, b) => {
      const oa = typeof a.groupOrder === 'number' ? a.groupOrder : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.groupOrder === 'number' ? b.groupOrder : Number.MAX_SAFE_INTEGER;
      return oa - ob || a.rel.localeCompare(b.rel);
    });
}

/** 把整组按顺序插进笔记：每张图一行，组内说明跟一张斜体图注 */
export function markdownForGroup(members: MediaItem[], notePath: string): string {
  const lines = members.map((item) => {
    const md = markdownForMedia(item, notePath);
    if (!md) return '';
    if (!item.groupCaption || !item.image) return md;
    return `${md}\n*${item.groupCaption}*`;
  });
  return lines.filter(Boolean).join('\n\n');
}

/* ---------------- 删除 / 上传 / 插入 ---------------- */

export interface RetireLocalResult {
  /** 传过七牛云：文件移出 Git，本机缓存保留 */
  moved: number;
  /** 没传过七牛云：本机文件直接删除 */
  deleted: number;
  /** 还有本地链接没换成云端地址，或缓存写不进去：先留在仓库里，避免笔记断图 */
  kept: number;
  failed: number;
}

/**
 * 把原图复制到 .glimnote/local 缓存（不进 Git）。
 * 返回 false 表示缓存写不进去，调用方应保留仓库里的原文件。
 */
export async function archiveOriginalToCache(item: { abs: string; rel: string }): Promise<boolean> {
  try {
    const bytes = await readBinary(item.abs);
    await writeBinary(cachedOriginalAbs(item), bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * 退掉一张素材在 Git 仓库里的副本。上传过云端的会先把全仓库引用换成
 * 云端链接，再复制到 .glimnote/local 缓存并从仓库删掉；没传过的直接删。
 * 引用换不干净或缓存写不进去时保留原文件。
 */
async function retireLocalFile(item: MediaItem, url?: string): Promise<'removed' | 'kept' | 'failed'> {
  const cloud = url || item.uploaded;
  if (cloud) {
    const replaced = await replaceAssetReferences(item.abs, cloud);
    if (replaced.remaining > 0) return 'kept';
    if (!(await archiveOriginalToCache(item))) return 'kept';
  }
  try {
    await deleteLocalAsset(item.abs);
    return 'removed';
  } catch {
    return 'failed';
  }
}

/** 上传成功后把原图移出 Git：按用户要求，仓库里不保留、电脑上留缓存 */
export async function retireUploadedLocal(item: MediaItem, url?: string) {
  const outcome = await retireLocalFile(item, url);
  mediaChanged();
  return outcome;
}

/** 批量把本机文件移出 Git（已上传的）或删除（未上传的） */
export async function retireLocalMedia(items: MediaItem[]): Promise<RetireLocalResult> {
  const out: RetireLocalResult = { moved: 0, deleted: 0, kept: 0, failed: 0 };
  for (const item of items) {
    if (!item.local) continue;
    const uploaded = Boolean(item.uploaded);
    const outcome = await retireLocalFile(item);
    if (outcome === 'removed') {
      if (uploaded) out.moved += 1;
      else out.deleted += 1;
    } else if (outcome === 'kept') out.kept += 1;
    else out.failed += 1;
  }
  mediaChanged();
  return out;
}

/** 忘记云端记录（不删七牛云上的文件，只从素材库隐藏）；本机原图缓存一起清掉 */
export async function forgetCloudMedia(items: MediaItem[]): Promise<void> {
  for (const item of items) {
    if (item.local || !item.uploaded) continue;
    await forgetAssetUploaded(item.rel);
    await removePath(cachedOriginalAbs(item)).catch(() => {});
  }
  mediaChanged();
}

/** 素材库里的独立上传：必须开着七牛云，只存云端，不写仓库 */
export async function uploadMediaFile(file: File): Promise<{ rel: string; url: string; size: number }> {
  const cfg = loadQiniuConfig();
  if (!cfg) throw new Error('独立上传需要先开启七牛云存储');
  const { dir, name, bytes } = await assetLocation(file);
  const rel = `${dir}/${name}`;
  const url = await uploadQiniuFile(file, cfg, rel);
  await registerCloudAsset(rel, url, bytes.length);
  return { rel, url, size: bytes.length };
}

/** 生成插入到笔记里的 Markdown；本机有文件优先用相对路径，只有云端副本时用外链 */
export function markdownForMedia(item: MediaItem, notePath: string): string {
  const src = item.local
    ? `${'../'.repeat(Math.max(0, notePath.split('/').length - 1))}${item.rel}`
    : item.uploaded || '';
  if (!src) return '';
  const label = item.title || item.name;
  return item.image ? `![${label}](${src})` : `[${label}](${src})`;
}

/** 云端图片的缩略地址：七牛 imageView2 按需裁剪，列表不用下载整张原图 */
export function cloudThumbUrl(item: MediaItem, width = 360, height = 270): string {
  if (!item.uploaded || !item.image) return '';
  const sep = item.uploaded.includes('?') ? '&' : '?';
  return `${item.uploaded}${sep}imageView2/1/w/${width}/h/${height}`;
}

export function publicUrlOf(item: MediaItem): string {
  if (item.uploaded) return item.uploaded;
  const cfg = readQiniuConfig();
  return cfg ? `${cfg.domain}/${item.rel}` : '';
}

/* ---------------- 已上传素材的原图缓存：移出 Git，留在电脑上 ---------------- */

/**
 * 上传到七牛云后，原图从 assets/ 移到这个目录：Git 不再保存图片，
 * 但本机仍有一份可离线查看。.glimnote/local 已被同步层排除。
 */
export const LOCAL_ORIGINALS_DIR = `${ROOT}/.glimnote/local/media/originals`;

export function cachedOriginalAbs(item: { rel: string }) {
  return `${LOCAL_ORIGINALS_DIR}/${item.rel}`;
}

/** 本机缓存里有哪些原图（按仓库相对路径） */
async function scanCachedOriginals(): Promise<Set<string>> {
  const rows = await listFiles(LOCAL_ORIGINALS_DIR);
  return new Set(rows.map((path) => path.slice(LOCAL_ORIGINALS_DIR.length + 1)));
}

/** 读本机缓存的原图做成 blob URL；没有缓存返回 null，调用方回退到云端地址 */
export async function cachedOriginalUrl(item: MediaItem): Promise<string | null> {
  try {
    const bytes = await readBinary(cachedOriginalAbs(item));
    return URL.createObjectURL(
      new Blob([bytes.slice().buffer as ArrayBuffer], {
        type: mimeOf(item.rel) || 'application/octet-stream',
      }),
    );
  } catch {
    return null;
  }
}

/* ---------------- 缩略图：只在本机缓存，不进仓库 ---------------- */

const THUMB_DIR = `${ROOT}/.glimnote/local/media/thumbs`;
/** 长边缩到 480px，网格与详情预览都够清晰，滚动大图不再每张都解码整张原图 */
const THUMB_EDGE = 480;
/** 小于这个体积的图直接看原图，省下解码与转码 */
const THUMB_MIN_BYTES = 300 * 1024;

const thumbs = new Map<string, string | null>();
const thumbJobs = new Map<string, Promise<string | null>>();

function thumbFileOf(item: MediaItem) {
  let h = 2166136261;
  const src = `${item.rel}|${item.size}`;
  for (let i = 0; i < src.length; i += 1) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${THUMB_DIR}/${(h >>> 0).toString(36)}-${item.size}.webp`;
}

async function downscaleImage(bytes: Uint8Array): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(new Blob([bytes.slice().buffer as ArrayBuffer]));
    const edge = Math.max(bitmap.width, bitmap.height);
    if (edge <= THUMB_EDGE) return null;
    const scale = THUMB_EDGE / edge;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/webp', 0.82);
    });
    // 压完反而更大（老图格式本来就很省）就不如直接用原图
    if (!blob || blob.size >= bytes.length) return null;
    return blob;
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

/**
 * 本机图片的缩略图地址：优先用缓存文件，没有就把原图缩小后写进
 * .glimnote/local/media/thumbs（同样被同步层排除）。返回 null 表示这张图
 * 用原图更合适，调用方回退到 loadAssetUrl。
 */
export function thumbnailUrl(item: MediaItem): Promise<string | null> {
  if (!item.image) return Promise.resolve(null);
  if (!item.local && !item.cached) return Promise.resolve(cloudThumbUrl(item) || null);
  if (item.local && item.size > 0 && item.size < THUMB_MIN_BYTES) return Promise.resolve(null);

  const key = `${item.rel}|${item.size}`;
  const cached = thumbs.get(key);
  if (cached !== undefined) return Promise.resolve(cached);
  const running = thumbJobs.get(key);
  if (running) return running;

  const task = (async (): Promise<string | null> => {
    const file = thumbFileOf(item);
    try {
      const bytes = await readBinary(file);
      const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'image/webp' }));
      thumbs.set(key, url);
      return url;
    } catch {
      /* 第一次还没有缓存 */
    }
    try {
      const bytes = await readBinary(item.local ? item.abs : cachedOriginalAbs(item));
      const blob = await downscaleImage(bytes);
      if (!blob) {
        if (item.local) {
          thumbs.set(key, null);
          return null;
        }
        // 缓存里的原图本身就不大，直接当缩略图用，离线也能看
        const url = URL.createObjectURL(
          new Blob([bytes.slice().buffer as ArrayBuffer], { type: mimeOf(item.rel) || undefined }),
        );
        thumbs.set(key, url);
        return url;
      }
      await writeBinary(file, new Uint8Array(await blob.arrayBuffer())).catch(() => {});
      const url = URL.createObjectURL(blob);
      thumbs.set(key, url);
      return url;
    } catch {
      thumbs.set(key, null);
      return null;
    }
  })();

  thumbJobs.set(key, task);
  task.then(
    () => thumbJobs.delete(key),
    () => thumbJobs.delete(key),
  );
  return task;
}

/* ---------------- 以图搜图：64 位 dHash ---------------- */

const HASH_PATH = `${ROOT}/.glimnote/local/media/dhash.json`;
interface HashFile {
  v: number;
  hashes: Record<string, string>;
}

let hashes: Map<string, string> | null = null;
let hashLoading: Promise<Map<string, string>> | null = null;
let persistTimer: number | null = null;

function hashKey(item: MediaItem) {
  return `${item.rel}|${item.size}|${item.local ? 'l' : 'c'}`;
}

async function loadHashes(): Promise<Map<string, string>> {
  if (hashes) return hashes;
  if (hashLoading) return hashLoading;
  hashLoading = (async () => {
    const map = new Map<string, string>();
    try {
      const parsed = JSON.parse(await readText(HASH_PATH)) as Partial<HashFile> | null;
      for (const [key, value] of Object.entries(parsed?.hashes || {})) {
        if (typeof value === 'string' && value.length === 16) map.set(key, value);
      }
    } catch {
      /* 第一次还没有缓存 */
    }
    hashes = map;
    return map;
  })();
  try {
    return await hashLoading;
  } finally {
    hashLoading = null;
  }
}

function scheduleHashPersist() {
  if (!hashes) return;
  if (persistTimer) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    if (!hashes) return;
    const body = JSON.stringify({ v: 1, hashes: Object.fromEntries(hashes) } satisfies HashFile);
    void writeText(HASH_PATH, body).catch(() => {});
  }, 800);
}

/** 把图片缩到 9×8 灰度，比较相邻像素，得到 64 位指纹（16 个十六进制字符） */
export async function hashBlob(blob: Blob): Promise<string | null> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob);
    const width = 9;
    const height = 8;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    const gray: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      gray.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
    let bits = '';
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width - 1; x += 1) {
        bits += gray[y * width + x] > gray[y * width + x + 1] ? '1' : '0';
      }
    }
    let hex = '';
    for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

/** 取一张素材的指纹；云端图片拿不到 CORS 时返回 null，只影响以图搜图 */
export async function hashMedia(item: MediaItem): Promise<string | null> {
  if (!item.image) return null;
  const cache = await loadHashes();
  const key = hashKey(item);
  const cached = cache.get(key);
  if (cached) return cached;
  try {
    let blob: Blob | null = null;
    if (item.local) {
      const bytes = await readBinary(item.abs);
      blob = new Blob([bytes.slice().buffer as ArrayBuffer]);
    } else if (item.uploaded) {
      const res = await fetch(item.uploaded, { mode: 'cors' });
      if (!res.ok) return null;
      blob = await res.blob();
    }
    if (!blob) return null;
    const value = await hashBlob(blob);
    if (!value) return null;
    cache.set(key, value);
    scheduleHashPersist();
    return value;
  } catch {
    return null;
  }
}

function popcount(n: number) {
  let count = 0;
  while (n) {
    n &= n - 1;
    count += 1;
  }
  return count;
}

/** 两个 dHash 的汉明距离：0 表示几乎一样，越大越不像 */
export function hammingDistance(a: string, b: string) {
  if (a.length !== b.length) return 64;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff += popcount(parseInt(a[i], 16) ^ parseInt(b[i], 16));
  }
  return diff;
}

export interface SimilarMedia {
  item: MediaItem;
  distance: number;
}

/** 按指纹给素材排序；最多取 24 张，距离阈值内才返回 */
export async function findSimilarMedia(
  queryHash: string,
  items: MediaItem[],
  onProgress?: (done: number, total: number) => void,
  threshold = 16,
): Promise<SimilarMedia[]> {
  const images = items.filter((item) => item.image);
  const out: SimilarMedia[] = [];
  let done = 0;
  for (let i = 0; i < images.length; i += 3) {
    await Promise.all(
      images.slice(i, i + 3).map(async (item) => {
        const hash = await hashMedia(item);
        done += 1;
        if (!hash) return;
        const distance = hammingDistance(queryHash, hash);
        if (distance <= threshold) out.push({ item, distance });
      }),
    );
    onProgress?.(Math.min(done, images.length), images.length);
  }
  return out.sort((a, b) => a.distance - b.distance).slice(0, 24);
}
