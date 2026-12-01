import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  FileInput,
  FileText,
  FolderTree,
  Grid3x3,
  HardDrive,
  Image as ImageIcon,
  Images,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ScanSearch,
  ScanText,
  Search,
  Star,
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
import { cleanTags } from '../lib/assetIndex';
import { isQiniuEnabled } from '../lib/qiniu';
import { loadAssetUrl } from '../lib/rich/assetUrls';
import { desktop } from '../lib/desktop';
import {
  DEFAULT_MEDIA_FILTERS,
  MEDIA_CHANGED_EVENT,
  addTagsToMedia,
  assignMediaCategory,
  cachedOriginalUrl,
  categoryLabel,
  cloudThumbUrl,
  createMediaCategory,
  deleteMediaCategory,
  filterMedia,
  findSimilarMedia,
  forgetCloudMedia,
  hashBlob,
  hashMedia,
  loadMediaCatalog,
  markdownForMedia,
  publicUrlOf,
  renameMediaCategory,
  retireLocalMedia,
  retireUploadedLocal,
  tagCounts,
  thumbnailUrl,
  updateMediaMeta,
  uploadMediaFile,
  type MediaCategory,
  type MediaFilters,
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

const GRID_SIZE_KEY = 'glimnote.mediaGrid';
const PAGE_SIZE = 60;

/** 记住用户选的大图 / 小图；读不到或写坏时回落到现在的大图 */
function initialGridSize(): MediaGridSize {
  try {
    return localStorage.getItem(GRID_SIZE_KEY) === 'small' ? 'small' : 'large';
  } catch {
    return 'large';
  }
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

  const [catalog, setCatalog] = useState<{ items: MediaItem[]; categories: MediaCategory[] }>({
    items: [],
    categories: [],
  });
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<MediaFilters>(DEFAULT_MEDIA_FILTERS);
  const [gridSize, setGridSize] = useState<MediaGridSize>(initialGridSize);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailRel, setDetailRel] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ item: MediaItem; x: number; y: number } | null>(null);
  const [lightbox, setLightbox] = useState<MediaItem | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [batchTagOpen, setBatchTagOpen] = useState(false);
  const [batchTag, setBatchTag] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'local' | 'cloud'; rels: string[] } | null>(null);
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
  const ocrJob = useRef<{ id: string; rel: string } | null>(null);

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
  // 正在筛选的标签可能排在 10 个之外：把它补到末尾，保证总有 chip 可以取消筛选
  const shownTags = useMemo(() => {
    const top = tags.slice(0, 10);
    if (!filters.tag || top.some((row) => row.tag === filters.tag)) return top;
    const active = tags.find((row) => row.tag === filters.tag);
    return active ? [...top, active] : top;
  }, [tags, filters.tag]);
  const options = useMemo(() => categoryOptions(catalog.categories), [catalog.categories]);

  const filtered = useMemo(
    () => filterMedia(items, catalog.categories, filters),
    [items, catalog.categories, filters],
  );
  const byRel = useMemo(() => new Map(items.map((item) => [item.rel, item])), [items]);
  const visible = useMemo(() => {
    if (!similar) return filtered;
    return filtered
      .filter((item) => similar.distances.has(item.rel))
      .sort((a, b) => (similar.distances.get(a.rel) || 0) - (similar.distances.get(b.rel) || 0));
  }, [filtered, similar]);

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  // 只渲染当前页：几百上千张图时，全部挂到 DOM 上滚动会越来越卡
  const pageItems = useMemo(
    () => visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [visible, safePage],
  );

  useEffect(() => {
    // 筛选、排序或搜图结果变了就回第一页，别停在一个已经不存在的页上
    setPage(1);
  }, [filters, similar]);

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
    const onKey = (e: KeyboardEvent) => {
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
      if (confirmDelete) {
        setConfirmDelete(null);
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
      if (detailRel) {
        setDetailRel(null);
        return;
      }
      if (selected.size) setSelected(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [catOpen, confirmDelete, detailRel, lightbox, lightboxList, selected]);

  const patchFilters = (patch: Partial<MediaFilters>) => setFilters((prev) => ({ ...prev, ...patch }));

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

  const patchLocal = (rel: string, patch: Partial<MediaItem>) => {
    setCatalog((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.rel === rel ? { ...item, ...patch } : item)),
    }));
  };

  const toggleSelected = (rel: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rel)) next.delete(rel);
      else next.add(rel);
      return next;
    });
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

        <div className="media-select">
          <FolderTree size={14} />
          <select
            className="input select"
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
        </div>

        <div className="media-kinds" role="group" aria-label={t('素材类型')}>
          {kindItems.map((item) => (
            <button
              key={item.key}
              className={cn(filters.kind === item.key && 'on')}
              onClick={() => patchFilters({ kind: item.key })}
            >
              {item.label}
            </button>
          ))}
        </div>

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
      </div>

      <div className="media-chips">
        {statusItems.map((item) => (
          <button
            key={item.key}
            className={cn('media-chip', filters.status === item.key && 'on')}
            onClick={() => patchFilters({ status: item.key })}
          >
            {item.label}
          </button>
        ))}
        {tags.length > 0 && <span className="media-chip-sep" />}
        {shownTags.map(({ tag, count }) => (
          <button
            key={tag}
            className={cn('media-chip media-chip-tag', filters.tag === tag && 'on')}
            onClick={() => patchFilters({ tag: filters.tag === tag ? null : tag })}
            title={t('只看带「{tag}」标签的素材', { tag })}
          >
            <Tags size={11} />
            {tag}
            <span className="media-chip-count">{count}</span>
          </button>
        ))}
      </div>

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
        ) : visible.length === 0 ? (
          <div className="media-empty">
            <span className="media-empty-icon">
              <Images size={30} strokeWidth={1.4} />
            </span>
            <div className="media-empty-title">
              {items.length ? t('没有符合条件的素材') : t('素材库还是空的')}
            </div>
            <div className="media-empty-desc">
              {items.length
                ? t('换个关键词，或清空筛选条件再看看。')
                : t('笔记里插入的图片会自动出现在这里；也可以上传图片和文件统一管理。')}
            </div>
            {!items.length && (
              <button className="btn btn-primary" onClick={pickUpload}>
                <CloudUpload size={14} /> {t('上传素材')}
              </button>
            )}
          </div>
        ) : (
          <div className={cn('media-grid', gridSize === 'small' && 'compact')}>
            {pageItems.map((item) => {
              const distance = similar?.distances.get(item.rel);
              const isSelected = selected.has(item.rel);
              return (
                <article
                  key={item.rel}
                  className={cn('media-card', isSelected && 'selected', item.favorite && 'favorite')}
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
                        toggleSelected(item.rel);
                      }}
                      aria-pressed={isSelected}
                      title={isSelected ? t('取消选择') : t('选择')}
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
                  </div>
                  <div className="media-card-body">
                    <div className="media-card-name">{item.title || item.name}</div>
                    <div className="media-card-meta">
                      <span>{formatAssetSize(item.size)}</span>
                      {item.image && item.refs > 0 && <span>· {t('{n} 处引用', { n: item.refs })}</span>}
                      {!item.image && <span>· {item.ext.toUpperCase()}</span>}
                      {item.tags.length > 0 && <span>· {item.tags.length} {t('个标签')}</span>}
                    </div>
                    {(item.categoryId || item.tags.length > 0) && (
                      <div className="media-card-tags">
                        {item.categoryId && (
                          <span className="media-chip-cat">
                            {categoryLabel(catalog.categories, item.categoryId)}
                          </span>
                        )}
                        {item.tags.slice(0, 2).map((tag) => (
                          <span key={tag} className="media-chip-tag-small">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && pageCount > 1 && (
          <div className="media-pager" onClick={(e) => e.stopPropagation()}>
            <span className="media-pager-info">
              {t('第 {page} / {total} 页 · 共 {n} 项', {
                page: safePage,
                total: pageCount,
                n: visible.length,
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
            <button className="media-batch-clear" onClick={() => setSelected(new Set())} title={t('取消选择')}>
              <X size={13} />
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

      {detail && (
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
