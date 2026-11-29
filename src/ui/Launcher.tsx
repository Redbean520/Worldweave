import {useLayoutEffect, useRef, type ReactNode} from 'react';
import {product} from '../app/product';
import {Button} from './controls';
import type {MenuPreferences} from '../app/preferences';
import './launcher.css';

export type MenuPage = 'title' | 'menu' | 'start' | 'worlds' | 'settings' | 'credits' | 'sources' | 'legacy' | 'components';

export function Launcher({page, preferences, hidden, onBack, children}: {
  page: MenuPage; preferences: MenuPreferences; hidden: boolean; onBack: () => void; children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const cinematic = page === 'title' || page === 'menu';
  useLayoutEffect(() => {
    if (!hidden && page !== 'sources') heading.current?.focus({preventScroll:true});
  }, [page, hidden]);

  return <div className={`ww-launcher ui-theme-dark${cinematic ? ' ww-cinematic' : ''}`} hidden={hidden}
    data-relief={preferences.showRelief} data-motion={preferences.reduceMotion ? 'reduced' : 'system'}
    data-contrast={preferences.highContrast ? 'high' : 'standard'}>
    <div className="ww-relief" aria-hidden="true"/>
    <header className="ww-mast">
      <div className="ww-brand"><span className="ww-compass" aria-hidden="true">✧</span><span>{product.name}</span></div>
      {page !== 'title' && page !== 'menu' && <Button kind="quiet" aria-label="返回" onClick={onBack}>← 返回</Button>}
    </header>
    <main className={cinematic ? 'ww-hero' : 'ww-inner'}>
      {cinematic && <div className="ww-title-block">
        <h1 ref={heading} tabIndex={-1} className="ww-wordmark">{product.title}</h1>
        <div className="ww-title-cn">{product.chinese}</div>
        {page === 'title' && <div className="ww-slogans"><p>{product.slogan}</p><p lang="en">{product.englishSlogan}</p></div>}
      </div>}
      {!cinematic && page !== 'sources' && <h1 ref={heading} tabIndex={-1} className="ww-page-title">{pageTitles[page]}</h1>}
      {children}
    </main>
    <footer className="ww-footer"><span>v{product.version}</span>{page !== 'title' && page !== 'menu' && <span>Esc 返回</span>}</footer>
  </div>;
}

const pageTitles = {
  start:'开始游戏', worlds:'世界管理', settings:'设置', credits:'制作信息', legacy:'旧版工作区', components:'组件样例',
};

export function MainMenu({onContinue, onNavigate, onExit, recent}: {
  onContinue: () => void; onNavigate: (page: MenuPage) => void; onExit: () => void; recent: string;
}) {
  const actions = [
    ['开始游戏', () => onNavigate('start')], ['世界管理', () => onNavigate('worlds')],
    ['设置', () => onNavigate('settings')], ['制作信息', () => onNavigate('credits')], ['退出游戏', onExit],
  ] as const;

  return <nav className="ww-menu" aria-label="主菜单">
    <Button kind="primary" className="ww-menu-item ww-menu-continue" aria-describedby="ww-recent" onClick={onContinue}>
      <span>继续游戏</span><span aria-hidden="true">↗</span>
    </Button>
    <span id="ww-recent" className="ww-recent">{recent}</span>
    {actions.map(([label, action]) => <Button key={label} kind="quiet" className="ww-menu-item" onClick={action}>
      <span>{label}</span><span aria-hidden="true">›</span>
    </Button>)}
  </nav>;
}
