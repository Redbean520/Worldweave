import {useState, type FormEvent} from 'react';
import type {PlanetCatalogEntry} from '../map/workspace/planetCatalog';
import {Button, Dialog, Field, Notice, Panel} from './controls';
import './world-home.css';

const sources: Record<NonNullable<PlanetCatalogEntry['source']>, string> = {
  procedural:'自然生成', upload:'图片导入', blank:'空白手绘', package:'世界包导入', edited:'已编辑地形',
};
const date = new Intl.DateTimeFormat('zh-CN', {dateStyle:'medium', timeStyle:'short'});
const showTime = (value?: number) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 8.64e15 ? date.format(value) : '未记录';

type WorldOperation = 'rename' | 'delete' | 'export' | 'copy';

export function WorldHome({worlds, status, busy, error, onCreate, onLibrary, onImport, onOpen, onRetry, onAction}: {
  worlds: PlanetCatalogEntry[];
  status: 'loading' | 'ready' | 'error';
  busy: boolean;
  error?: string;
  onCreate: () => void; onLibrary: () => void; onImport: () => void; onOpen: (key: string) => void; onRetry: () => void;
  onAction: (kind: WorldOperation, world: PlanetCatalogEntry, name?: string) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<string>();
  const [dialog, setDialog] = useState<'rename' | 'delete'>();
  const [name, setName] = useState('');
  const world = worlds.find(entry => entry.key === selected) ?? worlds[0];

  async function confirm(event?: FormEvent) {
    event?.preventDefault();
    if (!world || !dialog || (dialog === 'rename' && !name.trim())) return;
    if (await onAction(dialog, world, name.trim())) setDialog(undefined);
  }

  return <div className="ww-library">
    <div className="ui-actions ww-library-actions">
      <Button kind="primary" disabled={busy} onClick={onCreate}>新建世界</Button>
      <Button disabled={busy} onClick={onImport}>导入世界包</Button>
      <Button kind="quiet" disabled={busy} onClick={onLibrary}>星球地图与绘图草稿</Button>
    </div>
    {status === 'loading' && !world && <Notice tone="loading" title="正在读取世界目录">请稍候。</Notice>}
    {status === 'error' && <div className="ww-library-state"><Notice tone="error" title="世界目录未能读取">请重试，或从本机导入世界包。</Notice><Button onClick={onRetry}>重试</Button></div>}
    {status === 'ready' && !world && <Notice tone="empty" title="还没有世界">创建一张自然地图，或导入已有的 .planet.zip 世界包。</Notice>}
    {world && <div className="ww-library-layout">
      <ul className="ww-world-list" aria-label="本机世界">
        {worlds.map(entry => <li key={entry.key}><Button kind="quiet" className="ww-world-row" aria-pressed={entry === world}
          disabled={busy} onClick={() => setSelected(entry.key)}>
          <Thumbnail world={entry}/>
          <span><strong>{entry.name}</strong><small>{entry.available ? showTime(entry.updated) : '需要原版规则'}</small></span>
        </Button></li>)}
      </ul>
      <Panel title={world.name}>
        <Thumbnail world={world}/>
        {world.description && <p className="ww-world-description">{world.description}</p>}
        <dl className="ww-facts ww-world-facts">
          <dt>创建时间</dt><dd>{showTime(world.created)}</dd>
          <dt>最近更新</dt><dd>{showTime(world.updated)}</dd>
          <dt>来源</dt><dd>{world.source ? sources[world.source] : '未记录'}</dd>
          <dt>尺寸</dt><dd>{world.dimensions ? world.dimensions.join(' × ') + ' 格' : '未记录'}</dd>
          <dt>种子</dt><dd>{world.seed ?? '未记录'}</dd>
          <dt>状态</dt><dd>{world.available ? '规则版本可打开' : '需要该存档原版规则'}</dd>
        </dl>
        <div className="ui-actions">
          <Button kind="primary" aria-label={`打开地图：${world.name}`} disabled={busy || !world.available} onClick={() => onOpen(world.key)}>打开世界</Button>
          <Button disabled={busy} onClick={() => {setName(world.name); setDialog('rename');}}>重命名</Button>
          <Button disabled={busy || !world.available} onClick={() => void onAction('export', world)}>导出</Button>
          <Button disabled={busy || !world.available} onClick={() => void onAction('copy', world)} title="复制一个独立的 .planet.zip 文件">复制为世界包</Button>
          <Button kind="quiet" disabled={busy} onClick={() => setDialog('delete')}>删除</Button>
        </div>
      </Panel>
    </div>}
    <Dialog open={!!dialog && !!world} title={dialog === 'rename' ? '重命名世界' : '删除世界'}
      onDismiss={() => {if (!busy) setDialog(undefined);}} actions={<>
        <Button disabled={busy} onClick={() => setDialog(undefined)}>取消</Button>
        <Button kind="primary" form={dialog === 'rename' ? 'ww-rename-world' : undefined}
          type={dialog === 'rename' ? 'submit' : 'button'} disabled={busy || (dialog === 'rename' && !name.trim())}
          onClick={dialog === 'delete' ? () => void confirm() : undefined}>{dialog === 'rename' ? '保存名称' : '确认删除'}</Button>
      </>}>
      {dialog === 'rename' ? <form id="ww-rename-world" onSubmit={confirm}>
        <Field label="世界名称">{attributes => <input {...attributes} maxLength={80} value={name} onChange={event => setName(event.target.value)}/>}</Field>
      </form> : <p>从本机目录移除「{world?.name}」？已导出的文件和独立绘图草稿会保留。</p>}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  </div>;
}

function Thumbnail({world}: {world: PlanetCatalogEntry}) {
  return <div className="ww-thumbnail">
    {world.thumb && /^data:image\/(?:jpeg|png|webp);base64,/i.test(world.thumb)
      ? <img src={world.thumb} alt="" loading="lazy"/> : <span aria-hidden="true">◇</span>}
  </div>;
}
