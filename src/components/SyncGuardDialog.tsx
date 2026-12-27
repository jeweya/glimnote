import { useEffect } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, ShieldAlert, ShieldCheck, Upload } from 'lucide-react';
import { useT } from '../lib/i18n';
import { useApp } from '../store/app';

const statChip: CSSProperties = {
  padding: '2px 8px',
  borderRadius: 999,
  border: '1px solid var(--line)',
  background: 'var(--surface-2)',
  color: 'var(--text-2)',
  fontSize: 12,
};

const detailBox: CSSProperties = {
  marginTop: 10,
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid var(--line)',
  background: 'var(--surface-2)',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 12.5,
};

/**
 * 提交前风控确认弹窗（LARGE_CHANGE）。
 *
 * 同步在 commitAll 之前发现本次改动异常（映射表丢记录 / 多出「未命名」猜测 /
 * 重要配置文件被删或损坏 / 一次删掉大量笔记 / 大量文件被改动）时，不会提交也不会
 * 推送，而是把摘要放在 store.changeGuard 里由这里列出来：
 * - 「暂不上传（推荐）」：关闭弹窗、暂停自动同步，改动留在本地，等用户手动同步再检查；
 * - 「仍然提交并上传」：带上用户刚确认过的改动指纹再同步一次，内容又变了会重新弹窗。
 * 和设置类弹窗一样，只认 Esc 与按钮，不点遮罩关闭，避免误关后自动同步又把异常改动传上去。
 */
export function SyncGuardDialog() {
  const tr = useT();
  const report = useApp((s) => s.changeGuard);
  const syncing = useApp((s) => s.syncState === 'syncing');
  const confirm = useApp((s) => s.confirmChangeGuard);
  const dismiss = useApp((s) => s.dismissChangeGuard);
  const open = Boolean(report);
  const busy = open && syncing;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      e.stopPropagation();
      e.preventDefault();
      dismiss();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, busy, dismiss]);

  if (!report) return null;
  const changed = report.added + report.modified + report.deleted;

  return createPortal(
    <div className="overlay overlay-confirm">
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        style={{ width: 540 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <ShieldAlert size={16} style={{ color: 'var(--warning)' }} />
              {tr('这次改动看起来不太寻常，先确认再上传')}
            </div>
            <div className="modal-desc">
              {tr(
                '同步前检查发现，本次要提交的内容可能会覆盖云端仓库里正常的笔记或配置。为了避免线上数据再次被覆盖，已暂停上传，请先核对下面的摘要。',
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              <span style={statChip}>{tr('共 {n} 个文件改动', { n: changed })}</span>
              <span style={statChip}>{tr('修改 {n}', { n: report.modified })}</span>
              <span style={statChip}>{tr('删除 {n}', { n: report.deleted })}</span>
              <span style={statChip}>{tr('新增 {n}', { n: report.added })}</span>
            </div>
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {report.reasons.map((reason, i) => (
                <div
                  key={`reason-${i}`}
                  style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 13, lineHeight: 1.5 }}
                >
                  <AlertTriangle size={13} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 3 }} />
                  <span>{reason}</span>
                </div>
              ))}
            </div>
            {report.details.length > 0 && (
              <div style={detailBox}>
                {report.details.map((d) => (
                  <div key={d.path}>
                    <code style={{ fontSize: 11.5, opacity: 0.75 }}>{d.path}</code>
                    <div style={{ marginTop: 2 }}>{d.summary}</div>
                  </div>
                ))}
              </div>
            )}
            <div className="modal-desc" style={{ marginTop: 10 }}>
              {tr(
                '「暂不上传」会保留本地改动并暂停自动同步，等你改完后再手动同步；「仍然提交并上传」会把上面的改动直接推送到云端，其他设备随后也会同步到这些变化。',
              )}
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn btn-secondary" onClick={() => void confirm()} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
            {busy ? tr('正在提交并上传…') : tr('仍然提交并上传')}
          </button>
          <button className="btn btn-primary" onClick={dismiss} disabled={busy}>
            <ShieldCheck size={14} />
            {tr('暂不上传（推荐）')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
