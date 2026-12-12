/**
 * 第三方图片转存七牛云。
 *
 * 笔记里从网页粘进来的图片链接指向别人的服务器，原站删图 / 防盗链之后笔记就裂了。
 * 这里把外链图片下载下来重新传到七牛，再换成本地笔记里的七牛地址。
 *
 * 浏览器 fetch 受同源限制，多数图床也不带 CORS 头，所以桌面端优先走主进程的
 * `image:fetch`（见 electron/ai-proxy.cjs），网页版退回普通 fetch，失败时给出
 * 「用桌面版重试」这类能照着做的提示。
 */
import { getActiveView } from './editorBridge';
import { getActiveRichEditor, richReplaceImageSrcs } from './rich/bridge';
import { useApp } from '../store/app';
import { appendMediaGroupMembers, registerCloudAsset } from './assetIndex';
import { loadQiniuConfig, readQiniuConfig, uploadQiniuFile } from './qiniu';

export interface RemoteImageMapping {
  from: string;
  to: string;
}

interface ImageMatch {
  url: string;
  start: number;
  end: number;
}

const IMAGE_EXT_RE = /^(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i;

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
};

function cleanMime(value: string) {
  return String(value || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

function decodeSafe(value: string) {
  try {
    return decodeURI(value);
  } catch {
    return value;
  }
}

/** 七牛地址（已经在本项目配置的域名下）不用再转存 */
export function isQiniuImageUrl(src: string) {
  const cfg = readQiniuConfig();
  if (!cfg) return false;
  try {
    return new URL(src).hostname.toLowerCase() === new URL(cfg.domain).hostname.toLowerCase();
  } catch {
    return false;
  }
}

/** http(s) 且不是本项目七牛域名：算需要转存的第三方图片 */
export function isRemoteImageSrc(src: string) {
  if (!/^https?:\/\//i.test(src)) return false;
  return !isQiniuImageUrl(src);
}

const FEISHU_ASYNC_PATH = /\/space\/api\/box\/stream\/download\/asynccode\//i;

/** 飞书临时图片（asynccode）：这类链接带签名，通常只有 1 小时有效期 */
function isFeishuAsyncCode(src: string) {
  try {
    const url = new URL(src);
    return /(^|\.)feishu\.cn$/i.test(url.hostname) && FEISHU_ASYNC_PATH.test(url.pathname);
  } catch {
    return false;
  }
}

/** 从飞书 asynccode 的 code 里解出过期时间（毫秒）；解不出返回 0，不影响正常下载 */
export function feishuAsyncCodeExpiresAt(src: string): number {
  if (!isFeishuAsyncCode(src)) return 0;
  try {
    const code = new URL(src).searchParams.get('code') || '';
    if (!code) return 0;
    const base64 = code.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const match = /(\d{10}):(\d{10})_V\d+/.exec(decoded);
    return match ? Number(match[2]) * 1000 : 0;
  } catch {
    return 0;
  }
}

/** 明确已经过期（留 1 分钟余量）的飞书临时图片数量，用于转存前提醒 */
export function countExpiredFeishuImages(urls: string[]): number {
  const deadline = Date.now() + 60_000;
  let expired = 0;
  for (const src of urls) {
    const expiresAt = feishuAsyncCodeExpiresAt(src);
    if (expiresAt && expiresAt < deadline) expired += 1;
  }
  return expired;
}

const FEISHU_EXPIRED_MESSAGE =
  '飞书临时图片链接已过期（通常 1 小时内失效）。请回到飞书重新复制图片，或先把图片另存到本地再插入';

/**
 * 找出 Markdown 里的图片地址，记录它在原文中的位置，供替换时精确定位。
 * 同时兼容 `![alt](url)`、`![alt](<url>)` 和粘贴留下的 `<img src="…">`。
 */
function imageMatches(text: string): ImageMatch[] {
  const out: ImageMatch[] = [];
  const md = /!\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = md.exec(text))) {
    const url = (m[1] || m[2] || '').trim();
    if (!url) continue;
    // 从 `](` 之后找地址，避免 alt 文字里恰好也有一个网址时定位到 alt 上
    const anchor = m[0].indexOf('](');
    const offset = anchor < 0 ? -1 : m[0].indexOf(url, anchor + 2);
    if (offset < 0) continue;
    const start = m.index + offset;
    out.push({ url, start, end: start + url.length });
  }
  // 逐条解析 <img> 的属性：data-src 这种懒加载属性不能当成真实地址
  const tag = /<img\b[^>]*>/gi;
  while ((m = tag.exec(text))) {
    const attr = /\ssrc\s*=\s*(["'])([^"']+)\1/i.exec(m[0]);
    if (!attr) continue;
    const url = attr[2].trim();
    if (!url) continue;
    const attrAt = m[0].indexOf(attr[0]);
    const offset = attrAt < 0 ? -1 : attrAt + attr[0].indexOf(url);
    if (offset < 0) continue;
    const start = m.index + offset;
    out.push({ url, start, end: start + url.length });
  }
  // 按位置排序并丢掉重叠（例如图片语法里又写了一段 <img>），否则替换会把内容切乱
  out.sort((a, b) => a.start - b.start);
  const clean: ImageMatch[] = [];
  for (const match of out) {
    if (clean.length && match.start < clean[clean.length - 1].end) continue;
    clean.push(match);
  }
  return clean;
}

/** 本页所有需要转存的外链图片地址（去重、保持出现顺序） */
export function collectRemoteImageUrls(markdown: string): string[] {
  const urls: string[] = [];
  for (const match of imageMatches(markdown)) {
    if (!isRemoteImageSrc(match.url)) continue;
    if (!urls.includes(match.url)) urls.push(match.url);
  }
  return urls;
}

/** 只替换图片语法里的地址，正文 / 代码块里恰好同名的网址保持原样 */
export function replaceImageUrlsInMarkdown(content: string, mapping: RemoteImageMapping[]): string {
  if (!content || !mapping.length) return content;
  const map = new Map(mapping.map((item) => [item.from, item.to]));
  const matches = imageMatches(content).filter((match) => map.has(match.url));
  if (!matches.length) return content;
  let cursor = 0;
  let out = '';
  for (const match of matches) {
    out += content.slice(cursor, match.start) + String(map.get(match.url));
    cursor = match.end;
  }
  return out + content.slice(cursor);
}

/* ---------------- 下载 ---------------- */

interface DesktopImageFetch {
  fetchImage?: (url: string) => Promise<{ contentType?: string; base64?: string }>;
}

function base64ToBytes(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Electron 的 IPC 异常会带一段 “Error invoking remote method…” 前缀，去掉再展示 */
function cleanIpcError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
}

/** 用地址和 Content-Type 拼一个像样的文件名；七牛会按 key 存，中文也能正常编码 */
export function remoteImageName(src: string, contentType = ''): string {
  let stem = '外链图片';
  try {
    const last = new URL(src).pathname.split('/').filter(Boolean).pop() || '';
    if (last) stem = decodeSafe(last);
  } catch {
    /* 地址不合法就用默认名，下载阶段会报更准确的错 */
  }
  stem = stem.replace(/[\\/:*?"<>|]+/g, '-').trim() || '外链图片';
  const extMatch = /\.([a-z0-9]{2,5})$/i.exec(stem);
  const hasImageExt = Boolean(extMatch && IMAGE_EXT_RE.test(extMatch[1]));
  if (!hasImageExt) {
    if (extMatch) stem = stem.slice(0, -extMatch[0].length);
    const ext = MIME_EXT[cleanMime(contentType)] || 'png';
    stem = `${stem}.${ext}`;
  }
  return stem.slice(0, 120);
}

const MAX_REMOTE_BYTES = 20 * 1024 * 1024;

/** 下载一张外链图片，桌面端走主进程，网页版走普通 fetch */
export async function fetchRemoteImageFile(src: string): Promise<File> {
  const bridge = (window as unknown as { glimnote?: DesktopImageFetch }).glimnote;
  if (bridge?.fetchImage) {
    try {
      const res = await bridge.fetchImage(src);
      if (!res?.base64) throw new Error('这个地址返回的不是图片');
      const type = cleanMime(res.contentType || 'image/png') || 'image/png';
      const bytes = base64ToBytes(res.base64);
      return new File([bytes.slice().buffer], remoteImageName(src, type), { type });
    } catch (err) {
      const message = cleanIpcError(err);
      // 刷新页面会重载 preload，但主进程不会热更新：旧主进程里可能还没注册 image:fetch
      if (/No handler registered for 'image:fetch'/.test(message)) {
        throw new Error('桌面端主进程还是旧版本，请完全退出应用（含托盘）后重新打开，再试一次');
      }
      // 飞书 asynccode 过期后固定返回 400，直接换成用户能照着做的提示
      if (/HTTP 400/.test(message) && isFeishuAsyncCode(src)) {
        throw new Error(FEISHU_EXPIRED_MESSAGE);
      }
      throw new Error(message || '图片下载失败');
    }
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20_000);
  let res: Response;
  try {
    res = await fetch(src, {
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
  } catch {
    throw new Error(
      controller.signal.aborted
        ? '图片下载超时，请检查网络或图片地址'
        : '这个网站不允许跨域读取图片。请用桌面版重试，或先把图片另存到本地再插入',
    );
  } finally {
    window.clearTimeout(timer);
  }
  if (!res.ok) {
    if (res.status === 400 && isFeishuAsyncCode(src)) throw new Error(FEISHU_EXPIRED_MESSAGE);
    throw new Error(`图片下载失败（HTTP ${res.status}）`);
  }
  const blob = await res.blob();
  if (blob.size > MAX_REMOTE_BYTES) throw new Error('图片太大（超过 20MB），请先压缩再转存');
  const type = cleanMime(res.headers.get('content-type') || blob.type || '');
  if (!type.startsWith('image/')) throw new Error('这个地址返回的不是图片，可能被网站拦截了');
  return new File([blob], remoteImageName(src, type), { type });
}

/* ---------------- 上传 ---------------- */

async function digest8(buffer: ArrayBuffer) {
  try {
    if (!globalThis.crypto?.subtle) return '';
    const hash = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hash).slice(0, 4))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

export interface UploadRemoteOptions {
  /** 上传后归入的素材分类；null 表示不归类，省略则不动已有分类 */
  categoryId?: string | null;
  /** 上传后追加到的已有图组；null 表示不加入 */
  groupId?: string | null;
}

/** 下载并转存一张图片，返回可以写进笔记的七牛地址 */
export async function uploadRemoteImage(
  src: string,
  options: UploadRemoteOptions = {},
): Promise<string> {
  const cfg = loadQiniuConfig();
  if (!cfg) throw new Error('还没有配置七牛云，请先到「存储 → 云存储设置」里填写');
  const file = await fetchRemoteImageFile(src);
  const buffer = await file.arrayBuffer();
  const hash = await digest8(buffer);
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  // key 和仓库里的图片一样放在 assets/年/月 下，素材库才能认出它、按图片展示；
  // 内容和文件名一起做 key：同一张外链图重复转存会命中同一个对象
  const key = `assets/${now.getFullYear()}/${month}/${hash || 'img'}-${file.name}`;
  const url = await uploadQiniuFile(file, cfg, key);
  // 本机没有文件，登记成「只在云端」，顺带记下用户选好的分类
  await registerCloudAsset(key, url, file.size, options.categoryId).catch(() => {});
  if (options.groupId) await appendMediaGroupMembers(options.groupId, [key]).catch(() => {});
  return url;
}

/* ---------------- 写回笔记 ---------------- */

function sameImageSrc(a: string, b: string) {
  if (a === b) return true;
  return decodeSafe(a) === decodeSafe(b);
}

/**
 * 把替换结果写回当前笔记。
 * 富文本改图片节点（随后自动落盘）；源码模式只在图片语法里换；都不在时兜底改 Markdown。
 */
export function applyRemoteImageMappings(mapping: RemoteImageMapping[]): number {
  if (!mapping.length) return 0;

  const rich = getActiveRichEditor();
  if (rich) {
    const expanded = mapping.flatMap((item) => [item, { from: decodeSafe(item.from), to: item.to }]);
    // richReplaceImageSrcs 内部还会按 decodeURI 再比对一次，这里去重交给它处理
    const changed = richReplaceImageSrcs(expanded.filter((item) => item.from !== item.to));
    if (changed) return changed;
  }

  const view = getActiveView();
  if (view) {
    const text = view.state.doc.toString();
    const map = new Map<string, string>();
    for (const item of mapping) map.set(item.from, item.to);
    const changes = imageMatches(text)
      .filter((match) => map.has(match.url))
      .map((match) => ({ from: match.start, to: match.end, insert: String(map.get(match.url)) }))
      .sort((a, b) => b.from - a.from);
    if (changes.length) {
      view.dispatch({ changes });
      return changes.length;
    }
  }

  // 编辑器没挂载 / 没接住时改当前笔记的 Markdown，至少下次打开是对的
  const state = useApp.getState();
  const current = state.current;
  if (!current) return 0;
  const next = replaceImageUrlsInMarkdown(current.content, mapping);
  if (next === current.content) return 0;
  state.updateContent(current.id, next);
  return 1;
}

/** 给弹窗显示用：网址去掉协议，太长时截断 */
export function shortRemoteLabel(src: string) {
  const label = String(src || '').replace(/^https?:\/\//i, '');
  return label.length > 56 ? `${label.slice(0, 53)}…` : label;
}

export { sameImageSrc };
