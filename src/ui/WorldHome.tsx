import type {Ref} from 'react';
import type {PlanetCatalogEntry} from '../map/workspace/planetCatalog';
import {Button, Notice} from './controls';
import './world-home.css';

export function WorldHome({worlds, loading, error, disabled, createButton, onCreate, onLibrary, onOpen, onRetry}: {
  worlds: PlanetCatalogEntry[];
  loading: boolean;
  error: boolean;
  disabled: boolean;
  createButton: Ref<HTMLButtonElement>;
  onCreate: () => void;
  onLibrary: () => void;
  onOpen: (key: string) => void;
  onRetry: () => void;
}) {
  return <div className="ui-world-home">
    <div className="ui-world-head">
      <h1>我的世界</h1>
      <div className="ui-actions">
        <Button disabled={disabled} onClick={onLibrary}>星球地图与绘图草稿</Button>
        <Button ref={createButton} disabled={disabled} kind="primary" onClick={onCreate}>创建世界</Button>
      </div>
    </div>
    {worlds.length > 0 ? <ul className="ui-world-grid">
      {worlds.map(world => <li key={world.key}>
        <button type="button" className="ui-world-card" disabled={disabled} onClick={() => onOpen(world.key)} aria-label={`打开地图：${world.name}`}>
          <span className="ui-world-thumbnail" aria-hidden="true">{world.thumb ? <img src={world.thumb} alt="" loading="lazy"/> : <span>✦</span>}</span>
          <span className="ui-world-text"><strong>{world.name}</strong>
            {world.summary && <small>{world.summary}</small>}
            {world.updated > 0 && <small>{formatDate(world.updated)}</small>}
          </span>
          <span className="ui-world-open" aria-hidden="true">打开地图 →</span>
        </button>
      </li>)}
    </ul> : error ? <div className="ui-world-state">
      <Notice tone="error" title="无法读取世界列表">可以重试，或直接打开星球地图工作区。</Notice>
      <Button onClick={onRetry}>重试</Button>
    </div> : loading ? <Notice tone="loading" title="正在读取世界">正在加载本机保存的地图。</Notice> :
      <div className="ui-world-empty">
        <div className="ui-world-orbit" aria-hidden="true"><span>✦</span></div>
        <h2>还没有保存的世界</h2>
        <p>生成、导入或手绘的自然地图保存后，会显示在这里。</p>
      </div>}
  </div>;
}

const date = new Intl.DateTimeFormat('zh-CN', {dateStyle:'medium'});
function formatDate(value: number) {
  const updated = new Date(value);
  return Number.isFinite(updated.getTime()) ? date.format(updated) : '';
}
