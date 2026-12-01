/**
 * 图片文字识别（OCR）。
 *
 * 识别本身跑在桌面端主进程里（electron/ocr.cjs）：打包后的页面用 file:// 加载，
 * 渲染层 fetch 不到本地的语言模型，wasm 也要在 Node 环境里才稳。这里只负责
 * 发起请求、把识别结果按「一张图一个文件」写进 .glimnote/ocr/，让文字跟着 Git
 * 同步到其它设备，换电脑也能搜到图里的字。
 *
 * 网页版没有主进程，识别按钮会给出「桌面版可用」的提示，不影响浏览与搜索已有文字。
 */
import { ROOT, listFiles, readText, removePath, writeText } from './storage';
import { desktop, type OcrProgress, type OcrResult } from './desktop';

export const OCR_DIR = `${ROOT}/.glimnote/ocr`;
/** 识别完成 / 删除识别结果后广播，素材库重新读取文字 */
export const MEDIA_OCR_EVENT = 'glimnote:media-ocr';

export interface OcrRecord {
  rel: string;
  text: string;
  lang: string;
  engine: string;
  at: string;
}

export interface OcrAvailability {
  /** 是否在桌面端（网页版不支持） */
  desktop: boolean;
  /** 识别组件与模型是否就绪 */
  ready: boolean;
  models: boolean;
  runtime: boolean;
  message?: string;
}

let records: Map<string, OcrRecord> | null = null;
let loading: Promise<Map<string, OcrRecord>> | null = null;

/** 文件名不能带路径分隔符：用「末尾片段 + 整条路径的短哈希」保证唯一 */
function fileNameOf(rel: string) {
  let h = 2166136261;
  for (let i = 0; i < rel.length; i += 1) {
    h ^= rel.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const base = rel.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-80) || 'asset';
  return `${base}-${(h >>> 0).toString(36)}.json`;
}

function fileOf(rel: string) {
  return `${OCR_DIR}/${fileNameOf(rel)}`;
}

function normalizeRecord(raw: unknown): OcrRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<OcrRecord>;
  if (typeof item.rel !== 'string' || !item.rel) return null;
  const text = typeof item.text === 'string' ? item.text : '';
  if (!text.trim()) return null;
  return {
    rel: item.rel,
    text,
    lang: typeof item.lang === 'string' ? item.lang : '',
    engine: typeof item.engine === 'string' ? item.engine : 'tesseract',
    at: typeof item.at === 'string' ? item.at : '',
  };
}

/** 读取全部识别结果（一张图一个小文件，通常只有几 KB） */
export async function loadOcrRecords(force = false): Promise<Map<string, OcrRecord>> {
  if (!force && records) return records;
  if (!force && loading) return loading;
  loading = (async () => {
    const map = new Map<string, OcrRecord>();
    const files = await listFiles(OCR_DIR);
    for (const abs of files) {
      if (!abs.endsWith('.json')) continue;
      try {
        const record = normalizeRecord(JSON.parse(await readText(abs)));
        if (record) map.set(record.rel, record);
      } catch {
        /* 坏掉的单文件跳过，不影响其它识别结果 */
      }
    }
    records = map;
    return map;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

export function cachedOcrText(rel: string): string {
  return records?.get(rel)?.text || '';
}

export function invalidateOcrCache() {
  records = null;
}

export interface RecognizeInput {
  rel: string;
  /** 本机文件绝对路径 */
  abs?: string;
  /** 只有云端副本时用公网地址，主进程负责下载 */
  url?: string;
  lang?: string;
  /** 调用方生成的 id，用来匹配主进程推送的进度 */
  id?: string;
}

/** 发起一次识别；成功后写 sidecar 并广播，返回值里带识别文字 */
export async function recognizeMedia(input: RecognizeInput): Promise<OcrRecord> {
  const bridge = desktop();
  if (!bridge?.ocrImage) {
    throw new Error('图片文字识别需要在桌面版使用');
  }
  const lang = input.lang || 'chi_sim+eng';
  const id = input.id || `ocr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const result: OcrResult = await bridge.ocrImage({
    id,
    rel: input.rel,
    abs: input.abs,
    url: input.url,
    lang,
  });
  if (!result?.ok) throw new Error(result?.error || '识别失败');
  const record: OcrRecord = {
    rel: input.rel,
    text: result.text || '',
    lang: result.lang || lang,
    engine: 'tesseract',
    at: new Date().toISOString(),
  };
  if (!record.text.trim()) throw new Error('没有识别到文字');
  await writeText(fileOf(input.rel), JSON.stringify(record));
  if (!records) records = new Map();
  records.set(input.rel, record);
  window.dispatchEvent(new Event(MEDIA_OCR_EVENT));
  return record;
}

/** 删除某张图的识别结果（重新识别前或用户主动清除） */
export async function deleteOcr(rel: string): Promise<void> {
  try {
    await removePath(fileOf(rel));
  } catch {
    /* 本来就没有 */
  }
  records?.delete(rel);
  window.dispatchEvent(new Event(MEDIA_OCR_EVENT));
}

export async function ocrAvailability(): Promise<OcrAvailability> {
  const bridge = desktop();
  if (!bridge?.ocrInfo) {
    return { desktop: false, ready: false, models: false, runtime: false, message: '网页版暂不支持图片文字识别' };
  }
  try {
    return await bridge.ocrInfo();
  } catch {
    return { desktop: true, ready: false, models: false, runtime: false, message: '识别组件不可用' };
  }
}

/** 订阅主进程的识别进度；网页版返回一个空的取消函数 */
export function onOcrProgress(cb: (progress: OcrProgress) => void): () => void {
  const bridge = desktop();
  if (!bridge?.onOcrProgress) return () => {};
  return bridge.onOcrProgress(cb);
}
