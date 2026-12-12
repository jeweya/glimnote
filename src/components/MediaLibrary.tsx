import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  FileInput,
  FileText,
  Folder,
  FolderPlus,
  FolderTree,
  Grid3x3,
  GripVertical,
  HardDrive,
  Image as ImageIcon,
  Images,
  Layers,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  ScanText,
  Search,
  SlidersHorizontal,
  Star,
  StickyNote,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../store/app';
import { useT } from '../lib/i18n';
import { cn } from '../lib/utils';
import { readBinary } from '../lib/storage';
import { mimeOf } from '../lib/assets';
import {
  findAssetReferences,
  formatAssetSize,
  markAssetUploaded,
  uploadLocalAsset,
} from '../lib/assetLibrary';
import { cleanTags, registerCloudAsset } from '../lib/assetIndex';
import { isQiniuEnabled } from '../lib/qiniu';
import { loadAssetUrl } from '../lib/rich/assetUrls';
import { desktop } from '../lib/desktop';
import {
  DEFAULT_MEDIA_FILTERS,
  MEDIA_CHANGED_EVENT,
  addMediaToGroup,
  addTagsToMedia,
  assignMediaCategory,
  cachedOriginalUrl,
  captionMedia,
  categoryLabel,
  cloudThumbUrl,
  coverGroupMedia,
  createFolder,
  createMediaCategory,
  deleteMediaCategory,
  describeMediaGroup,
  dissolveGroup,
  filterMedia,
  findSimilarMedia,
  forgetCloudMedia,
  groupMediaItems,
  groupMembersOf,
  hashBlob,
  hashMedia,
  loadMediaCatalog,
  markdownForGroup,
  markdownForMedia,
  moveMediaGroup,
  publicUrlOf,
  removeMediaFromGroup,
  renameMediaCategory,
  renameMediaGroup,
  reorderGroupMedia,
  retireLocalMedia,
  retireUploadedLocal,
  tagCounts,
  thumbnailUrl,
  updateMediaMeta,
  uploadMediaFile,
  type MediaCategory,
  type MediaFilters,
  type MediaGroup,
  type MediaItem,
  type MediaKind,
  type MediaSort,
  type MediaStatus,
} from '../lib/mediaLibrary';
import {
  MEDIA_OCR_EVENT,
  deleteOcr,
  ocrAvailability,
  onOcrProgress,
  recognizeMedia,
  type OcrAvailability,
} from '../lib/mediaOcr';
import { ConfirmDialog } from './Confirm';
import { Menu, type MenuEntry } from './Menu';

/** 图片地址：本机文件走 blob URL，云端走七牛裁剪缩略图 */
function MediaImage({
  item,
  className,
  full = false,
  alt,
}: {
  item: MediaItem;
  className?: string;
  full?: boolean;
  alt?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setSrc(null);
    if (!item.image) return () => {};
    if (!item.local) {
      void (async () => {
        // 移出 Git 的素材本机可能还留着原图缓存，优先用它，离线也能看
        if (full) {
          if (item.cached) {
            const url = await cachedOriginalUrl(item);
            if (!alive) return;
            if (url) {
              setSrc(url);
              return;
            }
          }
          if (alive) setSrc(item.uploaded || '');
          return;
        }
        const thumb = await thumbnailUrl(item);
        if (alive) setSrc(thumb || cloudThumbUrl(item));
      })();
      return () => {
        alive = false;
      };
    }
    void (async () => {
      // 列表里先出本机缓存的缩略图，大图滚动时不用每张都解码整张原图
      if (!full) {
        const thumb = await thumbnailUrl(item);
        if (!alive) return;
        if (thumb) {
          setSrc(thumb);
          return;
        }
      }
      const url = await loadAssetUrl(item.abs);
      if (alive) setSrc(url);
    })();
    return () => {
      alive = false;
    };
  }, [item.abs, item.local, item.cached, item.uploaded, item.image, item.size, full]);
  if (!src) {
    return (
      <span className={cn('media-noimg', className)} aria-hidden>
        {item.image ? <ImageIcon size={22} strokeWidth={1.6} /> : <FileText size={22} strokeWidth={1.6} />}
      </span>
    );
  }
  return (
    <img
      className={className}
      src={src}
      alt={alt || item.title || item.name}
      loading={full ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  );
}

interface CatOption {
  id: string;
  name: string;
  depth: number;
  path: string;
}

/** 把分类树摊平成下拉框选项；带缩进，父级在前 */
function categoryOptions(categories: MediaCategory[]): CatOption[] {
  const byParent = new Map<string, MediaCategory[]>();
  const ids = new Set(categories.map((item) => item.id));
  for (const item of categories) {
    const parent = item.parentId && ids.has(item.parentId) ? item.parentId : '';
    const list = byParent.get(parent) || [];
    list.push(item);
    byParent.set(parent, list);
  }
  const out: CatOption[] = [];
  const seen = new Set<string>();
  const walk = (parent: string, depth: number) => {
    const list = (byParent.get(parent) || []).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    for (const item of list) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push({ id: item.id, name: item.name, depth, path: categoryLabel(categories, item.id) });
      walk(item.id, depth + 1);
    }
  };
  walk('', 0);
  // 数据坏掉形成环时，剩下的也列出来，不让分类凭空消失
  for (const item of categories) {
    if (!seen.has(item.id)) out.push({ id: item.id, name: item.name, depth: 0, path: item.name });
  }
  return out;
}

interface SimilarState {
  label: string;
  queryHash: string;
  distances: Map<string, number>;
  order: string[];
}

type MediaGridSize = 'large' | 'small';
type MediaGroupMode = 'group' | 'flat';

const GRID_SIZE_KEY = 'glimnote.mediaGrid';
const GROUP_MODE_KEY = 'glimnote.mediaGroupMode';
const PAGE_SIZE = 60;

/** 记住用户选的大图 / 小图；读不到或写坏时回落到现在的大图 */
function initialGridSize(): MediaGridSize {
  try {
    return localStorage.getItem(GRID_SIZE_KEY) === 'small' ? 'small' : 'large';
  } catch {
    return 'large';
  }
}

/** 默认按组展示；用户切到平铺后记住选择 */
function initialGroupMode(): MediaGroupMode {
  try {
    return localStorage.getItem(GROUP_MODE_KEY) === 'flat' ? 'flat' : 'group';
  } catch {
    return 'group';
  }
}

/** 网格里的一个展示单元：普通素材，或一个文件夹（图组） */
type MediaUnit =
  | { key: string; kind: 'item'; item: MediaItem }
  | { key: string; kind: 'group'; group: MediaGroup };

/** 文件夹卡片要用的汇总信息：图片数、子文件夹数、封面预览、整棵子树的图片 rel */
interface FolderStats {
  /** 子树里的图片总数 */
  images: number;
  /** 直属子文件夹数量 */
  folders: number;
  /** 直接放在这个文件夹里的图片数 */
  direct: number;
  /** 最多三张封面预览，先取自己的图片，不够再从子文件夹补 */
  preview: MediaItem[];
  /** 整棵子树里的全部图片 rel，用于「选择整个文件夹」 */
  rels: string[];
}

/** 页码只列首尾和当前附近的几页，中间用省略号，避免几十页时把底栏撑爆 */
function pageList(current: number, total: number): (number | 'gap')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const nums = [...new Set([1, total, current - 1, current, current + 1])]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  for (let i = 0; i < nums.length; i += 1) {
    if (i > 0 && nums[i] - nums[i - 1] > 1) out.push('gap');
    out.push(nums[i]);
  }
  return out;
}

export function MediaLibrary() {
  const t = useT();
  const toast = useApp((s) => s.toast);
  const notes = useApp((s) => s.notes);
  const current = useApp((s) => s.current);
  const updateContent = useApp((s) => s.updateContent);

  const [catalog, setCatalog] = useState<{
    items: MediaItem[];
    categories: MediaCategory[];
    groups: MediaGroup[];
  }>({
    items: [],
    categories: [],
    groups: [],
  });
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<MediaFilters>(DEFAULT_MEDIA_FILTERS);
  const [gridSize, setGridSize] = useState<MediaGridSize>(initialGridSize);
  const [groupMode, setGroupMode] = useState<MediaGroupMode>(initialGroupMode);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailRel, setDetailRel] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ item: MediaItem; x: number; y: number } | null>(null);
  const [lightbox, setLightbox] = useState<MediaItem | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  /** 「筛选」菜单：类型、来源、分类、标签都收在这里 */
  const [filterOpen, setFilterOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [batchTagOpen, setBatchTagOpen] = useState(false);
  const [batchTag, setBatchTag] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'local' | 'cloud'; rels: string[] } | null>(null);
  /** 当前所在的文件夹；null 表示素材库根目录 */
  const [folderId, setFolderId] = useState<string | null>(null);
  const [groupDetailId, setGroupDetailId] = useState<string | null>(null);
  const [groupDialog, setGroupDialog] = useState<{
    rels: string[];
    name: string;
    note: string;
    parentId: string | null;
  } | null>(null);
  const [groupPick, setGroupPick] = useState<{ rels: string[]; groupId: string } | null>(null);
  const [groupTitleDraft, setGroupTitleDraft] = useState('');
  const [groupNoteDraft, setGroupNoteDraft] = useState('');
  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({});
  const [confirmDissolve, setConfirmDissolve] = useState<string | null>(null);
  /** 正在拖动调整顺序的图片 */
  const [dragRel, setDragRel] = useState<string | null>(null);
  /** 拖动时的落点：放到哪张图的前面 / 后面 */
  const [dropHint, setDropHint] = useState<{ rel: string; after: boolean } | null>(null);
  const [similar, setSimilar] = useState<SimilarState | null>(null);
  const [similarBusy, setSimilarBusy] = useState(false);
  const [similarProgress, setSimilarProgress] = useState<{ done: number; total: number } | null>(null);
  const [ocrInfo, setOcrInfo] = useState<OcrAvailability | null>(null);
  const [ocrBusy, setOcrBusy] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [ocrStatus, setOcrStatus] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [tagInput, setTagInput] = useState('');

  const uploadRef = useRef<HTMLInputElement>(null);
  const similarRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const filterWrapRef = useRef<HTMLDivElement>(null);
  const groupDetailRef = useRef<HTMLElement>(null);
  const ocrJob = useRef<{ id: string; rel: string } | null>(null);
  /** 滑动刷选：按住左键划过缩略图连续选择；没移动时仍按单击打开详情 */
  const paintRef = useRef<{
    action: 'add' | 'remove';
    moved: boolean;
    startX: number;
    startY: number;
    startRels: string[];
    visited: Set<string>;
  } | null>(null);
  const suppressClickRef = useRef(0);
  const lastAnchorRef = useRef<string | null>(null);

  const reload = useCallback(
    async (force = false, quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const next = await loadMediaCatalog(force);
        setCatalog(next);
      } catch (err) {
        if (!quiet) toast(`${t('读取素材库失败')}：${err instanceof Error ? err.message : String(err)}`, 'warn');
      } finally {
        // 首次加载也是 quiet 的（不闪 toast），这里必须无条件结束加载态，
        // 否则会永远停在「正在整理素材…」
        setLoading(false);
      }
    },
    [t, toast],
  );

  useEffect(() => {
    void reload(false, true);
    const onChanged = () => void reload(false, true);
    window.addEventListener(MEDIA_CHANGED_EVENT, onChanged);
    window.addEventListener(MEDIA_OCR_EVENT, onChanged);
    return () => {
      window.removeEventListener(MEDIA_CHANGED_EVENT, onChanged);
      window.removeEventListener(MEDIA_OCR_EVENT, onChanged);
    };
  }, [reload]);

  useEffect(() => {
    void ocrAvailability().then(setOcrInfo);
  }, []);

  useEffect(
    () =>
      onOcrProgress((progress) => {
        if (ocrJob.current?.id !== progress.id) return;
        setOcrStatus(progress.status || '');
        setOcrProgress(Math.round((progress.progress || 0) * 100));
      }),
    [],
  );

  const items = catalog.items;
  const stats = useMemo(() => {
    let size = 0;
    let images = 0;
    let ocr = 0;
    for (const item of items) {
      size += item.size;
      if (item.image) images += 1;
      if (item.ocr) ocr += 1;
    }
    return { size, images, ocr, files: items.length - images };
  }, [items]);

  const tags = useMemo(() => tagCounts(items), [items]);
  const options = useMemo(() => categoryOptions(catalog.categories), [catalog.categories]);

  const filtered = useMemo(
    () => filterMedia(items, catalog.categories, filters, catalog.groups),
    [items, catalog.categories, catalog.groups, filters],
  );
  const byRel = useMemo(() => new Map(items.map((item) => [item.rel, item])), [items]);
  const visible = useMemo(() => {
    if (!similar) return filtered;
    return filtered
      .filter((item) => similar.distances.has(item.rel))
      .sort((a, b) => (similar.distances.get(a.rel) || 0) - (similar.distances.get(b.rel) || 0));
  }, [filtered, similar]);
  // 全选 / Shift 连选都按当前筛选结果的顺序来，跨页也能一次选完
  const visibleRels = useMemo(() => visible.map((item) => item.rel), [visible]);

  const groupsById = useMemo(
    () => new Map(catalog.groups.map((group) => [group.id, group])),
    [catalog.groups],
  );
  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.groupId) counts.set(item.groupId, (counts.get(item.groupId) || 0) + 1);
    }
    return counts;
  }, [items]);

  /** 子文件夹按父级分组；根目录用空串做 key，名称按中文习惯排序 */
  const folderChildren = useMemo(() => {
    const map = new Map<string, MediaGroup[]>();
    for (const group of catalog.groups) {
      const parent = group.parentId && groupsById.has(group.parentId) ? group.parentId : '';
      const list = map.get(parent) || [];
      list.push(group);
      map.set(parent, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    return map;
  }, [catalog.groups, groupsById]);

  /** 所有文件夹按树摊平并带缩进，移动到文件夹的下拉框共用 */
  const folderRows = useMemo(() => {
    const out: { group: MediaGroup; depth: number }[] = [];
    const seen = new Set<string>();
    const walk = (parent: string, depth: number) => {
      for (const group of folderChildren.get(parent) || []) {
        if (seen.has(group.id)) continue;
        seen.add(group.id);
        out.push({ group, depth });
        walk(group.id, depth + 1);
      }
    };
    walk('', 0);
    // 数据坏掉形成环时把剩下的也列出来，别让文件夹凭空消失
    for (const group of catalog.groups) {
      if (!seen.has(group.id)) out.push({ group, depth: 0 });
    }
    return out;
  }, [catalog.groups, folderChildren]);

  /** 每个文件夹的汇总：图片总数、子文件夹数、封面和整棵子树的 rel */
  const folderStats = useMemo(() => {
    const map = new Map<string, FolderStats>();
    const walk = (id: string): FolderStats => {
      const cached = map.get(id);
      if (cached) return cached;
      const direct = groupMembersOf(items, id);
      const children = folderChildren.get(id) || [];
      const result: FolderStats = {
        images: direct.length,
        folders: children.length,
        direct: direct.length,
        preview: [...direct],
        rels: direct.map((member) => member.rel),
      };
      // 先放进 map 占位：数据坏掉形成环时也能停下来
      map.set(id, result);
      for (const child of children) {
        const sub = walk(child.id);
        result.images += sub.images;
        result.rels.push(...sub.rels);
        if (result.preview.length >= 3) continue;
        for (const member of sub.preview) {
          if (result.preview.length >= 3) break;
          if (!result.preview.some((row) => row.rel === member.rel)) result.preview.push(member);
        }
      }
      result.preview = result.preview.slice(0, 3);
      return result;
    };
    for (const group of catalog.groups) walk(group.id);
    return map;
  }, [catalog.groups, folderChildren, items]);

  /** 从根目录到当前文件夹的面包屑 */
  const folderPath = useMemo(() => {
    if (!folderId) return [] as MediaGroup[];
    const path: MediaGroup[] = [];
    const seen = new Set<string>();
    let current = groupsById.get(folderId);
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      path.unshift(current);
      current = current.parentId ? groupsById.get(current.parentId) : undefined;
    }
    return path;
  }, [folderId, groupsById]);

  // 搜索或筛选时退回平铺结果，避免结果散落在看不到的文件夹里
  const hasActiveFilter = Boolean(
    filters.query.trim() ||
      filters.kind !== 'all' ||
      filters.status !== 'all' ||
      filters.categoryId ||
      filters.tag ||
      similar,
  );
  const flatDisplay = groupMode === 'flat' || Boolean(similar) || hasActiveFilter;
  const folderView = groupMode === 'group' && !flatDisplay;
  const currentStats = folderId ? folderStats.get(folderId) : undefined;

  // 分页按「文件夹」算，避免一个文件夹被拆到两页
  const units = useMemo<MediaUnit[]>(() => {
    if (!folderView) return visible.map((item) => ({ key: `i:${item.rel}`, kind: 'item', item }));
    const folders: MediaUnit[] = [];
    // 文件夹排在前面，和文件管理器一致
    for (const group of folderChildren.get(folderId || '') || []) {
      folders.push({ key: `g:${group.id}`, kind: 'group', group });
    }
    const direct: MediaUnit[] = [];
    for (const item of visible) {
      if (item.groupId) {
        // 只有直接放在当前文件夹里的图片才在这一层显示
        if (folderId && item.groupId === folderId) direct.push({ key: `i:${item.rel}`, kind: 'item', item });
        continue;
      }
      if (!folderId) direct.push({ key: `i:${item.rel}`, kind: 'item', item });
    }
    if (folderId) {
      // 文件夹内图片按手动顺序显示；拖动调整的就是这个顺序，第一张是封面
      const order = new Map(
        groupMembersOf(items, folderId).map((member, index) => [member.rel, index]),
      );
      direct.sort((a, b) => {
        const ia = a.kind === 'item' ? order.get(a.item.rel) ?? Number.MAX_SAFE_INTEGER : 0;
        const ib = b.kind === 'item' ? order.get(b.item.rel) ?? Number.MAX_SAFE_INTEGER : 0;
        return ia - ib;
      });
    }
    return [...folders, ...direct];
  }, [visible, folderView, folderChildren, folderId, items]);

  /** 当前这一层能被全选 / 连选的图片：文件夹按整棵子树计算 */
  const selectableRels = useMemo(() => {
    if (!folderView) return visibleRels;
    const out: string[] = [];
    for (const unit of units) {
      const rels =
        unit.kind === 'item' ? [unit.item.rel] : folderStats.get(unit.group.id)?.rels || [];
      for (const rel of rels) if (!out.includes(rel)) out.push(rel);
    }
    return out;
  }, [folderView, visibleRels, units, folderStats]);

  const allVisibleSelected =
    selectableRels.length > 0 && selectableRels.every((rel) => selected.has(rel));

  const pageCount = Math.max(1, Math.ceil(units.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  // 只渲染当前页：几百上千张图时，全部挂到 DOM 上滚动会越来越卡
  const pageUnits = useMemo(
    () => units.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [units, safePage],
  );

  useEffect(() => {
    // 筛选、排序、展示方式、当前文件夹或搜图结果变了就回第一页
    setPage(1);
  }, [filters, similar, groupMode, folderId]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [safePage]);

  const selectedItems = useMemo(() => items.filter((item) => selected.has(item.rel)), [items, selected]);
  const selectedLocal = selectedItems.filter((item) => item.local);
  const selectedAllUploaded = selectedLocal.length > 0 && selectedLocal.every((item) => item.uploaded);
  const selectedHasUploaded = selectedLocal.some((item) => item.uploaded);
  const selectedHasFresh = selectedLocal.some((item) => !item.uploaded);
  const detail = detailRel ? byRel.get(detailRel) || null : null;
  const groupDetail = groupDetailId
    ? catalog.groups.find((group) => group.id === groupDetailId) || null
    : null;
  const groupDetailMembers = useMemo(
    () => (groupDetail ? groupMembersOf(items, groupDetail.id) : []),
    [groupDetail, items],
  );

  /** 移动到文件夹时排除自己和自己下面的整棵子树，避免把这一支剪断 */
  const moveTargetRows = useMemo(() => {
    if (!groupDetail) return [];
    const excluded = new Set<string>([groupDetail.id]);
    const walk = (id: string) => {
      for (const child of folderChildren.get(id) || []) {
        if (excluded.has(child.id)) continue;
        excluded.add(child.id);
        walk(child.id);
      }
    };
    walk(groupDetail.id);
    return folderRows.filter((row) => !excluded.has(row.group.id));
  }, [groupDetail, folderChildren, folderRows]);

  /** 灯箱在当前筛选结果里的图片之间前后切换 */
  const lightboxList = useMemo(() => visible.filter((item) => item.image), [visible]);
  const stepLightbox = (dir: number) => {
    if (!lightbox || !lightboxList.length) return;
    const at = lightboxList.findIndex((item) => item.rel === lightbox.rel);
    const next = lightboxList[(at + dir + lightboxList.length) % lightboxList.length];
    if (next) setLightbox(next);
  };

  useEffect(() => {
    if (!detailRel) return;
    if (!byRel.has(detailRel)) setDetailRel(null);
  }, [byRel, detailRel]);

  useEffect(() => {
    if (!detail) return;
    setDraftTitle(detail.title || '');
    setDraftNote(detail.note || '');
    setTagInput('');
    setBatchTagOpen(false);
    // 只在切换素材时重置草稿；同一条素材的标签 / 分类变化不要打断正在输入的内容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.rel]);

  useEffect(() => {
    if (groupDetailId && !catalog.groups.some((group) => group.id === groupDetailId)) {
      setGroupDetailId(null);
    }
  }, [catalog.groups, groupDetailId]);

  // 当前文件夹被删掉（或同步过来不存在了）就退回根目录
  useEffect(() => {
    if (folderId && !groupsById.has(folderId)) setFolderId(null);
  }, [folderId, groupsById]);

  // 素材详情和图组详情共用右侧抽屉，同一时间只开一个
  useEffect(() => {
    if (detailRel) setGroupDetailId(null);
  }, [detailRel]);

  useEffect(() => {
    if (groupDetailId) setDetailRel(null);
  }, [groupDetailId]);

  useEffect(() => {
    if (!groupDetail) return;
    setGroupTitleDraft(groupDetail.name);
    setGroupNoteDraft(groupDetail.note || '');
    setCaptionDrafts(
      Object.fromEntries(groupDetailMembers.map((member) => [member.rel, member.groupCaption || ''])),
    );
    // 只在切换图组时重置草稿
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupDetail?.id]);

  // 点图组详情以外的空白处关闭抽屉；弹窗、右键菜单、灯箱内部不触发
  useEffect(() => {
    if (!groupDetailId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (groupDetailRef.current?.contains(target)) return;
      if (target.closest('.overlay, .menu, .media-lightbox, .toasts')) return;
      setGroupDetailId(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [groupDetailId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      // Ctrl/Cmd + A：全选当前筛选结果；正在输入、或弹窗/详情打开时不抢快捷键
      if ((e.metaKey || e.ctrlKey) && (e.key === 'a' || e.key === 'A') && !typing) {
        if (
          confirmDelete ||
          confirmDissolve ||
          groupDialog ||
          groupPick ||
          lightbox ||
          catOpen ||
          groupDetailId ||
          detailRel
        ) {
          return;
        }
        if (!selectableRels.length) return;
        e.preventDefault();
        setSelected(new Set(selectableRels));
        return;
      }
      if (lightbox && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (!lightboxList.length) return;
        e.preventDefault();
        const at = lightboxList.findIndex((item) => item.rel === lightbox.rel);
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const next = lightboxList[(at + dir + lightboxList.length) % lightboxList.length];
        if (next) setLightbox(next);
        return;
      }
      if (e.key !== 'Escape') return;
      if (filterOpen) {
        setFilterOpen(false);
        return;
      }
      if (confirmDelete) {
        setConfirmDelete(null);
        return;
      }
      if (confirmDissolve) {
        setConfirmDissolve(null);
        return;
      }
      if (groupPick) {
        setGroupPick(null);
        return;
      }
      if (groupDialog) {
        setGroupDialog(null);
        return;
      }
      if (lightbox) {
        setLightbox(null);
        return;
      }
      if (catOpen) {
        setCatOpen(false);
        return;
      }
      if (groupDetailId) {
        setGroupDetailId(null);
        return;
      }
      if (detailRel) {
        setDetailRel(null);
        return;
      }
      if (selected.size) setSelected(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    catOpen,
    confirmDelete,
    confirmDissolve,
    detailRel,
    filterOpen,
    groupDialog,
    groupPick,
    groupDetailId,
    lightbox,
    lightboxList,
    selected,
    selectableRels,
  ]);

  // 点筛选面板外面就收起，不用额外来一下「关闭」
  useEffect(() => {
    if (!filterOpen) return;
    const onDown = (event: PointerEvent) => {
      if (filterWrapRef.current?.contains(event.target as Node)) return;
      setFilterOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [filterOpen]);

  const patchFilters = (patch: Partial<MediaFilters>) => setFilters((prev) => ({ ...prev, ...patch }));

  /** 清空搜索、筛选和以图搜图，回到文件夹 / 全部素材；排序偏好保留 */
  const clearFilters = () => {
    setSimilar(null);
    setFilters((prev) => ({ ...DEFAULT_MEDIA_FILTERS, sort: prev.sort }));
  };

  /** 只清掉「筛选」菜单里的条件，搜索词和排序不动 */
  const resetStructuredFilters = () =>
    setFilters((prev) => ({ ...prev, kind: 'all', status: 'all', categoryId: null, tag: null }));

  useEffect(() => {
    if (!filters.tag) return;
    if (tags.some((row) => row.tag === filters.tag)) return;
    // 这个标签已经被删光了（比如在详情里移除了最后一个），筛选条件跟着失效，
    // 自动回到全部；否则列表会一直空着，而对应的 chip 已经不在了
    setFilters((prev) => (prev.tag === filters.tag ? { ...prev, tag: null } : prev));
  }, [tags, filters.tag]);

  const changeGridSize = (size: MediaGridSize) => {
    setGridSize(size);
    try {
      localStorage.setItem(GRID_SIZE_KEY, size);
    } catch {
      // 存储不可用时记不住选择，但本次会话内仍然生效
    }
  };

  const changeGroupMode = (mode: MediaGroupMode) => {
    setGroupMode(mode);
    try {
      localStorage.setItem(GROUP_MODE_KEY, mode);
    } catch {
      // 存储不可用时记不住选择，但本次会话内仍然生效
    }
  };

  /** 进入 / 返回文件夹；换层时清掉选择和详情，避免操作到上一层的东西 */
  const enterFolder = (id: string | null) => {
    setFolderId(id);
    setSelected(new Set());
    setDetailRel(null);
    setGroupDetailId(null);
  };

  /** 在当前这一层新建一个空文件夹 */
  const openNewFolderDialog = () => {
    const siblings = folderChildren.get(folderId || '') || [];
    setGroupDialog({
      rels: [],
      name: t('文件夹 {n}', { n: siblings.length + 1 }),
      note: '',
      parentId: folderId,
    });
  };

  const toggleGroupSelected = (rels: string[]) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const all = rels.length > 0 && rels.every((rel) => next.has(rel));
      for (const rel of rels) {
        if (all) next.delete(rel);
        else next.add(rel);
      }
      return next;
    });
  };

  /** 批量栏「新建文件夹」：把选中的图片放进一个新文件夹，顺序按当前列表 */
  const openGroupDialog = (rels: string[]) => {
    const order = new Map(visible.map((item, index) => [item.rel, index]));
    const images = rels
      .filter((rel) => byRel.get(rel)?.image)
      .sort(
        (a, b) =>
          (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER),
      );
    if (!images.length) {
      toast(t('至少选择一张图片才能新建文件夹'), 'warn');
      return;
    }
    const siblings = folderChildren.get(folderId || '') || [];
    setGroupDialog({
      rels: images,
      name: t('文件夹 {n}', { n: siblings.length + 1 }),
      note: '',
      parentId: folderId,
    });
  };

  const submitGroupDialog = async () => {
    const dialog = groupDialog;
    if (!dialog) return;
    const name = dialog.name.trim();
    if (!name) {
      toast(t('给文件夹起个名字'), 'warn');
      return;
    }
    // 先关弹窗，避免连点两次建出两个文件夹
    setGroupDialog(null);
    // 只在正文里出现过、本地没有上传记录的云端图片（旧版转存的图就是这样），
    // 登记表里还没有条目；先把它们补登记，否则建文件夹时会被当成「不存在的资源」丢掉。
    const unregistered = dialog.rels
      .map((rel) => byRel.get(rel))
      .filter((item): item is MediaItem => Boolean(item?.derived && item.uploaded));
    if (unregistered.length) {
      await Promise.all(
        unregistered.map((item) =>
          registerCloudAsset(item.rel, item.uploaded as string, item.size || undefined).catch(() => {}),
        ),
      );
    }
    let id: string | null = null;
    try {
      id = dialog.rels.length
        ? await groupMediaItems(dialog.rels, name, dialog.parentId)
        : await createFolder(name, dialog.parentId);
    } catch (err) {
      console.warn('create media folder failed', err);
      id = null;
    }
    if (!id) {
      toast(t('新建文件夹失败，请重新扫描素材库后再试'), 'warn');
      return;
    }
    // 备注建好后再写；写失败不影响文件夹本身
    const note = dialog.note.trim();
    if (note) {
      try {
        await describeMediaGroup(id, note);
      } catch (err) {
        console.warn('save media folder note failed', err);
      }
    }
    setSelected(new Set());
    await reload(false, true);
    // 把图片装进新文件夹时直接进去看结果；只建空文件夹就留在当前层
    if (dialog.rels.length) {
      setFolderId(id);
      setDetailRel(null);
      setGroupDetailId(null);
    }
    toast(t('已新建文件夹「{name}」', { name }), 'success');
  };

  /** 批量栏「移入文件夹」：把选中的图片追加到已有文件夹，至少一张图片 */
  const openAddToGroupDialog = (rels: string[]) => {
    const images = rels.filter((rel) => byRel.get(rel)?.image);
    if (!images.length) {
      toast(t('只有图片才能移入文件夹'), 'warn');
      return;
    }
    if (!catalog.groups.length) {
      toast(t('还没有文件夹，先选中图片新建一个'), 'info');
      return;
    }
    const own = byRel.get(images[0])?.groupId;
    const latest = [...catalog.groups].sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || ''),
    )[0];
    setGroupPick({
      rels: images,
      groupId:
        own && groupsById.has(own)
          ? own
          : folderId && groupsById.has(folderId)
            ? folderId
            : latest?.id || '',
    });
  };

  const submitAddToGroup = async () => {
    const dialog = groupPick;
    if (!dialog || !dialog.groupId) return;
    const group = groupsById.get(dialog.groupId);
    // 先关弹窗，避免连点两次重复提交
    setGroupPick(null);
    const unregistered = dialog.rels
      .map((rel) => byRel.get(rel))
      .filter((item): item is MediaItem => Boolean(item?.derived && item.uploaded));
    if (unregistered.length) {
      await Promise.all(
        unregistered.map((item) =>
          registerCloudAsset(item.rel, item.uploaded as string, item.size || undefined).catch(() => {}),
        ),
      );
    }
    let added = 0;
    let failed = false;
    try {
      added = await addMediaToGroup(dialog.groupId, dialog.rels);
    } catch (err) {
      console.warn('add media to group failed', err);
      failed = true;
    }
    if (failed) {
      toast(t('移入文件夹失败，请重新扫描素材库后再试'), 'warn');
      return;
    }
    if (!added) {
      toast(t('这些图片已经都在该文件夹里了'), 'info');
      return;
    }
    setSelected(new Set());
    await reload(false, true);
    toast(
      t('已把 {n} 张图片移入「{name}」', { n: added, name: group?.name || t('文件夹') }),
      'success',
    );
  };

  const saveGroupTitle = async () => {
    if (!groupDetail) return;
    const value = groupTitleDraft.trim();
    if (!value) {
      setGroupTitleDraft(groupDetail.name);
      return;
    }
    if (value === groupDetail.name) return;
    await renameMediaGroup(groupDetail.id, value);
    setCatalog((prev) => ({
      ...prev,
      groups: prev.groups.map((group) => (group.id === groupDetail.id ? { ...group, name: value } : group)),
    }));
  };

  const saveGroupNote = async () => {
    if (!groupDetail) return;
    const value = groupNoteDraft.trim();
    if ((groupDetail.note || '') === value) return;
    await describeMediaGroup(groupDetail.id, value);
    setCatalog((prev) => ({
      ...prev,
      groups: prev.groups.map((group) =>
        group.id === groupDetail.id ? { ...group, note: value || undefined } : group,
      ),
    }));
  };

  /** 把文件夹移到另一个文件夹下；null 表示移到根目录 */
  const moveFolderTo = async (id: string, parentId: string | null) => {
    const group = groupsById.get(id);
    if (!group || (group.parentId || '') === (parentId || '')) return;
    try {
      await moveMediaGroup(id, parentId);
    } catch (err) {
      console.warn('move media folder failed', err);
      toast(t('移动文件夹失败，请稍后再试'), 'warn');
      return;
    }
    setCatalog((prev) => ({
      ...prev,
      groups: prev.groups.map((item) =>
        item.id === id
          ? { ...item, parentId: parentId || undefined, updatedAt: new Date().toISOString() }
          : item,
      ),
    }));
    toast(t('已移动文件夹「{name}」', { name: group.name }), 'success');
  };

  const commitCaption = async (member: MediaItem) => {
    const raw = captionDrafts[member.rel] ?? member.groupCaption ?? '';
    const value = raw.trim().slice(0, 20);
    if (value === (member.groupCaption || '')) return;
    await captionMedia(member.rel, value);
    patchLocal(member.rel, { groupCaption: value || undefined });
  };

  /** 组内顺序同步到本地：封面永远排第一 */
  const applyMemberOrder = (rels: string[]) => {
    setCatalog((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        const index = rels.indexOf(item.rel);
        return index >= 0 ? { ...item, groupOrder: index } : item;
      }),
    }));
  };

  /** 这张图所在文件夹的成员，按文件夹内顺序排好 */
  const folderMembersOf = (item: MediaItem) => (item.groupId ? groupMembersOf(items, item.groupId) : []);

  /** 右键菜单：把这张图设为所在文件夹的封面 */
  const setFolderCover = async (item: MediaItem) => {
    const members = folderMembersOf(item);
    if (!item.groupId || !members.length) return;
    if (members[0]?.rel === item.rel) return;
    await coverGroupMedia(item.groupId, item.rel);
    applyMemberOrder([item.rel, ...members.filter((row) => row.rel !== item.rel).map((row) => row.rel)]);
    toast(t('已把这张图设为文件夹封面'), 'success');
  };

  /** 把一张图拖到另一张图的前面或后面，保存文件夹内的新顺序 */
  const moveFolderMember = async (rel: string, targetRel: string, after: boolean) => {
    if (!folderId || rel === targetRel) return;
    const order = groupMembersOf(items, folderId).map((row) => row.rel);
    const from = order.indexOf(rel);
    const targetAt = order.indexOf(targetRel);
    if (from < 0 || targetAt < 0) return;
    let insertAt = targetAt + (after ? 1 : 0);
    order.splice(from, 1);
    // 先移除自己再插入，落点在原位置之后时要往前挪一格
    if (from < insertAt) insertAt -= 1;
    if (insertAt === from) return;
    order.splice(insertAt, 0, rel);
    await reorderGroupMedia(folderId, order);
    applyMemberOrder(order);
    toast(t('已调整文件夹内顺序'), 'info');
  };

  /**
   * 拖动排序只用图片右下角的把手启动，按下时阻止冒泡，
   * 网格的滑选（按住左键连续多选）不会触发，两者互不干扰。
   */
  const startMemberDrag = (e: ReactPointerEvent<HTMLButtonElement>, item: MediaItem) => {
    if (e.button !== 0 || !folderId || item.groupId !== folderId) return;
    e.preventDefault();
    e.stopPropagation();
    if (groupMembersOf(items, folderId).length < 2) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let active = false;
    let hint: { rel: string; after: boolean } | null = null;

    /** 指针下面是同一文件夹里的哪张图：落在左半边插到前面，右半边插到后面 */
    const hintAt = (x: number, y: number): { rel: string; after: boolean } | null => {
      const card = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>(
        '[data-media-rel]',
      );
      const rel = card?.dataset.mediaRel;
      if (!card || !rel || rel === item.rel) return null;
      if (byRel.get(rel)?.groupId !== folderId) return null;
      const rect = card.getBoundingClientRect();
      return { rel, after: x > rect.left + rect.width / 2 };
    };

    const onMove = (event: PointerEvent) => {
      if (!active) {
        if (Math.hypot(event.clientX - startX, event.clientY - startY) < 5) return;
        active = true;
        setDragRel(item.rel);
      }
      const next = hintAt(event.clientX, event.clientY);
      if (hint?.rel === next?.rel && hint?.after === next?.after) return;
      hint = next;
      setDropHint(next);
    };

    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (active) suppressClickRef.current = Date.now();
      if (active && hint) void moveFolderMember(item.rel, hint.rel, hint.after);
      setDragRel(null);
      setDropHint(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const removeMember = async (member: MediaItem) => {
    await removeMediaFromGroup(member.rel);
    patchLocal(member.rel, { groupId: undefined, groupOrder: undefined, groupCaption: undefined });
    toast(t('已把这张图移出文件夹'), 'info');
    await reload(false, true);
  };

  const doDissolveGroup = async () => {
    if (!confirmDissolve) return;
    await dissolveGroup(confirmDissolve);
    setConfirmDissolve(null);
    setGroupDetailId(null);
    toast(t('文件夹已删除，图片和子文件夹已移到上一级'), 'info');
    await reload(false, true);
  };

  const insertGroupIntoCurrent = (members: MediaItem[]) => {
    const target = useApp.getState().current;
    if (!target) {
      toast(t('还没有打开笔记：插入前请先在左侧打开一篇'), 'warn');
      return;
    }
    const markdown = markdownForGroup(members, target.path);
    if (!markdown) {
      toast(t('这组图片没有可用的地址'), 'warn');
      return;
    }
    const lead = target.content.trim() ? '\n\n' : '';
    updateContent(target.id, `${target.content.trimEnd()}${lead}${markdown}\n`);
    toast(t('已把 {n} 张图插入到《{name}》的末尾', { n: members.length, name: target.title }), 'success', {
      label: t('打开看看'),
      run: () => openNote(target.id, target.notebook),
    });
  };

  const patchLocal = (rel: string, patch: Partial<MediaItem>) => {
    setCatalog((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.rel === rel ? { ...item, ...patch } : item)),
    }));
  };

  /** 全选 / 取消全选当前这一层的图片（文件夹按整棵子树算，跨页） */
  const toggleSelectVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      const all = selectableRels.length > 0 && selectableRels.every((rel) => next.has(rel));
      for (const rel of selectableRels) {
        if (all) next.delete(rel);
        else next.add(rel);
      }
      return next;
    });
  };

  /** 勾选单张；按住 Shift 时从上次勾选的位置连选到当前 */
  const toggleSelected = (rel: string, extend = false) => {
    if (extend) {
      const anchor = lastAnchorRef.current;
      const from = anchor ? selectableRels.indexOf(anchor) : -1;
      const to = selectableRels.indexOf(rel);
      if (from !== -1 && to !== -1) {
        const [start, end] = from <= to ? [from, to] : [to, from];
        setSelected((prev) => {
          const next = new Set(prev);
          for (let i = start; i <= end; i += 1) next.add(selectableRels[i]);
          return next;
        });
        lastAnchorRef.current = rel;
        return;
      }
    }
    lastAnchorRef.current = rel;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rel)) next.delete(rel);
      else next.add(rel);
      return next;
    });
  };

  /** 找到指针下面的素材卡，返回要处理的素材 rel 列表（图组按整组算） */
  const relsAtPoint = (x: number, y: number): string[] => {
    const element = document.elementFromPoint(x, y) as HTMLElement | null;
    const card = element?.closest<HTMLElement>('[data-media-rel], [data-media-group]');
    if (!card) return [];
    const rel = card.dataset.mediaRel;
    if (rel) return [rel];
    const groupId = card.dataset.mediaGroup;
    return groupId ? folderStats.get(groupId)?.rels || [] : [];
  };

  /**
   * 按住左键滑动刷选：从按下那张图（或整个图组）当前的状态开始，
   * 划过的卡片统一选中或取消；没超过 6px 就当作普通单击，照常打开详情。
   */
  const startPaint = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType !== 'mouse' || paintRef.current) return;
    const startRels = relsAtPoint(e.clientX, e.clientY);
    if (!startRels.length) return;
    const paint = {
      action: (startRels.every((rel) => selected.has(rel)) ? 'remove' : 'add') as 'add' | 'remove',
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startRels,
      visited: new Set<string>(),
    };
    paintRef.current = paint;

    const apply = (rels: string[]) => {
      const fresh = rels.filter((rel) => !paint.visited.has(rel));
      if (!fresh.length) return;
      for (const rel of fresh) paint.visited.add(rel);
      setSelected((prev) => {
        const next = new Set(prev);
        for (const rel of fresh) {
          if (paint.action === 'add') next.add(rel);
          else next.delete(rel);
        }
        return next;
      });
    };

    const onMove = (event: PointerEvent) => {
      if (!paint.moved) {
        if (Math.hypot(event.clientX - paint.startX, event.clientY - paint.startY) < 6) return;
        paint.moved = true;
        apply(paint.startRels);
      }
      apply(relsAtPoint(event.clientX, event.clientY));
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      paintRef.current = null;
      // 刷选结束后紧跟着的 click 不该再打开详情
      if (paint.moved) suppressClickRef.current = Date.now();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const suppressPaintClick = (e: ReactMouseEvent) => {
    if (Date.now() - suppressClickRef.current < 500) {
      // 只吞掉刷选后紧跟的这一下，不影响后面的正常点击
      suppressClickRef.current = 0;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const openNote = (noteId: string, notebook: string) => {
    const state = useApp.getState();
    state.setQuery('');
    state.setView({ type: 'notebook', value: notebook || '' });
    state.select(noteId);
  };

  const copyText = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast(t('已复制{label}', { label }), 'success');
    } catch {
      toast(t('复制失败，请手动选择文本'), 'warn');
    }
  };

  const downloadItem = async (item: MediaItem) => {
    if (!item.local) {
      const url = item.uploaded;
      if (!url) return;
      const bridge = desktop();
      if (bridge?.openExternal) await bridge.openExternal(url);
      else window.open(url, '_blank', 'noopener');
      return;
    }
    try {
      const bytes = await readBinary(item.abs);
      const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: mimeOf(item.abs) });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = item.title || item.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      toast(t('下载失败'), 'warn');
    }
  };

  const insertIntoCurrent = (item: MediaItem) => {
    const target = useApp.getState().current;
    if (!target) {
      toast(t('还没有打开笔记：插入前请先在左侧打开一篇'), 'warn');
      return;
    }
    const markdown = markdownForMedia(item, target.path);
    if (!markdown) {
      toast(t('这个素材没有可用的地址'), 'warn');
      return;
    }
    const lead = target.content.trim() ? '\n\n' : '';
    updateContent(target.id, `${target.content.trimEnd()}${lead}${markdown}\n`);
    // 素材库里看不到编辑器，光说「已插入」很容易以为没生效；
    // 提示里带上目标笔记名，并给一个直接打开的动作
    toast(t('已插入到《{name}》的末尾', { name: target.title }), 'success', {
      label: t('打开看看'),
      run: () => openNote(target.id, target.notebook),
    });
  };

  const runOcr = async (item: MediaItem) => {
    if (!item.image) return;
    if (!ocrInfo?.desktop) {
      toast(t('图片文字识别需要在桌面版使用'), 'warn');
      return;
    }
    if (!ocrInfo.ready) {
      toast(ocrInfo.message || t('识别组件还没准备好，请先安装本地语言模型'), 'warn');
      return;
    }
    if (ocrBusy) return;
    const id = `ocr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    ocrJob.current = { id, rel: item.rel };
    setOcrBusy(item.rel);
    setOcrProgress(0);
    setOcrStatus(t('准备识别…'));
    try {
      const record = await recognizeMedia({
        id,
        rel: item.rel,
        abs: item.local ? item.abs : undefined,
        url: item.local ? undefined : item.uploaded,
      });
      patchLocal(item.rel, { ocr: record.text, ocrAt: record.at });
      toast(t('文字识别完成，结果会跟随仓库同步'), 'success');
    } catch (err) {
      toast(`${t('识别失败')}：${err instanceof Error ? err.message : String(err)}`, 'warn');
    } finally {
      setOcrBusy(null);
      setOcrProgress(null);
      setOcrStatus('');
      ocrJob.current = null;
    }
  };

  const clearOcr = async (item: MediaItem) => {
    await deleteOcr(item.rel);
    patchLocal(item.rel, { ocr: undefined, ocrAt: undefined });
    toast(t('已清除这张图的识别文字'), 'info');
  };

  const runSimilarHash = async (queryHash: string, label: string) => {
    setSimilarBusy(true);
    setSimilarProgress({ done: 0, total: Math.max(1, items.filter((item) => item.image).length) });
    try {
      const results = await findSimilarMedia(queryHash, items, (done, total) =>
        setSimilarProgress({ done, total }),
      );
      if (!results.length) {
        toast(t('没有找到相似的素材'), 'info');
        setSimilar(null);
        return;
      }
      setSimilar({
        label,
        queryHash,
        distances: new Map(results.map((row) => [row.item.rel, row.distance])),
        order: results.map((row) => row.item.rel),
      });
    } catch (err) {
      toast(`${t('以图搜图失败')}：${err instanceof Error ? err.message : String(err)}`, 'warn');
    } finally {
      setSimilarBusy(false);
      setSimilarProgress(null);
    }
  };

  const runSimilarFromFile = async (file: File) => {
    const hash = await hashBlob(file);
    if (!hash) {
      toast(t('无法读取这张图片'), 'warn');
      return;
    }
    await runSimilarHash(hash, file.name);
  };

  const runSimilarFromItem = async (item: MediaItem) => {
    if (!item.image) return;
    const hash = await hashMedia(item);
    if (!hash) {
      toast(t('这张图暂时拿不到指纹，可能受云端跨域限制'), 'warn');
      return;
    }
    await runSimilarHash(hash, item.title || item.name);
  };

  const pickUpload = () => {
    if (!isQiniuEnabled()) {
      toast(t('独立上传需要先开启七牛云存储'), 'warn', {
        label: t('去开启'),
        run: () => useApp.getState().setSettings(true, 'storage'),
      });
      return;
    }
    uploadRef.current?.click();
  };

  const handleUploadFiles = async (files: File[]) => {
    if (!files.length) return;
    if (!isQiniuEnabled()) {
      pickUpload();
      return;
    }
    let ok = 0;
    let fail = 0;
    let lastError = '';
    setBusy(`${t('上传')} 0/${files.length}`);
    for (let i = 0; i < files.length; i += 1) {
      setBusy(`${t('上传')} ${i + 1}/${files.length}`);
      try {
        await uploadMediaFile(files[i]);
        ok += 1;
      } catch (err) {
        fail += 1;
        lastError = err instanceof Error ? err.message : String(err);
      }
    }
    setBusy('');
    if (ok) {
      toast(
        fail
          ? t('已上传 {ok} 个，{fail} 个失败：{msg}', { ok, fail, msg: lastError })
          : t('已上传 {n} 个素材到七牛云', { n: ok }),
        fail ? 'warn' : 'success',
      );
      await reload(false, true);
    } else {
      toast(`${t('上传失败')}：${lastError}`, 'warn');
    }
  };

  const uploadSelected = async () => {
    // 本机素材都处理：没传过的先上传，然后统一把原图移出 Git（本机缓存保留）
    const targets = selectedItems.filter((item) => item.local);
    if (!targets.length) {
      toast(t('选中的素材都已经只存在云端'), 'info');
      return;
    }
    if (!isQiniuEnabled() && targets.some((item) => !item.uploaded)) {
      pickUpload();
      return;
    }
    let uploaded = 0;
    let removed = 0;
    let kept = 0;
    let deleteFailed = 0;
    let fail = 0;
    let lastError = '';
    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      setBusy(`${t('处理')} ${i + 1}/${targets.length}`);
      try {
        let url = target.uploaded;
        if (!url) {
          const result = await uploadLocalAsset(target.abs);
          await markAssetUploaded(result.rel, result.url, target.size);
          url = result.url;
          uploaded += 1;
        }
        const outcome = await retireUploadedLocal(target, url);
        if (outcome === 'removed') removed += 1;
        else if (outcome === 'kept') kept += 1;
        else deleteFailed += 1;
      } catch (err) {
        fail += 1;
        lastError = err instanceof Error ? err.message : String(err);
      }
    }
    setBusy('');
    const parts: string[] = [];
    if (uploaded) parts.push(t('已上传 {n} 个', { n: uploaded }));
    if (removed) parts.push(t('已移出 Git {n} 个（本机缓存保留）', { n: removed }));
    if (kept) parts.push(t('{n} 个没能移出 Git，文件先留在仓库里', { n: kept }));
    if (deleteFailed) parts.push(t('{n} 个 Git 副本没删掉（本机缓存已留一份）', { n: deleteFailed }));
    if (fail) parts.push(t('{n} 个上传失败：{msg}', { n: fail, msg: lastError }));
    toast(parts.length ? parts.join('；') : t('没有需要处理的素材'), fail || deleteFailed || kept ? 'warn' : 'success');
    await reload(false, true);
  };

  const addBatchTag = async () => {
    const parts = batchTag
      .split(/[,，]/)
      .map((value) => value.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const existing = new Map(selectedItems.map((item) => [item.rel, item.tags]));
    await addTagsToMedia([...selected], parts, existing);
    for (const item of selectedItems) patchLocal(item.rel, { tags: cleanTags([...item.tags, ...parts]) });
    setBatchTag('');
    setBatchTagOpen(false);
    toast(t('已给 {n} 个素材加标签', { n: selectedItems.length }), 'success');
  };

  const setBatchCategory = async (categoryId: string) => {
    if (!selected.size) return;
    await assignMediaCategory([...selected], categoryId || null);
    for (const item of selectedItems) patchLocal(item.rel, { categoryId: categoryId || undefined });
    toast(
      categoryId
        ? t('已把 {n} 个素材移到「{name}」', {
            n: selectedItems.length,
            name: categoryLabel(catalog.categories, categoryId),
          })
        : t('已把 {n} 个素材设为未分类', { n: selectedItems.length }),
      'success',
    );
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    const targets = items.filter((item) => confirmDelete.rels.includes(item.rel));
    if (confirmDelete.kind === 'local') {
      // 已上传云端的先把笔记里的本地链接换成云端地址、再移出 Git；换不干净就保留文件
      const result = await retireLocalMedia(targets);
      const parts: string[] = [];
      if (result.moved) parts.push(t('已移出 Git {n} 个（本机缓存保留）', { n: result.moved }));
      if (result.deleted) parts.push(t('已删除 {n} 个本机文件', { n: result.deleted }));
      if (result.kept) parts.push(t('{n} 个没能移出 Git，文件先留在仓库里', { n: result.kept }));
      if (result.failed) parts.push(t('{n} 个没能删掉，可能正被其它程序占用', { n: result.failed }));
      toast(parts.length ? parts.join('；') : t('没有可清理的本机文件'), result.kept || result.failed ? 'warn' : 'success');
    } else {
      await forgetCloudMedia(targets);
      toast(t('已从素材库移除这些云端记录，七牛云上的文件没有删除'), 'info');
    }
    setConfirmDelete(null);
    setSelected(new Set());
    setDetailRel(null);
    await reload(false, true);
  };

  const saveTitle = async () => {
    if (!detail) return;
    const value = draftTitle.trim();
    if ((detail.title || '') === value) return;
    await updateMediaMeta(detail.rel, { title: value });
    patchLocal(detail.rel, { title: value || undefined });
  };

  const saveNote = async () => {
    if (!detail) return;
    const value = draftNote.trim();
    if ((detail.note || '') === value) return;
    await updateMediaMeta(detail.rel, { note: value });
    patchLocal(detail.rel, { note: value || undefined });
  };

  const setCategory = async (categoryId: string) => {
    if (!detail) return;
    await assignMediaCategory([detail.rel], categoryId || null);
    patchLocal(detail.rel, { categoryId: categoryId || undefined });
  };

  const toggleFavorite = async (item: MediaItem) => {
    const next = !item.favorite;
    await updateMediaMeta(item.rel, { favorite: next });
    patchLocal(item.rel, { favorite: next });
  };

  const commitTag = async () => {
    if (!detail) return;
    const parts = tagInput
      .split(/[,，]/)
      .map((value) => value.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const next = cleanTags([...detail.tags, ...parts]);
    await updateMediaMeta(detail.rel, { tags: next });
    patchLocal(detail.rel, { tags: next });
    setTagInput('');
  };

  const removeTag = async (tag: string) => {
    if (!detail) return;
    const next = detail.tags.filter((value) => value !== tag);
    await updateMediaMeta(detail.rel, { tags: next });
    patchLocal(detail.rel, { tags: next });
  };

  const references = useMemo(
    () => (detail ? findAssetReferences(detail.abs, detail.uploaded).slice(0, 8) : []),
    // notes 变化时重新计算引用
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detail, notes],
  );

  // 整组引用：把每张成员图的引用按笔记合并，点一下就能跳到对应笔记
  const groupReferences = useMemo(() => {
    if (!groupDetail) return [];
    const merged = new Map<string, { note: { id: string; title: string; notebook: string }; count: number }>();
    for (const member of groupDetailMembers) {
      for (const row of findAssetReferences(member.abs, member.uploaded)) {
        const prev = merged.get(row.note.id);
        if (prev) prev.count += row.count;
        else merged.set(row.note.id, { note: row.note, count: row.count });
      }
    }
    return [...merged.values()].sort((a, b) => b.count - a.count).slice(0, 8);
  }, [groupDetail, groupDetailMembers, notes]);

  // 右键菜单里「跳转到引用笔记」用完整列表，不像详情里那样只取前 8 条
  const ctxReferences = useMemo(
    () => (ctxMenu ? findAssetReferences(ctxMenu.item.abs, ctxMenu.item.uploaded) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ctxMenu?.item.rel, notes],
  );

  const statusItems: { key: MediaStatus; label: string }[] = [
    { key: 'all', label: t('全部') },
    { key: 'local', label: t('本机') },
    { key: 'cloud', label: t('云端') },
    { key: 'unused', label: t('未引用') },
    { key: 'favorite', label: t('收藏') },
  ];

  const kindItems: { key: MediaKind; label: string }[] = [
    { key: 'all', label: t('全部') },
    { key: 'image', label: t('图片') },
    { key: 'file', label: t('文件') },
  ];

  /** 筛选菜单里启用了几个条件；搜索词和排序不算，避免徽标长期亮着 */
  const activeFilterCount =
    (filters.kind !== 'all' ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0) +
    (filters.categoryId ? 1 : 0) +
    (filters.tag ? 1 : 0);
  const kindLabelOf = (kind: MediaKind) => kindItems.find((item) => item.key === kind)?.label || '';
  const statusLabelOf = (status: MediaStatus) =>
    statusItems.find((item) => item.key === status)?.label || '';

  /** 卡片右键菜单：把最常用的动作集中在一处，不用先开详情 */
  const ctxMenuItems = ((): (MenuEntry | 'sep')[] => {
    if (!ctxMenu) return [];
    const item = ctxMenu.item;
    const rows: (MenuEntry | 'sep')[] = [
      { label: t('查看详情'), icon: <FileText size={14} />, onClick: () => setDetailRel(item.rel) },
    ];
    if (item.image) {
      rows.push(
        { label: t('查看大图'), icon: <ImageIcon size={14} />, onClick: () => setLightbox(item) },
        { label: t('以图搜图'), icon: <ScanSearch size={14} />, onClick: () => void runSimilarFromItem(item) },
      );
    }
    rows.push('sep');
    rows.push({
      label: item.favorite ? t('取消收藏') : t('收藏'),
      icon: <Star size={14} />,
      onClick: () => void toggleFavorite(item),
    });
    if (item.groupId) {
      const group = groupsById.get(item.groupId);
      const members = groupMembersOf(items, item.groupId);
      const index = members.findIndex((row) => row.rel === item.rel);
      rows.push({
        label: t('查看文件夹「{name}」', { name: group?.name || t('文件夹') }),
        icon: <Layers size={14} />,
        onClick: () => setGroupDetailId(item.groupId || null),
      });
      if (index > 0) {
        rows.push({
          label: t('设为文件夹封面'),
          icon: <Star size={14} />,
          onClick: () => void setFolderCover(item),
        });
      }
      rows.push({
        label: t('移出文件夹'),
        icon: <X size={14} />,
        onClick: () => void removeMember(item),
      });
    }
    rows.push({
      label: ctxReferences.length
        ? t('跳转到引用笔记（{n}）', { n: ctxReferences.length })
        : t('没有笔记引用它'),
      icon: <FileText size={14} />,
      disabled: ctxReferences.length === 0,
      onClick: () => {
        const first = ctxReferences[0];
        if (first) openNote(first.note.id, first.note.notebook);
      },
    });
    rows.push('sep');
    rows.push({
      label: t('复制云端链接'),
      icon: <Copy size={14} />,
      disabled: !item.uploaded,
      onClick: () => void copyText(publicUrlOf(item) || '', t('链接')),
    });
    rows.push({
      label: t('插入当前笔记'),
      icon: <FileInput size={14} />,
      onClick: () => insertIntoCurrent(item),
    });
    rows.push({ label: t('下载'), icon: <Download size={14} />, onClick: () => void downloadItem(item) });
    rows.push('sep');
    if (item.local) {
      rows.push({
        label: item.uploaded ? t('移出 Git') : t('删除本机文件'),
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setConfirmDelete({ kind: 'local', rels: [item.rel] }),
      });
    }
    if (!item.local && item.uploaded) {
      rows.push({
        label: t('从素材库移除'),
        icon: <X size={14} />,
        danger: true,
        onClick: () => setConfirmDelete({ kind: 'cloud', rels: [item.rel] }),
      });
    }
    return rows;
  })();

  /** 单张素材卡片；按组和平铺两种模式共用 */
  const renderItemCard = (item: MediaItem) => {
    const distance = similar?.distances.get(item.rel);
    const isSelected = selected.has(item.rel);
    // 只有当前文件夹里直接存放的图片能拖动排序；根目录、平铺和筛选结果里不显示把手
    const canReorder = folderView && Boolean(folderId) && item.groupId === folderId;
    const dropBefore = dropHint?.rel === item.rel && !dropHint.after;
    const dropAfter = dropHint?.rel === item.rel && dropHint.after;
    return (
      <article
        key={item.rel}
        data-media-rel={item.rel}
        className={cn(
          'media-card',
          isSelected && 'selected',
          item.favorite && 'favorite',
          dragRel === item.rel && 'dragging',
          dropBefore && 'drop-before',
          dropAfter && 'drop-after',
        )}
        onClick={() => setDetailRel(item.rel)}
        onDoubleClick={() => item.image && setLightbox(item)}
        onContextMenu={(e) => {
          e.preventDefault();
          setCtxMenu({ item, x: e.clientX, y: e.clientY });
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter') setDetailRel(item.rel);
        }}
        title={item.title || item.name}
      >
        <div className="media-card-thumb">
          <MediaImage item={item} className="media-card-img" />
          <button
            className={cn('media-check', isSelected && 'on')}
            onClick={(e) => {
              e.stopPropagation();
              toggleSelected(item.rel, e.shiftKey);
            }}
            aria-pressed={isSelected}
            title={isSelected ? t('取消选择') : t('选择（按住 Shift 可连选一段）')}
          >
            {isSelected && <Check size={12} />}
          </button>
          <div className="media-card-badges">
            {/* 只有「仓库 + 云端都有」才用云图标；已移出 Git 的素材左下角已有标注，不重复 */}
            {item.uploaded && item.local && (
              <span className="media-badge cloud" title={t('已上传七牛云，本机也有副本')}>
                <Cloud size={11} />
              </span>
            )}
            {item.ocr && (
              <span className="media-badge ocr" title={t('已识别图片文字')}>
                <ScanText size={11} />
              </span>
            )}
            {item.favorite && (
              <span className="media-badge star" title={t('已收藏')}>
                <Star size={11} />
              </span>
            )}
          </div>
          {!item.local && (
            <span
              className="media-remote"
              title={
                item.cached
                  ? t('已移出 Git，本机缓存里还有一份原图，离线也能看')
                  : t('只在七牛云，本机仓库和缓存都没有副本')
              }
            >
              {item.cached ? t('本机缓存') : t('仅云端')}
            </span>
          )}
          {distance !== undefined && (
            <span className={cn('media-distance', distance <= 6 && 'close')}>
              {distance === 0 ? t('几乎相同') : t('距离 {n}', { n: distance })}
            </span>
          )}
          {canReorder && (
            <button
              type="button"
              className="media-drag-handle"
              onPointerDown={(e) => startMemberDrag(e, item)}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              title={t('拖动调整文件夹内顺序')}
              aria-label={t('拖动调整文件夹内顺序')}
            >
              <GripVertical size={13} />
            </button>
          )}
        </div>
        <div className="media-card-body">
          <div className="media-card-name">{item.title || item.name}</div>
          <div className="media-card-meta">
            <span>{formatAssetSize(item.size)}</span>
            {item.image && item.refs > 0 && <span>· {t('{n} 处引用', { n: item.refs })}</span>}
            {!item.image && <span>· {item.ext.toUpperCase()}</span>}
            {item.tags.length > 0 && <span>· {item.tags.length} {t('个标签')}</span>}
          </div>
          {/* 分类 / 标签行始终占位：有分类和没分类的卡片高度一致，网格不会参差 */}
          <div className="media-card-tags">
            {item.categoryId && (
              <span className="media-chip-cat">{categoryLabel(catalog.categories, item.categoryId)}</span>
            )}
            {item.tags.slice(0, 2).map((tag) => (
              <span key={tag} className="media-chip-tag-small">
                {tag}
              </span>
            ))}
          </div>
        </div>
      </article>
    );
  };

  return (
    <section
      className={cn('media-library', dragOver && 'drag-over')}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragOver(false);
        void handleUploadFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="media-head">
        <div className="media-heading">
          <div className="media-title-row">
            <span className="media-title-icon">
              <Images size={20} strokeWidth={1.7} />
            </span>
            <h1>{t('素材库')}</h1>
            <span className="media-count">{items.length}</span>
          </div>
          <div className="media-sub">
            {t('{images} 张图片 · {files} 个文件 · {size}', {
              images: stats.images,
              files: stats.files,
              size: formatAssetSize(stats.size),
            })}
            {catalog.groups.length > 0 && (
              <span className="media-sub-group"> · {t('{n} 个文件夹', { n: catalog.groups.length })}</span>
            )}
            {stats.ocr > 0 && (
              <span className="media-sub-ocr"> · {t('{n} 张已识别文字', { n: stats.ocr })}</span>
            )}
          </div>
        </div>
        <div className="media-actions">
          <button className="media-btn" onClick={() => void reload(true)} title={t('重新扫描仓库与云端')}>
            <RefreshCw size={15} />
            <span>{t('刷新')}</span>
          </button>
          <button className="media-btn" onClick={() => similarRef.current?.click()} title={t('上传一张图，找相近的素材')}>
            <ScanSearch size={15} />
            <span>{t('以图搜图')}</span>
          </button>
          <button className="media-btn" onClick={() => setCatOpen(true)} title={t('新建、重命名或删除分类')}>
            <FolderTree size={15} />
            <span>{t('分类')}</span>
          </button>
          <button className="btn btn-primary media-upload-btn" onClick={pickUpload} title={t('上传到七牛云，不占用仓库')}>
            <CloudUpload size={15} />
            {t('上传')}
          </button>
        </div>
      </header>

      <div className="media-toolbar">
        <label className="media-search">
          <Search size={15} />
          <input
            value={filters.query}
            placeholder={t('搜索名称、备注、标签，或图片里出现的文字…')}
            onChange={(e) => patchFilters({ query: e.target.value })}
            spellCheck={false}
          />
          {filters.query && (
            <button type="button" className="media-search-clear" onClick={() => patchFilters({ query: '' })} title={t('清空搜索')}>
              <X size={13} />
            </button>
          )}
        </label>

        <div className="media-filter-wrap" ref={filterWrapRef}>
          <button
            type="button"
            className={cn(
              'media-btn',
              'media-filter-btn',
              filterOpen && 'open',
              activeFilterCount > 0 && 'on',
            )}
            onClick={() => setFilterOpen((open) => !open)}
            aria-expanded={filterOpen}
            aria-haspopup="dialog"
            title={t('按类型、来源、分类和标签筛选')}
          >
            <SlidersHorizontal size={15} />
            {t('筛选')}
            {activeFilterCount > 0 && <span className="media-filter-count">{activeFilterCount}</span>}
            <ChevronDown size={12} className={cn('media-filter-caret', filterOpen && 'open')} />
          </button>

          {filterOpen && (
            <div className="media-filter-pop" role="dialog" aria-label={t('筛选')}>
              <div className="media-filter-head">
                <strong>{t('筛选')}</strong>
                <button
                  type="button"
                  className="media-filter-reset"
                  onClick={resetStructuredFilters}
                  disabled={activeFilterCount === 0}
                  title={t('清除筛选')}
                >
                  <RotateCcw size={12} /> {t('清除筛选')}
                </button>
              </div>

              <div className="media-filter-section">
                <span className="media-filter-label">{t('类型')}</span>
                <div className="media-filter-options">
                  {kindItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className={cn('media-chip', filters.kind === item.key && 'on')}
                      onClick={() => patchFilters({ kind: item.key })}
                      aria-pressed={filters.kind === item.key}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="media-filter-section">
                <span className="media-filter-label">{t('状态')}</span>
                <div className="media-filter-options">
                  {statusItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className={cn('media-chip', filters.status === item.key && 'on')}
                      onClick={() => patchFilters({ status: item.key })}
                      aria-pressed={filters.status === item.key}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="media-filter-section">
                <span className="media-filter-label">{t('分类')}</span>
                <select
                  className="input select media-filter-select"
                  value={filters.categoryId || ''}
                  onChange={(e) => patchFilters({ categoryId: e.target.value || null })}
                  aria-label={t('按分类筛选')}
                >
                  <option value="">{t('全部分类')}</option>
                  <option value="none">{t('未分类')}</option>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {'　'.repeat(option.depth) + option.name}
                    </option>
                  ))}
                </select>
              </label>

              {tags.length > 0 && (
                <div className="media-filter-section">
                  <span className="media-filter-label">{t('标签')}</span>
                  <div className="media-filter-tags">
                    {tags.map(({ tag, count }) => (
                      <button
                        key={tag}
                        type="button"
                        className={cn('media-chip media-chip-tag', filters.tag === tag && 'on')}
                        onClick={() => patchFilters({ tag: filters.tag === tag ? null : tag })}
                        title={t('只看带「{tag}」标签的素材', { tag })}
                        aria-pressed={filters.tag === tag}
                      >
                        <Tags size={11} />
                        {tag}
                        <span className="media-chip-count">{count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="media-filter-foot">
                <button
                  type="button"
                  className="btn btn-primary media-filter-done"
                  onClick={() => setFilterOpen(false)}
                >
                  {t('完成')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 文件夹内按手动顺序排列（第一张是封面），拖动就能调整，所以不显示排序下拉 */}
        {!(folderView && folderId) && (
          <div className="media-select media-sort">
            <select
              className="input select"
              value={filters.sort}
              onChange={(e) => patchFilters({ sort: e.target.value as MediaSort })}
              aria-label={t('排序方式')}
            >
              <option value="new">{t('最近加入')}</option>
              <option value="name">{t('按名称')}</option>
              <option value="size">{t('按大小')}</option>
              <option value="refs">{t('按引用数')}</option>
            </select>
          </div>
        )}

        <div className="media-group-toggle" role="group" aria-label={t('展示方式')}>
          <button
            className={cn(groupMode === 'group' && 'on')}
            onClick={() => changeGroupMode('group')}
            aria-pressed={groupMode === 'group'}
            title={t('按文件夹浏览，文件夹可以多层嵌套')}
          >
            <Folder size={14} /> {t('文件夹')}
          </button>
          <button
            className={cn(groupMode === 'flat' && 'on')}
            onClick={() => changeGroupMode('flat')}
            aria-pressed={groupMode === 'flat'}
            title={t('每张图片单独显示')}
          >
            <Images size={14} /> {t('平铺')}
          </button>
        </div>

        <div className="media-grid-toggle" role="group" aria-label={t('缩略图大小')}>
          <button
            className={cn(gridSize === 'large' && 'on')}
            onClick={() => changeGridSize('large')}
            aria-pressed={gridSize === 'large'}
            title={t('大图：显示名称和标签')}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            className={cn(gridSize === 'small' && 'on')}
            onClick={() => changeGridSize('small')}
            aria-pressed={gridSize === 'small'}
            title={t('小图：缩略图更小，旁人不易看清内容')}
          >
            <Grid3x3 size={15} />
          </button>
        </div>

        {groupMode === 'group' && !hasActiveFilter && (
          <button
            type="button"
            className="media-btn"
            onClick={openNewFolderDialog}
            title={t('在当前所在的这一层新建一个空文件夹')}
          >
            <FolderPlus size={15} /> {t('新建文件夹')}
          </button>
        )}

        <button
          type="button"
          className={cn('media-btn', 'media-select-all', allVisibleSelected && 'on')}
          onClick={toggleSelectVisible}
          disabled={!selectableRels.length}
          title={
            allVisibleSelected
              ? t('取消全选当前这一层')
              : t('全选当前这一层（{n} 张图片）；也可以按住鼠标左键在缩略图上滑动连续选择', {
                  n: selectableRels.length,
                })
          }
        >
          <CheckSquare size={15} />
          {allVisibleSelected ? t('取消全选') : t('全选')}
        </button>
      </div>

      {activeFilterCount > 0 && (
        <div className="media-chips">
          {filters.kind !== 'all' && (
            <button
              type="button"
              className="media-chip on media-chip-remove"
              onClick={() => patchFilters({ kind: 'all' })}
              title={t('取消这个筛选')}
            >
              {kindLabelOf(filters.kind)}
              <X size={11} />
            </button>
          )}
          {filters.status !== 'all' && (
            <button
              type="button"
              className="media-chip on media-chip-remove"
              onClick={() => patchFilters({ status: 'all' })}
              title={t('取消这个筛选')}
            >
              {statusLabelOf(filters.status)}
              <X size={11} />
            </button>
          )}
          {filters.categoryId && (
            <button
              type="button"
              className="media-chip on media-chip-remove"
              onClick={() => patchFilters({ categoryId: null })}
              title={t('取消这个筛选')}
            >
              {filters.categoryId === 'none'
                ? t('未分类')
                : categoryLabel(catalog.categories, filters.categoryId)}
              <X size={11} />
            </button>
          )}
          {filters.tag && (
            <button
              type="button"
              className="media-chip on media-chip-tag media-chip-remove"
              onClick={() => patchFilters({ tag: null })}
              title={t('取消这个筛选')}
            >
              <Tags size={11} />
              {filters.tag}
              <X size={11} />
            </button>
          )}
        </div>
      )}

      {similar && (
        <div className="media-similar-bar">
          <ScanSearch size={15} />
          <span>
            {t('与「{name}」相似，按相似度排序', { name: similar.label })}
            <em>
              {t('共 {n} 张', { n: similar.order.length })} · {t('距离越小越像')}
            </em>
          </span>
          <button className="btn btn-ghost" onClick={() => setSimilar(null)}>
            <X size={14} /> {t('退出以图搜图')}
          </button>
        </div>
      )}

      {similarBusy && (
        <div className="media-progress">
          <Loader2 size={14} className="spin" />
          {similarProgress
            ? t('正在比对 {done}/{total} 张图片…', similarProgress)
            : t('正在计算图片指纹…')}
        </div>
      )}

      <div
        ref={scrollRef}
        className="media-scroll"
        onClick={(e) => {
          // 点网格空白处收起详情；点卡片由卡片自己处理
          if (!detailRel) return;
          if ((e.target as HTMLElement).closest('.media-card')) return;
          setDetailRel(null);
        }}
      >
        {loading ? (
          <div className="media-state">
            <Loader2 size={22} className="spin" />
            <span>{t('正在整理素材…')}</span>
          </div>
        ) : (
          <>
            {folderView && (
              <div className="media-folder-bar" onClick={(e) => e.stopPropagation()}>
                <button
                  className="media-folder-up"
                  onClick={() =>
                    enterFolder(
                      folderPath.length > 1 ? folderPath[folderPath.length - 2].id : null,
                    )
                  }
                  disabled={!folderId}
                  title={t('返回上一级')}
                  aria-label={t('返回上一级')}
                >
                  <ChevronLeft size={15} />
                </button>
                <div className="media-folder-crumbs">
                  <button
                    className={cn(!folderId && 'current')}
                    onClick={() => enterFolder(null)}
                    title={t('素材库根目录')}
                  >
                    <Folder size={13} /> {t('素材库')}
                  </button>
                  {folderPath.map((folder, index) => (
                    <span key={folder.id} className="media-folder-crumb">
                      <ChevronRight size={12} />
                      <button
                        className={cn(index === folderPath.length - 1 && 'current')}
                        onClick={() => enterFolder(folder.id)}
                        title={folder.name}
                      >
                        {folder.name}
                      </button>
                    </span>
                  ))}
                </div>
                {currentStats && (
                  <span className="media-folder-sum">
                    {t('{images} 张图片 · {folders} 个子文件夹', {
                      images: currentStats.images,
                      folders: currentStats.folders,
                    })}
                  </span>
                )}
                {folderId && (currentStats?.direct || 0) > 1 && (
                  <span
                    className="media-folder-order-hint"
                    title={t('拖动图片右下角的把手可以调整顺序')}
                  >
                    <GripVertical size={11} /> {t('拖动排序')}
                  </span>
                )}
                {folderId && (
                  <button
                    type="button"
                    className="media-folder-manage"
                    onClick={() => setGroupDetailId(folderId)}
                    title={t('编辑文件夹名称、备注和位置')}
                  >
                    <Pencil size={12} /> {t('文件夹设置')}
                  </button>
                )}
              </div>
            )}

            {units.length === 0 ? (() => {
              // 素材库里有东西，只是当前筛选没有结果：不能说「这个文件夹还是空的」
              const filtering = items.length > 0 && hasActiveFilter;
              return (
                <div className="media-empty">
                  <span className="media-empty-icon">
                    {filtering ? (
                      <Search size={30} strokeWidth={1.4} />
                    ) : folderId ? (
                      <Folder size={30} strokeWidth={1.4} />
                    ) : (
                      <Images size={30} strokeWidth={1.4} />
                    )}
                  </span>
                  <div className="media-empty-title">
                    {filtering
                      ? t('没有符合条件的素材')
                      : folderId
                        ? t('这个文件夹还是空的')
                        : t('素材库还是空的')}
                  </div>
                  <div className="media-empty-desc">
                    {filtering
                      ? t('换个关键词，或清空筛选条件再看看。')
                      : folderId
                        ? t('可以选中图片后点「新建文件夹」，或在这里再建一个子文件夹。')
                        : t('笔记里插入的图片会自动出现在这里；也可以上传图片和文件统一管理。')}
                  </div>
                  {filtering ? (
                    <button className="btn btn-primary" onClick={clearFilters}>
                      <X size={14} /> {t('清空筛选条件')}
                    </button>
                  ) : folderId ? (
                    <button className="btn btn-primary" onClick={openNewFolderDialog}>
                      <FolderPlus size={14} /> {t('新建子文件夹')}
                    </button>
                  ) : !items.length ? (
                    <button className="btn btn-primary" onClick={pickUpload}>
                      <CloudUpload size={14} /> {t('上传素材')}
                    </button>
                  ) : null}
                </div>
              );
            })() : (
              <div
                className={cn('media-grid', gridSize === 'small' && 'compact')}
                onPointerDown={startPaint}
                onClickCapture={suppressPaintClick}
                onDoubleClickCapture={suppressPaintClick}
              >
                {pageUnits.map((unit) => {
                  if (unit.kind === 'item') return renderItemCard(unit.item);
                  const group = unit.group;
                  const info = folderStats.get(group.id);
                  const preview = info?.preview || [];
                  const allSelected =
                    Boolean(info?.rels.length) && (info?.rels || []).every((rel) => selected.has(rel));
                  return (
                    <article
                      key={unit.key}
                      data-media-group={group.id}
                      className="media-group-card media-folder-card"
                      onClick={() => enterFolder(group.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') enterFolder(group.id);
                      }}
                      title={group.note ? `${group.name}\n${group.note}` : group.name}
                    >
                      <div className="media-group-stack">
                        {preview.length ? (
                          preview.map((member, index) => (
                            <span
                              key={member.rel}
                              className="media-group-layer"
                              style={{ zIndex: 3 - index }}
                            >
                              <MediaImage item={member} className="media-card-img" />
                            </span>
                          ))
                        ) : (
                          <span className="media-folder-blank" aria-hidden="true">
                            <Folder size={30} strokeWidth={1.3} />
                          </span>
                        )}
                        <span className="media-group-count">
                          <Layers size={11} /> {info?.images || 0}
                        </span>
                        <button
                          className={cn('media-check', allSelected && 'on')}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleGroupSelected(info?.rels || []);
                          }}
                          aria-pressed={allSelected}
                          title={allSelected ? t('取消选择整个文件夹') : t('选择整个文件夹')}
                        >
                          {allSelected && <Check size={12} />}
                        </button>
                        <button
                          className="media-group-expand"
                          onClick={(e) => {
                            e.stopPropagation();
                            setGroupDetailId(group.id);
                          }}
                          title={t('管理文件夹')}
                        >
                          <Pencil size={12} />
                        </button>
                      </div>
                      <div className="media-group-body">
                        <div className="media-group-name">
                          <Folder size={13} className="media-folder-icon" />
                          <span>{group.name}</span>
                          {group.note && (
                            <StickyNote
                              size={11}
                              className="media-folder-note-dot"
                              aria-label={t('有备注')}
                            />
                          )}
                        </div>
                        <div className="media-group-meta">
                          {info && info.folders > 0
                            ? t('{images} 张图片 · {folders} 个子文件夹', {
                                images: info.images,
                                folders: info.folders,
                              })
                            : t('{n} 张图片', { n: info?.images || 0 })}
                        </div>
                        {group.note && <div className="media-group-note">{group.note}</div>}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {!loading && pageCount > 1 && (
          <div className="media-pager" onClick={(e) => e.stopPropagation()}>
            <span className="media-pager-info">
              {t('第 {page} / {total} 页 · 共 {n} 项', {
                page: safePage,
                total: pageCount,
                n: units.length,
              })}
            </span>
            <div className="media-pager-btns">
              <button
                onClick={() => setPage(safePage - 1)}
                disabled={safePage <= 1}
                title={t('上一页')}
                aria-label={t('上一页')}
              >
                <ChevronLeft size={14} />
              </button>
              {pageList(safePage, pageCount).map((entry, index) =>
                entry === 'gap' ? (
                  <span key={`gap-${index}`} className="media-pager-gap">
                    …
                  </span>
                ) : (
                  <button
                    key={entry}
                    className={cn(entry === safePage && 'on')}
                    onClick={() => setPage(entry)}
                    aria-current={entry === safePage ? 'page' : undefined}
                  >
                    {entry}
                  </button>
                ),
              )}
              <button
                onClick={() => setPage(safePage + 1)}
                disabled={safePage >= pageCount}
                title={t('下一页')}
                aria-label={t('下一页')}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {selected.size > 0 && (
        <div className="media-batch">
          <div className="media-batch-head">
            <span>{t('已选 {n} 项', { n: selected.size })}</span>
            <button
              type="button"
              className="media-batch-clear"
              onClick={() => setSelected(new Set())}
              title={t('取消全部选择（Esc）')}
            >
              <X size={13} /> {t('取消选择')}
            </button>
          </div>
          <div className="media-batch-actions">
            <div className="media-select">
              <FolderTree size={14} />
              <select
                className="input select"
                value=""
                onChange={(e) => {
                  if (e.target.value) void setBatchCategory(e.target.value);
                  e.target.value = '';
                }}
                aria-label={t('批量设置分类')}
              >
                <option value="">{t('设为分类…')}</option>
                <option value="none">{t('未分类')}</option>
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {'　'.repeat(option.depth) + option.name}
                  </option>
                ))}
              </select>
            </div>
            <button className="media-btn" onClick={() => setBatchTagOpen((open) => !open)}>
              <Tags size={14} /> {t('加标签')}
            </button>
            {selectedItems.some((item) => item.image) && (
              <button
                className="media-btn"
                onClick={() => openGroupDialog(selectedItems.map((item) => item.rel))}
                disabled={Boolean(busy)}
                title={t('把选中的图片放进一个新文件夹，方便一起查看和插入笔记')}
              >
                <FolderPlus size={14} /> {t('新建文件夹')}
              </button>
            )}
            {selectedItems.some((item) => item.image) && (
              <button
                className="media-btn"
                onClick={() => openAddToGroupDialog(selectedItems.map((item) => item.rel))}
                disabled={Boolean(busy) || !catalog.groups.length}
                title={
                  catalog.groups.length
                    ? t('把选中的图片移入已有文件夹，不用重新建')
                    : t('还没有文件夹，先选中图片新建一个')
                }
              >
                <FolderTree size={14} /> {t('移入文件夹')}
              </button>
            )}
            {selectedHasFresh && (
              <button
                className="media-btn"
                onClick={() => void uploadSelected()}
                disabled={Boolean(busy)}
                title={t('上传到七牛云，再把原图移出 Git（本机缓存保留）；已经上传过的会直接移出 Git')}
              >
                <CloudUpload size={14} /> {t('上传到七牛云')}
              </button>
            )}
            <button
              className="media-btn"
              onClick={() =>
                setConfirmDelete({
                  kind: 'local',
                  rels: selectedItems.filter((item) => item.local).map((item) => item.rel),
                })
              }
              disabled={!selectedItems.some((item) => item.local)}
              title={
                selectedHasUploaded
                  ? t('把原图从 Git 仓库移到本机缓存，笔记里的链接换成云端地址')
                  : t('删除仓库里的本机文件，删除后不可恢复')
              }
            >
              <Trash2 size={14} />{' '}
              {selectedAllUploaded
                ? t('移出 Git')
                : selectedHasUploaded
                  ? t('清理本机文件')
                  : t('删除本机文件')}
            </button>
          </div>
          {batchTagOpen && (
            <div className="media-batch-tag">
              <input
                autoFocus
                className="input"
                value={batchTag}
                placeholder={t('输入标签，回车确认，可用逗号分隔')}
                onChange={(e) => setBatchTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void addBatchTag();
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setBatchTagOpen(false);
                  }
                }}
              />
              <button className="btn btn-primary" onClick={() => void addBatchTag()}>
                {t('添加')}
              </button>
            </div>
          )}
        </div>
      )}

      {groupDetail && (
        <aside ref={groupDetailRef} className="media-detail media-group-detail" aria-label={t('文件夹详情')}>
          <div className="media-detail-head">
            <div className="media-detail-title">
              <span>{t('文件夹详情')}</span>
              <strong>{groupDetail.name}</strong>
            </div>
            <div className="media-detail-head-actions">
              <button className="media-icon-btn" onClick={() => setGroupDetailId(null)} title={t('关闭')}>
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="media-detail-scroll">
            {groupDetailMembers[0] ? (
              <button
                className="media-preview"
                onClick={() => groupDetailMembers[0].image && setLightbox(groupDetailMembers[0])}
                disabled={!groupDetailMembers[0].image}
                title={t('查看封面大图')}
              >
                <MediaImage item={groupDetailMembers[0]} className="media-preview-img" full />
                <span className="media-preview-hint">{t('封面 · 第 1 张')}</span>
              </button>
            ) : (
              <div className="media-preview">
                <span className="media-noimg">
                  <Images size={26} strokeWidth={1.5} />
                </span>
              </div>
            )}

            <div className="media-meta-grid">
              <div>
                <span>{t('图片')}</span>
                <strong>{t('{n} 张', { n: groupDetailMembers.length })}</strong>
              </div>
              <div>
                <span>{t('子文件夹')}</span>
                <strong>{t('{n} 个', { n: (folderChildren.get(groupDetail.id) || []).length })}</strong>
              </div>
              <div>
                <span>{t('总大小')}</span>
                <strong>{formatAssetSize(groupDetailMembers.reduce((sum, member) => sum + member.size, 0))}</strong>
              </div>
              <div>
                <span>{t('引用')}</span>
                <strong>{t('{n} 处', { n: groupDetailMembers.reduce((sum, member) => sum + member.refs, 0) })}</strong>
              </div>
            </div>

            <label className="media-field">
              <span>{t('文件夹名称')}</span>
              <input
                className="input"
                value={groupTitleDraft}
                maxLength={60}
                placeholder={t('例如：新款耳机实拍')}
                onChange={(e) => setGroupTitleDraft(e.target.value)}
                onBlur={() => void saveGroupTitle()}
              />
            </label>

            <label className="media-field">
              <span>{t('所在文件夹')}</span>
              <select
                className="input select"
                value={groupDetail.parentId || ''}
                onChange={(e) => void moveFolderTo(groupDetail.id, e.target.value || null)}
                title={t('把文件夹移到另一个文件夹下；列表里不会出现它自己和子文件夹')}
              >
                <option value="">{t('根目录')}</option>
                {moveTargetRows.map(({ group, depth }) => (
                  <option key={group.id} value={group.id}>
                    {'　'.repeat(depth) + group.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="media-field">
              <span>{t('文件夹备注')}</span>
              <textarea
                className="input media-note"
                rows={4}
                maxLength={2000}
                value={groupNoteDraft}
                placeholder={t('这个文件夹放什么、用在哪、主图选哪张…会跟着仓库同步，也能搜到')}
                onChange={(e) => setGroupNoteDraft(e.target.value)}
                onBlur={() => void saveGroupNote()}
              />
              <em className="media-field-count">
                {groupNoteDraft.length}/2000
              </em>
            </label>

            <div className="media-detail-actions">
              <button
                className="media-act"
                onClick={() => insertGroupIntoCurrent(groupDetailMembers)}
                title={
                  current
                    ? t('把整组图片按顺序插入到《{name}》的正文末尾', { name: current.title })
                    : t('还没有打开笔记：先在左侧打开一篇，再插入')
                }
              >
                <FileInput size={14} /> {t('插入整组')}
              </button>
              <button
                className="media-act"
                onClick={() => groupDetailMembers[0] && setLightbox(groupDetailMembers[0])}
                disabled={!groupDetailMembers[0]?.image}
              >
                <ImageIcon size={14} /> {t('查看封面')}
              </button>
            </div>

            {groupDetailMembers.length > 1 && (
              <div className="media-group-dialog-hint">
                {t('在文件夹里拖动图片右下角的把手调整顺序；右键可设为封面。')}
              </div>
            )}

            {groupReferences.length > 0 && (
              <div className="media-refs">
                <div className="media-refs-title">
                  {t('整组被这些笔记引用')}
                  <span>{groupReferences.reduce((sum, row) => sum + row.count, 0)}</span>
                </div>
                {groupReferences.map(({ note, count }) => (
                  <button key={note.id} className="media-ref" onClick={() => openNote(note.id, note.notebook)}>
                    <FileText size={13} />
                    <span>{note.title}</span>
                    <em>×{count}</em>
                    <ChevronRight size={13} />
                  </button>
                ))}
              </div>
            )}

            <div className="media-danger">
              <button className="media-danger-btn" onClick={() => setConfirmDissolve(groupDetail.id)}>
                <X size={14} /> {t('删除文件夹')}
              </button>
            </div>

            <div className="media-path" title={groupDetail.id}>
              {t('删除后，里面的图片和子文件夹会移到上一级；图片本身和笔记里的链接都还在。')}
            </div>
          </div>
        </aside>
      )}

      {!groupDetail && detail && (
        <aside className="media-detail" aria-label={t('素材详情')}>
          <div className="media-detail-head">
            <div className="media-detail-title">
              <span>{detail.image ? t('图片详情') : t('文件详情')}</span>
              <strong title={detail.rel}>{detail.title || detail.name}</strong>
            </div>
            <div className="media-detail-head-actions">
              <button
                className={cn('media-icon-btn', detail.favorite && 'on')}
                onClick={() => void toggleFavorite(detail)}
                title={detail.favorite ? t('取消收藏') : t('收藏')}
              >
                <Star size={16} />
              </button>
              <button className="media-icon-btn" onClick={() => setDetailRel(null)} title={t('关闭')}>
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="media-detail-scroll">
            <button
              className="media-preview"
              onClick={() => detail.image && setLightbox(detail)}
              disabled={!detail.image}
              title={detail.image ? t('点击查看大图') : ''}
            >
              <MediaImage item={detail} className="media-preview-img" full />
              {detail.image && <span className="media-preview-hint">{t('查看大图')}</span>}
            </button>

            <div className="media-meta-grid">
              <div>
                <span>{t('大小')}</span>
                <strong>{formatAssetSize(detail.size)}</strong>
              </div>
              <div>
                <span>{t('位置')}</span>
                <strong>
                  {detail.local ? (
                    <>
                      <HardDrive size={12} /> {t('本机仓库')}
                    </>
                  ) : detail.cached ? (
                    <>
                      <HardDrive size={12} /> {t('本机缓存（已移出 Git）')}
                    </>
                  ) : (
                    <>
                      <Cloud size={12} /> {t('仅七牛云')}
                    </>
                  )}
                </strong>
              </div>
              <div>
                <span>{t('引用')}</span>
                <strong>{t('{n} 处', { n: detail.refs })}</strong>
              </div>
              <div>
                <span>{t('类型')}</span>
                <strong>{detail.image ? t('图片') : detail.ext.toUpperCase()}</strong>
              </div>
            </div>

            <label className="media-field">
              <span>{t('标题')}</span>
              <input
                className="input"
                value={draftTitle}
                placeholder={detail.name}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={() => void saveTitle()}
              />
            </label>

            <label className="media-field">
              <span>{t('备注')}</span>
              <textarea
                className="input media-note"
                rows={3}
                value={draftNote}
                placeholder={t('这张图是什么、用在哪里…')}
                onChange={(e) => setDraftNote(e.target.value)}
                onBlur={() => void saveNote()}
              />
            </label>

            <div className="media-field">
              <span>{t('分类')}</span>
              <div className="media-select media-select-wide">
                <FolderTree size={14} />
                <select
                  className="input select"
                  value={detail.categoryId || ''}
                  onChange={(e) => void setCategory(e.target.value)}
                >
                  <option value="">{t('未分类')}</option>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {'　'.repeat(option.depth) + option.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {detail.groupId && groupsById.get(detail.groupId) && (
              <>
                <div className="media-field">
                  <span>{t('文件夹')}</span>
                  <button
                    className="media-group-link"
                    onClick={() => enterFolder(detail.groupId || null)}
                    title={t('进入这个文件夹')}
                  >
                    <Folder size={13} />
                    <span>{groupsById.get(detail.groupId)?.name}</span>
                    {detail.groupCaption && <em>· {detail.groupCaption}</em>}
                    <ChevronRight size={13} />
                  </button>
                </div>
                <label className="media-field">
                  <span>{t('文件夹内说明')}</span>
                  <input
                    className="input"
                    maxLength={20}
                    value={captionDrafts[detail.rel] ?? detail.groupCaption ?? ''}
                    placeholder={t('如：正面 / 红色款 / 64GB（插入整组时作为图片说明）')}
                    onChange={(e) =>
                      setCaptionDrafts((prev) => ({ ...prev, [detail.rel]: e.target.value }))
                    }
                    onBlur={() => void commitCaption(detail)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                </label>
              </>
            )}

            <div className="media-field">
              <span>{t('标签')}</span>
              <div className="media-tags-edit">
                {detail.tags.map((tag) => (
                  <span key={tag} className="media-tag">
                    {tag}
                    <button onClick={() => void removeTag(tag)} title={t('移除标签')}>
                      <X size={10} />
                    </button>
                  </span>
                ))}
                <input
                  value={tagInput}
                  placeholder={t('加标签，回车确认')}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void commitTag();
                    }
                    if (e.key === 'Backspace' && !tagInput && detail.tags.length) {
                      void removeTag(detail.tags[detail.tags.length - 1]);
                    }
                  }}
                />
              </div>
            </div>

            <div className="media-ocr-block">
              <div className="media-ocr-head">
                <div>
                  <span className="media-field-label">{t('图片文字（OCR）')}</span>
                  <em>{t('识别后写入 .glimnote/ocr，跟随仓库同步')}</em>
                </div>
                {detail.ocr ? (
                  <div className="media-ocr-actions">
                    <button className="media-mini-btn" onClick={() => void copyText(detail.ocr || '', t('识别文字'))}>
                      <Copy size={12} /> {t('复制')}
                    </button>
                    <button className="media-mini-btn" onClick={() => void clearOcr(detail)} disabled={Boolean(ocrBusy)}>
                      <Trash2 size={12} /> {t('清除')}
                    </button>
                  </div>
                ) : null}
              </div>
              {detail.ocr ? (
                <div className="media-ocr-text">{detail.ocr}</div>
              ) : (
                <button
                  className="media-ocr-run"
                  onClick={() => void runOcr(detail)}
                  disabled={Boolean(ocrBusy) || !detail.image}
                  title={ocrInfo?.desktop ? undefined : t('图片文字识别需要在桌面版使用')}
                >
                  {ocrBusy === detail.rel ? (
                    <>
                      <Loader2 size={14} className="spin" />
                      <span className="media-ocr-progress">
                        {ocrStatus || t('正在识别…')}
                        {ocrProgress !== null && ocrProgress > 0 ? ` ${ocrProgress}%` : ''}
                      </span>
                    </>
                  ) : (
                    <>
                      <ScanText size={14} /> {t('识别图片里的文字')}
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="media-detail-actions">
              <button
                className="media-act"
                onClick={() => void copyText(publicUrlOf(detail) || detail.rel, t('链接'))}
                disabled={!detail.uploaded}
                title={detail.uploaded ? t('复制七牛云外链') : t('还没有上传到七牛云')}
              >
                <Copy size={14} /> {t('复制云端链接')}
              </button>
              <button
                className="media-act"
                onClick={() => insertIntoCurrent(detail)}
                title={
                  current
                    ? t('把这个素材的 Markdown 链接插入到《{name}》的正文末尾', { name: current.title })
                    : t('还没有打开笔记：先在左侧打开一篇，再插入')
                }
              >
                <FileInput size={14} /> {t('插入当前笔记')}
              </button>
              <button className="media-act" onClick={() => void downloadItem(detail)}>
                <Download size={14} /> {t('下载')}
              </button>
              <button
                className="media-act"
                onClick={() => void runSimilarFromItem(detail)}
                disabled={!detail.image || similarBusy}
              >
                <ScanSearch size={14} /> {t('以图搜图')}
              </button>
            </div>

            <div className="media-insert-hint">
              <FileInput size={12} />
              <span>
                {current
                  ? t('「插入当前笔记」会把素材链接加到《{name}》的正文末尾', { name: current.title })
                  : t('先在左侧打开一篇笔记，才能把素材插进去')}
              </span>
            </div>

            {references.length > 0 && (
              <div className="media-refs">
                <div className="media-refs-title">
                  {t('被这些笔记引用')}
                  <span>{detail.refs}</span>
                </div>
                {references.map(({ note, count }) => (
                  <button key={note.id} className="media-ref" onClick={() => openNote(note.id, note.notebook)}>
                    <FileText size={13} />
                    <span>{note.title}</span>
                    <em>×{count}</em>
                    <ChevronRight size={13} />
                  </button>
                ))}
              </div>
            )}

            <div className="media-danger">
              {detail.local && (
                <button
                  className="media-danger-btn"
                  onClick={() => setConfirmDelete({ kind: 'local', rels: [detail.rel] })}
                  title={
                    detail.uploaded
                      ? t('先把笔记里的引用换成云端链接，再把原图移出 Git（本机缓存保留）')
                      : undefined
                  }
                >
                  <Trash2 size={14} /> {detail.uploaded ? t('移出 Git') : t('删除本机文件')}
                </button>
              )}
              {!detail.local && detail.uploaded && (
                <button
                  className="media-danger-btn"
                  onClick={() => setConfirmDelete({ kind: 'cloud', rels: [detail.rel] })}
                >
                  <X size={14} /> {t('从素材库移除')}
                </button>
              )}
            </div>

            <div className="media-path" title={detail.rel}>
              {detail.rel}
            </div>
          </div>
        </aside>
      )}

      <input
        ref={uploadRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          void handleUploadFiles(files);
        }}
      />
      <input
        ref={similarRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void runSimilarFromFile(file);
        }}
      />

      {dragOver && (
        <div className="media-drop">
          <CloudUpload size={30} strokeWidth={1.5} />
          <strong>{t('松手即可上传到七牛云')}</strong>
          <span>{t('独立上传的素材不占用 Git 仓库')}</span>
        </div>
      )}

      {busy && (
        <div className="media-busy">
          <Loader2 size={15} className="spin" /> {busy}
        </div>
      )}

      {catOpen && (
        <CategoryManager
          categories={catalog.categories}
          onChange={(categories) => {
            const ids = new Set(categories.map((item) => item.id));
            setCatalog((prev) => ({
              ...prev,
              categories,
              // 分类被删掉后，本地列表里的归属也要跟着清掉，不然筛选和详情会指向一个不存在的分类
              items: prev.items.map((item) =>
                item.categoryId && !ids.has(item.categoryId) ? { ...item, categoryId: undefined } : item,
              ),
            }));
            setFilters((prev) =>
              prev.categoryId && prev.categoryId !== 'none' && !ids.has(prev.categoryId)
                ? { ...prev, categoryId: null }
                : prev,
            );
          }}
          onClose={() => setCatOpen(false)}
        />
      )}

      {groupDialog &&
        createPortal(
          <div className="overlay media-group-overlay">
            <div className="modal media-group-modal" role="dialog" aria-modal="true">
              <div className="modal-head">
                <div>
                  <div className="modal-title">
                    {groupDialog.parentId ? t('新建子文件夹') : t('新建文件夹')}
                  </div>
                  <div className="modal-desc">
                    {groupDialog.rels.length
                      ? t('把选中的图片放进新文件夹；之后还能在里面继续建子文件夹。')
                      : t('先建一个空文件夹，再往里放图片或建子文件夹。')}
                  </div>
                </div>
                <button className="media-icon-btn" onClick={() => setGroupDialog(null)} title={t('关闭')}>
                  <X size={16} />
                </button>
              </div>
              <div className="media-group-dialog-body">
                <label className="media-field">
                  <span>{t('文件夹名称')}</span>
                  <input
                    autoFocus
                    className="input"
                    value={groupDialog.name}
                    maxLength={60}
                    onChange={(e) =>
                      setGroupDialog((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void submitGroupDialog();
                      }
                    }}
                  />
                </label>
                <label className="media-field">
                  <span>{t('文件夹备注')}</span>
                  <textarea
                    className="input media-note"
                    rows={2}
                    maxLength={2000}
                    value={groupDialog.note}
                    placeholder={t('可选：这个文件夹放什么、用在哪…')}
                    onChange={(e) =>
                      setGroupDialog((prev) => (prev ? { ...prev, note: e.target.value } : prev))
                    }
                  />
                </label>
                <div className="media-group-dialog-hint">
                  {groupDialog.rels.length
                    ? t('已选 {n} 张图片；文件夹内顺序按当前列表排列，之后还能拖动调整，第一张是封面。', {
                        n: groupDialog.rels.length,
                      })
                    : t('文件夹可以多层嵌套，建好后点进去还能继续建子文件夹。')}
                </div>
                {groupDialog.parentId && (
                  <div className="media-group-dialog-hint">
                    {t('新文件夹会建在「{name}」里面。', {
                      name: groupsById.get(groupDialog.parentId)?.name || t('当前文件夹'),
                    })}
                  </div>
                )}
              </div>
              <div className="modal-foot">
                <button className="btn btn-secondary" onClick={() => setGroupDialog(null)}>
                  {t('取消')}
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => void submitGroupDialog()}
                  disabled={!groupDialog.name.trim()}
                >
                  <FolderPlus size={14} />{' '}
                  {groupDialog.parentId ? t('新建子文件夹') : t('新建文件夹')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {groupPick &&
        createPortal(
          <div className="overlay media-group-overlay">
            <div className="modal media-group-modal" role="dialog" aria-modal="true">
              <div className="modal-head">
                <div>
                  <div className="modal-title">{t('移入文件夹')}</div>
                  <div className="modal-desc">
                    {t('把选中的图片移到已有文件夹末尾；原本在别的文件夹里的图片会移过来。')}
                  </div>
                </div>
                <button className="media-icon-btn" onClick={() => setGroupPick(null)} title={t('关闭')}>
                  <X size={16} />
                </button>
              </div>
              <div className="media-group-dialog-body">
                <label className="media-field">
                  <span>{t('选择文件夹')}</span>
                  <select
                    autoFocus
                    className="input select"
                    value={groupPick.groupId}
                    onChange={(e) =>
                      setGroupPick((prev) => (prev ? { ...prev, groupId: e.target.value } : prev))
                    }
                  >
                    {folderRows.map(({ group, depth }) => (
                      <option key={group.id} value={group.id}>
                        {'　'.repeat(depth) +
                          t('{name}（{n} 张）', {
                            name: group.name,
                            n: groupCounts.get(group.id) || 0,
                          })}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="media-group-dialog-hint">
                  {t('已选 {n} 张图片，将移到所选文件夹末尾。', { n: groupPick.rels.length })}
                </div>
                <div className="media-group-dialog-hint">
                  {t('原本在别的文件夹里的图片会移过来，原文件夹本身保留。')}
                </div>
              </div>
              <div className="modal-foot">
                <button className="btn btn-secondary" onClick={() => setGroupPick(null)}>
                  {t('取消')}
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => void submitAddToGroup()}
                  disabled={!groupPick.groupId}
                >
                  <FolderTree size={14} /> {t('移入文件夹')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {confirmDissolve && (
        <ConfirmDialog
          title={t('删除文件夹「{name}」？', {
            name: groupsById.get(confirmDissolve)?.name || '',
          })}
          desc={t('文件夹里的图片和子文件夹会移到上一级；图片本身、备注和笔记里的链接都还在。')}
          confirmLabel={t('删除文件夹')}
          danger
          onCancel={() => setConfirmDissolve(null)}
          onConfirm={() => void doDissolveGroup()}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={
            confirmDelete.kind === 'local'
              ? (() => {
                  const uploaded = confirmDelete.rels.filter((rel) => byRel.get(rel)?.uploaded).length;
                  if (uploaded === confirmDelete.rels.length) {
                    return t('把 {n} 个原图移出 Git？', { n: confirmDelete.rels.length });
                  }
                  if (uploaded === 0) return t('删除 {n} 个本机文件？', { n: confirmDelete.rels.length });
                  return t('清理 {n} 个本机文件？', { n: confirmDelete.rels.length });
                })()
              : t('从素材库移除 {n} 个云端记录？', { n: confirmDelete.rels.length })
          }
          desc={
            confirmDelete.kind === 'local'
              ? t(
                  '传过七牛云的素材会先把笔记里的引用换成云端链接，再把原图从 Git 仓库移到本机缓存（不进 Git），素材继续留在素材库、离线也能看；引用没换干净或缓存写不进去时会保留原文件。没上传过的文件删除后不可恢复。',
                )
              : t('只从素材库隐藏这些记录，七牛云上的文件不会被删除，随时可以重新上传或从正文链接找回。')
          }
          confirmLabel={
            confirmDelete.kind === 'local'
              ? (() => {
                  const uploaded = confirmDelete.rels.filter((rel) => byRel.get(rel)?.uploaded).length;
                  if (uploaded === confirmDelete.rels.length) return t('移出 Git');
                  if (uploaded === 0) return t('删除本机文件');
                  return t('继续清理');
                })()
              : t('从素材库移除')
          }
          danger={confirmDelete.kind === 'local'}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => void doDelete()}
        />
      )}

      {ctxMenu &&
        createPortal(
          <Menu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenuItems} onClose={() => setCtxMenu(null)} />,
          document.body,
        )}

      {lightbox &&
        createPortal(
          <div className="media-lightbox" onClick={() => setLightbox(null)} role="dialog" aria-modal="true">
            <button className="media-lightbox-close" onClick={() => setLightbox(null)} title={t('关闭')}>
              <X size={20} />
            </button>
            <button
              className="media-lightbox-nav prev"
              onClick={(e) => {
                e.stopPropagation();
                stepLightbox(-1);
              }}
              disabled={lightboxList.length < 2}
              title={t('上一张')}
            >
              <ChevronRight size={20} style={{ transform: 'rotate(180deg)' }} />
            </button>
            <div className="media-lightbox-body" onClick={(e) => e.stopPropagation()}>
              <MediaImage item={lightbox} className="media-lightbox-img" full />
              <div className="media-lightbox-meta">
                <strong>{lightbox.title || lightbox.name}</strong>
                <span>
                  {formatAssetSize(lightbox.size)}
                  {lightbox.tags.length ? ` · ${lightbox.tags.join(' / ')}` : ''}
                </span>
              </div>
            </div>
            <button
              className="media-lightbox-nav next"
              onClick={(e) => {
                e.stopPropagation();
                stepLightbox(1);
              }}
              disabled={lightboxList.length < 2}
              title={t('下一张')}
            >
              <ChevronRight size={20} />
            </button>
          </div>,
          document.body,
        )}
    </section>
  );
}

/** 分类管理弹窗：多级目录的新建、重命名、删除 */
function CategoryManager({
  categories,
  onChange,
  onClose,
}: {
  categories: MediaCategory[];
  onChange: (categories: MediaCategory[]) => void;
  onClose: () => void;
}) {
  const t = useT();
  const toast = useApp((s) => s.toast);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const options = useMemo(() => categoryOptions(categories), [categories]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const add = async () => {
    const title = name.trim();
    if (!title) return;
    if (categories.some((item) => item.name === title && (item.parentId || '') === parentId)) {
      toast(t('同一级下已经有同名分类'), 'warn');
      return;
    }
    const next = await createMediaCategory(title, parentId || undefined);
    onChange(next);
    setName('');
  };

  const commitRename = async () => {
    if (!editing) return;
    const title = editing.value.trim();
    const target = categories.find((item) => item.id === editing.id);
    setEditing(null);
    if (!target || !title || title === target.name) return;
    const next = await renameMediaCategory(editing.id, title);
    onChange(next);
  };

  const remove = async (id: string) => {
    const next = await deleteMediaCategory(id);
    onChange(next);
    setConfirmId(null);
    toast(t('分类已删除，里面的素材已回到未分类'), 'info');
  };

  return createPortal(
    <div className="overlay media-cat-overlay">
      <div className="modal media-cat-modal" role="dialog" aria-modal="true" aria-labelledby="media-cat-title">
        <div className="modal-head">
          <div>
            <div className="modal-title" id="media-cat-title">
              {t('素材分类')}
            </div>
            <div className="modal-desc">
              {t('分类可以多级嵌套，一张素材只属于一个分类；标签可以同时有多个。')}
            </div>
          </div>
          <button className="media-icon-btn" onClick={onClose} title={t('关闭')}>
            <X size={16} />
          </button>
        </div>

        <div className="media-cat-list">
          {options.length === 0 && <div className="media-cat-empty">{t('还没有分类，先在下面建一个')}</div>}
          {options.map((option) => (
            <div key={option.id} className="media-cat-row" style={{ paddingLeft: 10 + option.depth * 18 }}>
              <FolderTree size={14} />
              {editing?.id === option.id ? (
                <input
                  autoFocus
                  className="input media-cat-input"
                  value={editing.value}
                  onChange={(e) => setEditing({ id: option.id, value: e.target.value })}
                  onBlur={() => void commitRename()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void commitRename();
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditing(null);
                    }
                  }}
                />
              ) : (
                <span className="media-cat-name">{option.name}</span>
              )}
              <span className="media-cat-spacer" />
              <button className="media-icon-btn" onClick={() => setEditing({ id: option.id, value: option.name })} title={t('重命名')}>
                <Pencil size={13} />
              </button>
              <button className="media-icon-btn danger" onClick={() => setConfirmId(option.id)} title={t('删除分类')}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <div className="media-cat-add">
          <input
            className="input"
            value={name}
            placeholder={t('新分类名称')}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void add();
            }}
          />
          <select className="input select" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">{t('作为顶级分类')}</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {'　'.repeat(option.depth) + option.name}
              </option>
            ))}
          </select>
          <button className="btn btn-primary" onClick={() => void add()} disabled={!name.trim()}>
            <Plus size={14} /> {t('新建')}
          </button>
        </div>

        <div className="modal-foot">
          <span className="media-cat-hint">{t('删除分类不会删除素材，只会把它们变成未分类。')}</span>
          <button className="btn btn-secondary" onClick={onClose}>
            {t('完成')}
          </button>
        </div>
      </div>

      {confirmId && (
        <ConfirmDialog
          title={t('删除分类「{name}」？', { name: categoryLabel(categories, confirmId) })}
          desc={t('子分类会一起删除，里面的素材会回到未分类。素材文件本身不受影响。')}
          confirmLabel={t('删除分类')}
          danger
          onCancel={() => setConfirmId(null)}
          onConfirm={() => {
            if (confirmId) void remove(confirmId);
          }}
        />
      )}
    </div>,
    document.body,
  );
}
