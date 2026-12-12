import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CloudDownload, ImageOff, X } from 'lucide-react';
import { useT } from '../lib/i18n';
import { CategorySelect } from './CategorySelect';
import { GroupSelect } from './GroupSelect';

interface Props {
  /** 本页待转存的外链图片数量 */
  count: number;
  /** 其中飞书临时链接已经过期、转存必然失败的数量 */
  expiredFeishu?: number;
  onClose: () => void;
  /** categoryId 为 null 表示不归类；groupId 为 null 表示不加入图组 */
  onStart: (categoryId: string | null, groupId: string | null) => void;
}

/**
 * 批量转存外链图片前的确认弹窗：先把数量说清楚，再让用户顺手选个分类，
 * 转存完就能直接在素材库里按分类找到，不用事后再翻一遍。
 */
export function RemoteTransferDialog({ count, expiredFeishu = 0, onClose, onStart }: Props) {
  const t = useT();
  const [categoryId, setCategoryId] = useState('');
  const [groupId, setGroupId] = useState('');
  /** 没有外链图片时只说明情况，不给上传入口，避免用户以为点了会传点什么 */
  const empty = count === 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="overlay asset-upload-overlay">
      <div
        className="modal asset-upload-modal remote-transfer-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="remote-transfer-title"
      >
        <button
          className="qiniu-close"
          onClick={onClose}
          aria-label={t('关闭')}
          title={t('关闭')}
        >
          <X size={15} />
        </button>

        <div className="modal-head remote-transfer-head">
          <div className="remote-transfer-heading">
            <span className={`remote-transfer-icon${empty ? ' is-empty' : ''}`} aria-hidden="true">
              {empty ? <ImageOff size={19} /> : <CloudDownload size={19} />}
            </span>
            <div>
              <div className="modal-title" id="remote-transfer-title">
                {empty ? t('本页没有外链图片') : t('转存外链图片到七牛云')}
              </div>
              <div className="modal-desc">
                {empty
                  ? t('这段笔记里没有需要转存的第三方图片，不用上传。')
                  : t('逐张下载后上传到七牛云，笔记里的链接会自动替换。')}
              </div>
            </div>
          </div>
        </div>

        <div className="remote-transfer-body">
          {empty ? (
            <div className="remote-transfer-empty">
              <ImageOff size={26} aria-hidden="true" />
              <strong>{t('没有检测到需要转存的第三方图片')}</strong>
              <em>{t('如果刚粘贴了外链图片，等图片加载出来再试一次。')}</em>
            </div>
          ) : (
            <>
              {expiredFeishu > 0 && (
                <div className="remote-transfer-expired">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>
                    <strong>{t('其中 {n} 张飞书临时图片已过期', { n: expiredFeishu })}</strong>
                    <em>
                      {t(
                        '飞书这类链接通常 1 小时后失效，直接转存会失败。请回到飞书重新复制图片，或先把图片另存到本地再插入。',
                      )}
                    </em>
                  </span>
                </div>
              )}
              <div className="remote-transfer-summary">
                <div className="remote-transfer-count">
                  <b>{count}</b>
                  <span>{t('张外链图片待转存')}</span>
                </div>
                <em>{t('逐张下载后上传，失败的单张保留原链接。')}</em>
              </div>
              <div className="remote-transfer-fields">
                <CategorySelect value={categoryId} onChange={setCategoryId} />
                <GroupSelect value={groupId} onChange={setGroupId} />
              </div>
            </>
          )}
        </div>

        <div className="modal-foot">
          {empty ? (
            <button className="btn btn-primary" onClick={onClose}>
              {t('知道了')}
            </button>
          ) : (
            <>
              <button className="btn btn-ghost" onClick={onClose}>
                {t('取消')}
              </button>
              <button
                className="btn btn-primary"
                onClick={() => onStart(categoryId || null, groupId || null)}
              >
                <CloudDownload size={14} />
                {t('确认转存 {n} 张', { n: count })}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
