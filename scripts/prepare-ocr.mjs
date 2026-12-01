#!/usr/bin/env node
/**
 * 预置本地 OCR 语言模型（可选）。
 *
 * 不跑这个脚本也能用：第一次识别时主进程会把语言包下载到用户目录。
 * 跑过之后模型会放进 resources/tessdata，打包时随安装包一起分发，首次识别不需要联网。
 *
 * 用法：npm run prepare:ocr
 */
import { createWriteStream } from 'node:fs';
import { mkdir, stat, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'resources', 'tessdata');
const BASE = 'https://tessdata.projectnaptha.com/4.0.0';
const LANGS = ['chi_sim', 'eng'];

async function existingSize(file) {
  try {
    return (await stat(file)).size;
  } catch {
    return 0;
  }
}

async function download(lang) {
  const target = join(outDir, `${lang}.traineddata.gz`);
  if ((await existingSize(target)) > 1024) {
    console.log(`✓ ${lang} 已存在，跳过`);
    return;
  }
  const url = `${BASE}/${lang}.traineddata.gz`;
  console.log(`↓ ${lang}.traineddata.gz`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length') || 0);
  let seen = 0;
  const counter = new Transform({
    transform(chunk, _enc, cb) {
      seen += chunk.length;
      if (total) {
        const pct = Math.round((seen / total) * 100);
        process.stdout.write(`\r  ${lang} ${pct}%   `);
      }
      cb(null, chunk);
    },
  });
  const part = `${target}.part`;
  await pipeline(Readable.fromWeb(res.body), counter, createWriteStream(part));
  process.stdout.write('\n');
  if ((await existingSize(part)) < 1024) {
    await unlink(part).catch(() => {});
    throw new Error('下载的文件不完整');
  }
  await rename(part, target);
  console.log(`✓ ${lang} 完成（${(seen / 1024 / 1024).toFixed(1)} MB）`);
}

await mkdir(outDir, { recursive: true });
for (const lang of LANGS) {
  await download(lang);
}
console.log(`\n模型已放在 ${outDir}，打包时会随安装包分发。`);
