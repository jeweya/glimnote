import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { useApp, type Toast } from '../store/app';
import { cn } from '../lib/utils';
import { useT } from '../lib/i18n';

/** 警告和错误走顶部横幅，其它留在右下角，两类提示互不挤占 */
function isAlert(t: Toast) {
  return t.kind === 'warn' || t.kind === 'error';
}

function ToastCard({ toast: t, alert }: { toast: Toast; alert: boolean }) {
  const tr = useT();
  const dismiss = useApp((s) => s.dismissToast);
  const pause = useApp((s) => s.pauseToast);
  const resume = useApp((s) => s.resumeToast);
  // 鼠标停在提示上时连倒计时一起暂停，方便看清较长的失败原因
  const [paused, setPaused] = useState(false);

  return (
    <div
      className={cn('toast', t.kind, alert && 'toast-alert', paused && 'paused')}
      role={alert ? 'alert' : 'status'}
      onMouseEnter={() => {
        setPaused(true);
        pause(t.id);
      }}
      onMouseLeave={() => {
        setPaused(false);
        resume(t.id);
      }}
    >
      {t.busy ? (
        <Loader2 size={16} className="spin" style={{ color: 'var(--text-3)' }} />
      ) : t.kind === 'success' ? (
        <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
      ) : t.kind === 'warn' || t.kind === 'error' ? (
        <AlertTriangle size={16} style={{ color: t.kind === 'error' ? 'var(--danger)' : 'var(--warning)' }} />
      ) : (
        <Info size={16} style={{ color: 'var(--info)' }} />
      )}
      <span className="t-text">{t.text}</span>
      {t.action && (
        <button
          className="t-action"
          onClick={() => {
            t.action?.run();
            dismiss(t.id);
          }}
        >
          {t.action.label}
        </button>
      )}
      {t.alt && (
        <button
          className="t-action t-alt"
          onClick={() => {
            t.alt?.run();
            dismiss(t.id);
          }}
        >
          {t.alt.label}
        </button>
      )}
      <button className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => dismiss(t.id)} title={tr('关闭')}>
        <X size={14} />
      </button>
      {/* 进度条走完提示就消失；悬停时暂停，和倒计时保持一致 */}
      <span className="t-progress" style={{ animationDuration: `${t.duration}ms` }} aria-hidden="true" />
    </div>
  );
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  if (!toasts.length) return null;

  const alerts = toasts.filter(isAlert);
  const calm = toasts.filter((t) => !isAlert(t));

  return (
    <>
      {alerts.length > 0 && (
        <div className="toasts toasts-top">
          {alerts.map((t) => (
            <ToastCard key={t.id} toast={t} alert />
          ))}
        </div>
      )}
      {calm.length > 0 && (
        <div className="toasts toasts-bottom">
          {calm.map((t) => (
            <ToastCard key={t.id} toast={t} alert={false} />
          ))}
        </div>
      )}
    </>
  );
}
