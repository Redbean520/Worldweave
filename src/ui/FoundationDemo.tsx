import {useEffect, useRef, useState, type FormEvent} from 'react';
import {DesktopFrame} from './DesktopFrame';
import {Button, Dialog, Field, Notice, Panel, Tabs} from './controls';
import './foundation.css';

const states = [
  {id:'success', label:'成功', title:'样例操作已完成', detail:'可以继续调整设置或重试操作。'},
  {id:'loading', label:'加载', title:'正在准备预览', detail:'进度反馈显示在当前操作区域。'},
  {id:'empty', label:'空白', title:'暂无地图', detail:'创建世界后，地图会出现在这里。'},
  {id:'error', label:'错误', title:'无法读取地图', detail:'请检查文件后重新选择。'},
] as const;

const sections = [{id:'controls', label:'表单与按钮'}, {id:'feedback', label:'状态反馈'}, {id:'dialog', label:'确认弹窗'}];

export function FoundationDemo({onExit}: {onExit: () => void}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [previewName, setPreviewName] = useState('');
  const [state, setState] = useState<typeof states[number]['id']>('success');
  const [dialog, setDialog] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const currentState = states.find(option => option.id === state)!;

  useEffect(() => { heading.current?.focus(); }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) { setError('请输入世界名称。'); return; }
    setError('');
    setPreviewName(name.trim());
  }

  return <DesktopFrame title="组件样例" actions={<Button kind="quiet" onClick={onExit}>← 返回 Worldweave</Button>}
    navigation={sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.label}</a>)}>
    <div className="ui-page-heading">
      <h1 ref={heading} tabIndex={-1}>桌面界面组件</h1>
      <p>在这里试用后续界面共用的表单、按钮、提示和弹窗。</p>
    </div>
    <div className="ui-demo-grid">
      <Panel id="controls" title="表单与按钮">
        <form className="ui-form" noValidate onSubmit={submit}>
          <Field label="世界名称" hint="样例只预览输入结果。" error={error}>{attrs => <input {...attrs} type="text"
            required maxLength={40} value={name} placeholder="例如，青岚洲" onChange={event => {setName(event.target.value); setError('');}}/>}</Field>
          <Field label="地图来源">{attrs => <select {...attrs} defaultValue="random">
            <option value="random">程序生成</option><option value="import">上传地图</option><option value="blank">空世界</option>
          </select>}</Field>
          <label className="ui-checkbox"><input type="checkbox" defaultChecked/>显示图例</label>
          <div className="ui-actions"><Button kind="primary" type="submit">应用设置</Button><Button disabled>暂不可用</Button></div>
          {previewName && <Notice title="设置已应用" tone="success">世界名称为 {previewName}。</Notice>}
        </form>
      </Panel>
      <Panel id="feedback" title="状态反馈">
        <Tabs label="反馈状态" options={states} value={state} onChange={setState}>
          <Notice tone={state} title={currentState.title}>{currentState.detail}</Notice>
        </Tabs>
      </Panel>
      <Panel id="dialog" title="确认弹窗">
        <div className="ui-actions">
          <Button onClick={() => {setDialog(true); setConfirmed(false);}}>打开确认窗口</Button>
          {confirmed && <span role="status">已确认</span>}
        </div>
      </Panel>
    </div>
    <p className="ui-build">构建号 <span data-build-id>{import.meta.env.VITE_WORLDWEAVE_BUILD_ID || '开发预览'}</span></p>
    <Dialog open={dialog} title="应用地图设置？" onDismiss={() => setDialog(false)} actions={<>
      <Button autoFocus onClick={() => setDialog(false)}>取消</Button>
      <Button kind="primary" onClick={() => {setDialog(false); setConfirmed(true);}}>确认</Button>
    </>}>确认后，样例会显示操作结果。</Dialog>
  </DesktopFrame>;
}
