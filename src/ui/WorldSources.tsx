import {useLayoutEffect, useRef} from 'react';
import {Button} from './controls';
import './world-sources.css';

const sources = [
  {id: 'procedural', name: '程序生成', description: '设置星球、地形和气候，让程序生成自然地图。', mark: '✦'},
  {id: 'upload', name: '导入图片', description: '从彩色轮廓图或灰度高度图创建世界。', mark: '↑'},
  {id: 'blank', name: '空白手绘', description: '从一片空白海洋开始，亲手画出大陆与岛屿。', mark: '◯'},
] as const;

export type WorldSource = typeof sources[number]['id'];

export function WorldSources({onChoose}: {onChoose: (source: WorldSource) => void}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, []);

  return <div className="ui-world-sources">
    <div className="ui-page-heading">
      <h1 ref={heading} tabIndex={-1}>选择地图来源</h1>
    </div>
    <ul className="ui-source-list">
      {sources.map(({id, name, description, mark}) => <li key={id}>
        <Button className="ui-source-button" aria-labelledby={`source-${id}`} aria-describedby={`source-help-${id}`}
          onClick={() => onChoose(id)}>
          <span className="ui-source-mark" aria-hidden="true">{mark}</span>
          <span className="ui-source-text">
            <strong id={`source-${id}`}>{name}</strong>
            <span id={`source-help-${id}`}>{description}</span>
          </span>
          <span className="ui-source-arrow" aria-hidden="true">→</span>
        </Button>
      </li>)}
    </ul>
  </div>;
}
