import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { desktop } from '../lib/desktop';
import { log } from '../lib/log';
import { t } from '../lib/i18n';
import { ResetAppDialog } from './ResetAppDialog';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  /** 重置不可撤销，先确认一次，避免在崩溃页上误点 */
  confirmReset: boolean;
}

/**
 * 渲染层最后一道保险：React 组件抛错时，默认会整棵树卸载，用户看到的就是白屏。
 * 这里换成一张能自救的错误页——重新加载、重置应用、打开日志目录。
 * 注意它只能接住渲染 / 生命周期错误；脚本没加载起来的情况由 index.html 的启动兜底负责，
 * 初始化卡住 / 报错的情况由 App 启动页的恢复界面负责。
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, confirmReset: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const where = (info.componentStack || '').replace(/\s+/g, ' ').slice(0, 600);
    log('app', 'error', `界面崩溃：${error.message}${where ? ` · ${where}` : ''}`);
  }

  render() {
    const { error, confirmReset } = this.state;
    if (!error) return this.props.children;
    const bridge = desktop();
    return (
      <div className="crash-screen">
        <div className="crash-card">
          <div className="crash-mark">{t('萤')}</div>
          <h1>{t('界面遇到了问题')}</h1>
          <p>
            {t('笔记都保存在「设置 → 常规 → 笔记存储位置」显示的普通 Markdown 文件里，没有丢失。可以先重新加载；如果反复出现，重置本机配置通常就能恢复。')}
          </p>
          <pre className="crash-detail">{error.message || String(error)}</pre>
          <div className="crash-actions">
            <button type="button" className="crash-primary" onClick={() => location.reload()}>
              {t('重新加载')}
            </button>
            <button type="button" onClick={() => this.setState({ confirmReset: true })}>
              {t('重置应用')}
            </button>
            {bridge?.openLogFolder && (
              <button type="button" onClick={() => void bridge.openLogFolder?.()}>
                {t('打开日志目录')}
              </button>
            )}
          </div>
          <p className="crash-hint">{t('重置只清空同步连接、密码与偏好，不会删除笔记；重置后重新连接 Git 仓库即可。')}</p>
        </div>

        <ResetAppDialog open={confirmReset} onClose={() => this.setState({ confirmReset: false })} />
      </div>
    );
  }
}
