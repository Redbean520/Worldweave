import type {ReactNode} from 'react';

export function DesktopFrame({title, actions, navigation, hidden, children}: {
  title: string;
  actions?: ReactNode;
  navigation?: ReactNode;
  hidden?: boolean;
  children: ReactNode;
}) {
  return <div className="ui-desktop" hidden={hidden}>
    <header className="ui-topbar">
      <span className="ui-brand-mark" aria-hidden="true">✦</span>
      <span className="ui-brand">Worldweave</span>
      <span className="ui-topbar-title">{title}</span>
      {actions && <div className="ui-topbar-actions">{actions}</div>}
    </header>
    <div className={`ui-workspace${navigation ? ' ui-workspace-with-nav' : ''}`}>
      {navigation && <nav className="ui-navigation" aria-label="页面章节">{navigation}</nav>}
      <main className="ui-content" tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
