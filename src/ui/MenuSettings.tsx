import {useState} from 'react';
import {product} from '../app/product';
import {desktop} from '../app/platform';
import type {MenuPreferences} from '../app/preferences';
import {Button, Field, Panel, Tabs} from './controls';

const categories = [
  {id:'display', label:'显示'}, {id:'graphics', label:'图形'}, {id:'audio', label:'音频'},
  {id:'input', label:'操作'}, {id:'game', label:'游戏'}, {id:'data', label:'数据与兼容'}, {id:'about', label:'关于'},
] as const;
type Category = typeof categories[number]['id'];

const preferences = {
  highContrast: {name:'提高菜单对比度', note:'调整菜单文字、边界和焦点对比度。地图工作区沿用地图配色。', state:'部分生效'},
  showRelief: {name:'显示菜单地形背景', note:'在菜单与标题页显示地形图。', state:'已生效'},
  reduceMotion: {name:'减少菜单动态效果', note:'关闭菜单动画和交互过渡。地图工作区的动画由其自身控制。', state:'部分生效'},
  skipTitle: {name:'启动时直接进入主菜单', note:'下次启动应用或重新加载浏览器页面时生效。', state:'已生效'},
} satisfies Record<keyof MenuPreferences, {name:string; note:string; state:string}>;

export function MenuSettings({value, onChange, onWorlds, onCredits}: {
  value: MenuPreferences; onChange: (value: MenuPreferences) => void; onWorlds: () => void; onCredits: () => void;
}) {
  const [active, setActive] = useState<Category>('display');

  function option(key: keyof MenuPreferences) {
    const {name,note,state} = preferences[key];
    return <div className="ww-setting-row">
      <Field label={name} hint={note}>{attributes => <input {...attributes} type="checkbox" checked={value[key]}
        onChange={event => onChange({...value, [key]:event.target.checked})}/>}</Field>
      <span className="ww-state">{state}</span>
    </div>;
  }

  return <div className="ww-settings">
    <Tabs label="设置分类" orientation="vertical" options={categories} value={active} onChange={setActive}>
      <Panel title={categories.find(item => item.id === active)!.label}>
        {active === 'display' && <>{option('highContrast')}{option('reduceMotion')}</>}
        {active === 'graphics' && <>{option('showRelief')}<p className="ww-setting-info">渲染质量预设 <span className="ww-state">尚未接通</span></p></>}
        {active === 'audio' && <p className="ww-setting-info">音乐、音效和音量控制 <span className="ww-state">尚未接通</span></p>}
        {active === 'input' && <><p className="ww-setting-info">Tab 移动焦点，Enter 或空格确认，Esc 关闭弹窗或返回上一层。</p><p className="ww-setting-info">自定义快捷键 <span className="ww-state">尚未接通</span></p></>}
        {active === 'game' && <>{option('skipTitle')}<p className="ww-setting-info">模拟速度和规则预设 <span className="ww-state">尚未接通</span></p></>}
        {active === 'data' && <>
          <p className="ww-setting-info">{desktop ? '桌面端通过原生文件窗口读写世界文件。' : '浏览器用当前站点的本地存储保存目录，并通过文件选择和下载交换存档。'}</p>
          <dl className="ww-facts"><dt>.planet.zip</dt><dd>当前地图工作区的世界包</dd><dt>旧版 JSON</dt><dd>通过「开始游戏 → 导入旧世界」读取</dd><dt>模拟存档</dt><dd><span className="ww-state">尚未接通</span></dd></dl>
          <Button onClick={onWorlds}>打开世界管理</Button>
        </>}
        {active === 'about' && <><p className="ww-setting-info">{product.name} · {product.chinese} · v{product.version}</p><Button onClick={onCredits}>查看制作信息</Button></>}
      </Panel>
    </Tabs>
  </div>;
}

export function Credits({onComponents}: {onComponents: () => void}) {
  return <div className="ww-info-grid">
    <Panel title={product.name + ' · ' + product.chinese}>
      <dl className="ww-facts"><dt>版本</dt><dd>v{product.version}</dd><dt>构建</dt><dd data-build-id>{product.build}</dd></dl>
      <p>开放式世界战略与文明模拟游戏。当前版本开放自然地图创作与旧世界兼容。</p>
    </Panel>
    <Panel title="开发与鸣谢">
      <p>Worldweave 项目团队。感谢《星球推演》与《文明与地图》的开发者提供地图技术基础。</p>
      <Button onClick={onComponents}>组件样例</Button>
    </Panel>
    <Panel title="第三方许可">
      <ul className="ww-licenses">
        <li>主地图源自《星球推演》1.5.1。随附的库和素材保留各自的版权与许可声明。</li>
        <li>旧地图兼容使用附 GNU AGPL v3 的 civ-atlas 副本。外置地图输入的完整再分发授权仍待确认。</li>
        <li>React、Vite 和 Three.js 使用 MIT 许可。TypeScript 使用 Apache 2.0，Tauri 采用 MIT 或 Apache 2.0。</li>
      </ul>
    </Panel>
  </div>;
}
