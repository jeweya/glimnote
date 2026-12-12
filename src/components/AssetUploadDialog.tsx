import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloudUpload, FileText, Loader2, X } from 'lucide-react';
import { ROOT, pathSize } from '../lib/storage';
import { loadAssetUrl } from '../lib/rich/assetUrls';
import { useApp } from '../store/app';
import { useT } from '../lib/i18n';
import {
  ASSETS_CHANGED_EVENT,
  assetDisplayName,
  deleteLocalAsset,
  formatAssetSize,
  isImageAsset,
  markAssetUploaded,
  replaceAssetReferences,
  uploadLocalAsset,
} from '../lib/assetLibrary';
import { appendMediaGroupMembers, updateAssetMeta } from '../lib/assetIndex';
import { archiveOriginalToCache } from '../lib/mediaLibrary';
import {
  applyRemoteImageMappings,
  remoteImageName,
  shortRemoteLabel,
  uploadRemoteImage,
} from '../lib/remoteImages';
import { CategorySelect } from './CategorySelect';
import { GroupSelect } from './GroupSelect';

export interface AssetTarget {
  /** 仓库内的绝对路径（本地上传时必填） */
  abs?: string;
  rel?: string;
  name?: string;
  size?: number;
  image?: boolean;
  /** 第三方图片地址：右击外链图片「转存到七牛云」时使用 */
  remoteUrl?: string;
}

interface Props {
  target: AssetTarget;
  onClose: () => void;
  onUploaded?: (result: { url: string; deleted: boolean; remaining: number }) => void;
}

/**
 * 「上传到七牛云」的确认弹窗。
 *
 * 上传的目的是让 Git 仓库变轻：先把全仓库里的引用换成云端链接，确认没有
 * 残留引用后，把原图复制到本机缓存（.glimnote/local，不进 Git）再移出仓库。
 * 万一还有引用没替换成功或缓存写不进去，就保留本地文件，避免笔记裂图。
 */
export function AssetUploadDialog({ target, onClose, onUploaded }: Props) {
  const t = useT();
  const toast = useApp((s) => s.toast);
  const remote = Boolean(target.remoteUrl);
  const rel = target.rel ?? (target.abs ? target.abs.slice(ROOT.length + 1) : shortRemoteLabel(target.remoteUrl || ''));
  const name = target.name ?? (remote && target.remoteUrl ? remoteImageName(target.remoteUrl) : assetDisplayName(rel));
  const image = target.image ?? (remote || isImageAsset(rel));
  const [size, setSize] = useState(target.size ?? 0);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** 上传后归入的素材分类；空串表示不归类 */
  const [categoryId, setCategoryId] = useState('');
  /** 上传后追加到的已有图组；空串表示不加入 */
  const [groupId, setGroupId] = useState('');

  useEffect(() => {
    let alive = true;
    if (target.remoteUrl) {
      setPreview(target.remoteUrl);
      return () => {
        alive = false;
      };
    }
    if (!target.size && target.abs) {
      void pathSize(target.abs).then((r) => {
        if (alive) setSize(r.bytes);
      }).catch(() => {});
    }
    if (image && target.abs) {
      void loadAssetUrl(target.abs).then((url) => {
        if (alive) setPreview(url);
      });
    }
    return () => {
      alive = false;
    };
  }, [target.abs, target.remoteUrl, target.size, image]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      if (!busy) onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (remote && target.remoteUrl) {
        const url = await uploadRemoteImage(target.remoteUrl, {
          categoryId: categoryId || null,
          groupId: groupId || null,
        });
        const replaced = applyRemoteImageMappings([{ from: target.remoteUrl, to: url }]);
        if (replaced) toast(t('已转存到七牛云，笔记里的链接已替换'), 'success');
        else toast(t('图片已上传到七牛云，但笔记里没找到对应链接，请刷新后再试'), 'warn');
        // 素材库可能正开着：广播一次让「云端文件」立刻出现这张图
        window.dispatchEvent(new Event(ASSETS_CHANGED_EVENT));
        onUploaded?.({ url, deleted: false, remaining: 0 });
        onClose();
        return;
      }
      if (!target.abs) throw new Error('找不到要上传的文件');
      const abs = target.abs;
      const { url } = await uploadLocalAsset(abs);
      await markAssetUploaded(rel, url, size);
      // 选了分类就顺手归好；没选则保留素材原来的分类
      if (categoryId) await updateAssetMeta(rel, { categoryId });
      // 选了图组就追加到组尾；失败不影响上传本身
      if (groupId) await appendMediaGroupMembers(groupId, [rel]).catch(() => {});
      const result = await replaceAssetReferences(abs, url);
      let moved = false;
      let deleteError = '';
      // 引用全部换成云端地址后，原图留一份本机缓存，再从 Git 仓库移走
      if (result.remaining === 0) {
        const cached = await archiveOriginalToCache({ abs, rel });
        if (cached) {
          try {
            await deleteLocalAsset(abs);
            moved = true;
          } catch (err) {
            // 上传已经成功，仓库文件没删掉只是 Git 里多占一点空间，不能报成「上传失败」
            deleteError = err instanceof Error ? err.message : String(err);
            window.dispatchEvent(new Event(ASSETS_CHANGED_EVENT));
          }
        } else {
          window.dispatchEvent(new Event(ASSETS_CHANGED_EVENT));
        }
      } else {
        window.dispatchEvent(new Event(ASSETS_CHANGED_EVENT));
      }
      onUploaded?.({ url, deleted: moved, remaining: result.remaining });
      if (deleteError) {
        toast(t('已上传到七牛云，但仓库里的文件没删掉：{msg}', { msg: deleteError }), 'warn');
      } else if (result.remaining > 0) {
        toast(t('已上传到七牛云，但还有 {n} 处引用没能替换，本地文件已保留', { n: result.remaining }), 'warn');
      } else if (moved) {
        toast(t('已上传到七牛云，原图已移出 Git（本机缓存保留）'), 'success');
      } else {
        toast(t('已上传到七牛云，但缓存没写成，文件先留在仓库里'), 'warn');
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="overlay asset-upload-overlay">
      <div className="modal asset-upload-modal" role="dialog" aria-modal="true" aria-labelledby="asset-upload-title">
        <button className="qiniu-close" onClick={onClose} disabled={busy} aria-label={t('关闭')} title={t('关闭')}>
          <X size={15} />
        </button>

        <div className="modal-head">
          <div>
            <div className="modal-title" id="asset-upload-title">
              {t('上传到七牛云')}
            </div>
            <div className="modal-desc">
              {remote
                ? t('上传后，笔记里的外链图片会换成七牛云地址，不再依赖原网站。')
                : t('上传后，笔记里的引用会自动换成云端链接，原图移出 Git、留一份本机缓存。')}
            </div>
          </div>
        </div>

        <div className="asset-upload-body">
          <div className="asset-upload-file">
            {image ? (
              preview ? (
                <img className="asset-upload-thumb" src={preview} alt="" />
              ) : (
                <span className="asset-upload-thumb placeholder">
                  <CloudUpload size={20} strokeWidth={1.7} />
                </span>
              )
            ) : (
              <span className="asset-upload-thumb placeholder">
                <FileText size={20} strokeWidth={1.7} />
              </span>
            )}
            <div className="asset-upload-meta">
              <div className="asset-upload-name" title={rel}>
                {name}
              </div>
              <div className="asset-upload-sub" title={remote ? target.remoteUrl : rel}>
                {rel}
                {size > 0 && <span> · {formatAssetSize(size)}</span>}
              </div>
            </div>
          </div>

          <CategorySelect value={categoryId} onChange={setCategoryId} disabled={busy} />
          {image && <GroupSelect value={groupId} onChange={setGroupId} disabled={busy} />}

          <div className="asset-upload-note">
            {remote ? (
              <span>
                <strong>{t('图片会先下载，再上传到七牛云')}</strong>
                <em>{t('原网站以后删图或开启防盗链，也不影响这篇笔记；转存失败时会保留原来的链接。')}</em>
              </span>
            ) : (
              <span>
                <strong>{t('上传成功后会把原图移出 Git，让仓库变轻')}</strong>
                <em>{t('电脑上会留一份本机缓存，离线也能看；如果还有引用没换干净或缓存写不进去，会保留仓库里的原文件。')}</em>
              </span>
            )}
          </div>

          {error && <div className="qiniu-msg bad">{t('上传失败：{msg}', { msg: error })}</div>}
        </div>

        <div className="modal-foot">
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>
            {t('取消')}
          </button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <CloudUpload size={14} />}
            {busy ? t('正在上传…') : t('上传')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
