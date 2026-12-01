/**
 * 本地图片文字识别（OCR）。
 *
 * 为什么放在主进程：打包后的页面用 file:// 加载，渲染层既 fetch 不到本地的
 * 语言模型，也跑不稳 wasm；Node 环境里 tesseract.js 才能直接用 worker_threads。
 *
 * 语言模型从哪来：
 * 1. 打包时放进 resources/tessdata 的模型优先（scripts/prepare-ocr.mjs 下载）；
 * 2. 没打包模型时，第一次识别自动下载到 userData/ocr-tessdata，之后离线可用。
 *    这样安装包不用背着十几 MB 的语言包，用户也不用自己去配。
 *
 * 识别结果不在这里落盘——主进程只把文字回给渲染层，由 src/lib/mediaOcr.ts
 * 写进 .glimnote/ocr/，这样识别文字会跟着 Git 同步到其它设备。
 */
const path = require('node:path');
const fsp = require('node:fs/promises');
const os = require('node:os');

const ALLOWED_LANGS = new Set(['chi_sim+eng', 'chi_sim', 'chi_tra+eng', 'chi_tra', 'eng']);
const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
const MODEL_BASE = 'https://tessdata.projectnaptha.com/4.0.0';

/** 默认语言需要这两个语言包 */
const LANG_FILES = ['chi_sim', 'eng'];

const hasModel = (files, lang) =>
  files.has(`${lang}.traineddata`) || files.has(`${lang}.traineddata.gz`);

function registerOcr(ipcMain, { app, log = () => {}, net }) {
  /** 一个语言一个常驻 worker，识别完不销毁，下一次直接用 */
  const workers = new Map();
  /** 串行执行：同时识别多张图会把 CPU 打满，也让进度事件互相覆盖 */
  let queue = Promise.resolve();
  let downloading = null;

  const cacheDir = () => path.join(app.getPath('userData'), 'ocr-tessdata');

  const bundledDirs = () => {
    if (app.isPackaged) return [path.join(process.resourcesPath, 'tessdata')];
    return [
      path.join(app.getAppPath(), 'resources', 'tessdata'),
      path.join(__dirname, '..', 'resources', 'tessdata'),
    ];
  };

  const readDir = async (dir) => {
    try {
      return new Set(await fsp.readdir(dir));
    } catch {
      return new Set();
    }
  };

  const findBundledModels = async () => {
    for (const dir of bundledDirs()) {
      const files = await readDir(dir);
      if (LANG_FILES.every((lang) => hasModel(files, lang))) return dir;
    }
    return null;
  };

  const findCachedModels = async () => {
    const dir = cacheDir();
    const files = await readDir(dir);
    return LANG_FILES.every((lang) => hasModel(files, lang)) ? dir : null;
  };

  const runtimeAvailable = () => {
    try {
      require.resolve('tesseract.js');
      return true;
    } catch {
      return false;
    }
  };

  const availability = async () => {
    const runtime = runtimeAvailable();
    if (!runtime) {
      return {
        desktop: true,
        ready: false,
        models: false,
        runtime: false,
        message: '识别组件未安装：在项目里执行 npm install tesseract.js 后重新打包',
      };
    }
    const models = Boolean((await findBundledModels()) || (await findCachedModels()));
    return {
      desktop: true,
      ready: true,
      models,
      runtime: true,
      ...(models ? {} : { message: '首次识别会自动下载语言模型（约 12 MB），之后可离线使用' }),
    };
  };

  /** 下载缺的语言包到 userData；已有打包模型时直接用打包的 */
  const ensureModels = async (onProgress) => {
    const bundled = await findBundledModels();
    if (bundled) return bundled;
    const cached = await findCachedModels();
    if (cached) return cached;
    if (downloading) return downloading;

    downloading = (async () => {
      const dir = cacheDir();
      await fsp.mkdir(dir, { recursive: true });
      const fetchImpl = net && typeof net.fetch === 'function' ? net.fetch.bind(net) : fetch;
      for (let i = 0; i < LANG_FILES.length; i += 1) {
        const lang = LANG_FILES[i];
        const file = path.join(dir, `${lang}.traineddata.gz`);
        const exists = await fsp.stat(file).then((s) => s.size > 1024).catch(() => false);
        if (exists) continue;
        onProgress?.(`下载语言模型 ${lang}`, i / LANG_FILES.length);
        const res = await fetchImpl(`${MODEL_BASE}/${lang}.traineddata.gz`);
        if (!res.ok) throw new Error(`下载 ${lang} 语言包失败（HTTP ${res.status}）`);
        const buffer = Buffer.from(await res.arrayBuffer());
        if (buffer.length < 1024) throw new Error(`下载 ${lang} 语言包失败（文件不完整）`);
        await fsp.writeFile(`${file}.part`, buffer);
        await fsp.rename(`${file}.part`, file);
        log('info', `已下载 OCR 语言包 ${lang}（${Math.round(buffer.length / 1024 / 1024)} MB）`);
      }
      return dir;
    })();

    try {
      return await downloading;
    } catch (error) {
      log('error', `下载 OCR 语言包失败：${error?.message || error}`);
      throw new Error('语言模型下载失败，请联网后重试，或运行 npm run prepare:ocr 预置模型');
    } finally {
      downloading = null;
    }
  };

  const extensionOf = (value) => {
    const clean = String(value || '').split(/[?#]/)[0];
    const match = /\.([A-Za-z0-9]{1,8})$/.exec(clean);
    return match ? `.${match[1].toLowerCase()}` : '.img';
  };

  /** 云端图片先落到系统临时目录，识别完立即删除 */
  const materialize = async (payload, fetchImpl) => {
    if (payload.abs && typeof payload.abs === 'string') {
      const stat = await fsp.stat(payload.abs);
      if (!stat.isFile()) throw new Error('图片文件不存在');
      return { file: payload.abs, temp: false };
    }
    if (!payload.url || typeof payload.url !== 'string') throw new Error('没有可识别的图片');
    const res = await fetchImpl(payload.url, { method: 'GET' });
    if (!res.ok) throw new Error(`下载图片失败（HTTP ${res.status}）`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > MAX_IMAGE_BYTES) throw new Error('图片太大，暂不支持识别');
    const file = path.join(
      os.tmpdir(),
      `glimnote-ocr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extensionOf(payload.url)}`,
    );
    await fsp.writeFile(file, buffer);
    return { file, temp: true };
  };

  const getWorker = async (lang, dir, onProgress) => {
    const existing = workers.get(lang);
    if (existing) {
      existing.onProgress = onProgress;
      return existing.worker;
    }
    const { createWorker } = require('tesseract.js');
    const cachePath = path.join(app.getPath('userData'), 'ocr-cache');
    await fsp.mkdir(cachePath, { recursive: true }).catch(() => {});
    const entry = { worker: null, onProgress };
    entry.worker = await createWorker(lang, 1, {
      langPath: dir,
      cachePath,
      gzip: true,
      logger: (message) => {
        try {
          entry.onProgress?.(message);
        } catch {
          /* 渲染层已经关掉页面 */
        }
      },
      errorHandler: (error) => log('error', `OCR worker: ${error?.message || error}`),
    });
    workers.set(lang, entry);
    return entry.worker;
  };

  const dropWorker = async (lang) => {
    const entry = workers.get(lang);
    if (!entry) return;
    workers.delete(lang);
    try {
      await entry.worker?.terminate();
    } catch {
      /* 已经退出 */
    }
  };

  const recognize = async (event, payload) => {
    const id = typeof payload?.id === 'string' ? payload.id : '';
    const rel = typeof payload?.rel === 'string' ? payload.rel : '';
    const lang = ALLOWED_LANGS.has(payload?.lang) ? payload.lang : 'chi_sim+eng';
    const send = (status, progress) => {
      if (!id || event.sender.isDestroyed()) return;
      event.sender.send('ocr:progress', { id, status, progress });
    };

    if (!rel) return { ok: false, text: '', error: '缺少素材路径' };
    const info = await availability();
    if (!info.runtime) return { ok: false, text: '', error: info.message };

    let file = null;
    let temp = false;
    send('准备图片', 0);
    try {
      const fetchImpl = net && typeof net.fetch === 'function' ? net.fetch.bind(net) : fetch;
      const material = await materialize(payload || {}, fetchImpl);
      file = material.file;
      temp = material.temp;
      const dir = await ensureModels((status, progress) => send(status, progress));
      const worker = await getWorker(lang, dir, (message) => {
        const status = message?.status || '识别中';
        const progress = typeof message?.progress === 'number' ? message.progress : 0;
        send(status, progress);
      });
      send('开始识别', 0);
      const result = await worker.recognize(file);
      const text = String(result?.data?.text || '').replace(/\r\n/g, '\n').trim();
      log('info', `OCR ${rel}：${text.length} 字（${lang}）`);
      return { ok: true, text, lang };
    } catch (error) {
      const message = error?.message || String(error);
      log('error', `OCR 失败 ${rel}：${message}`);
      // worker 出错后状态不可信，下次重新创建
      await dropWorker(lang);
      return { ok: false, text: '', error: message };
    } finally {
      if (temp && file) await fsp.unlink(file).catch(() => {});
    }
  };

  ipcMain.handle('ocr:info', () => availability());
  ipcMain.handle('ocr:recognize', (event, payload) => {
    // 排队执行，避免多张图同时抢 CPU
    const task = queue.then(() => recognize(event, payload));
    queue = task.catch(() => {});
    return task;
  });

  app.on('before-quit', () => {
    for (const lang of [...workers.keys()]) void dropWorker(lang);
  });

  log('info', 'OCR 接口已注册');
}

module.exports = { registerOcr };
