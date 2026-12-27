import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { desktop } from '../lib/desktop';
import { t } from '../lib/i18n';

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * 「重置应用」前的确认弹窗：崩溃页、启动恢复页共用同一套文案与流程。
 * 重置不可撤销，先确认一次，避免在故障页上误点；确认后到应用真正重启之前按钮锁住，防止连点。
 */
export function ResetAppDialog({ open, onClose }: Props) {
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  useEffect(() => {
    if (open) {
      setResetting(false);
      setResetError('');
    }
  }, [open]);

  if (!open) return null;

  const close = () => {
    if (resetting) return;
    onClose();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    setResetError('');
    const bridge = desktop();
    try {
      if (bridge?.resetApp) {
        const ok = await bridge.resetApp('reset-dialog');
        // 主进程写不进重置标记时会返回 false，别让用户对着「正在重置…」干等
        if (ok === false) {
          setResetting(false);
          setResetError(t('没能写入重置标记。可以打开日志目录查看原因，或先重新加载再试。'));
        }
        return;
      }
      // 网页版：只清界面设置，不动 IndexedDB 里的笔记
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('glimnote.')) localStorage.removeItem(key);
      }
    } catch {
      setResetting(false);
      setResetError(t('重置失败，可以打开日志目录查看原因，或先重新加载再试。'));
      return;
    }
    location.reload();
  };

  return (
    <div className="crash-confirm-backdrop" onKeyDown={handleKeyDown}>
      <div
        className="crash-confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-confirm-title"
        aria-describedby="reset-confirm-desc"
      >
        <h2 id="reset-confirm-title">{t('确定要重置应用吗？')}</h2>
        <p id="reset-confirm-desc">
          {t('会清空本机的同步连接、密码与偏好设置，然后重启应用。笔记文件不会被删除，但这一步无法撤销，重置后需要重新连接 Git 仓库。')}
        </p>
        {resetError && <p className="crash-confirm-error">{resetError}</p>}
        <div className="crash-actions">
          <button type="button" autoFocus disabled={resetting} onClick={close}>
            {t('取消')}
          </button>
          <button type="button" className="crash-danger" disabled={resetting} onClick={handleReset}>
            {resetting ? t('正在重置…') : t('确认重置并重启')}
          </button>
        </div>
      </div>
    </div>
  );
}
