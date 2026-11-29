import {useEffect, useId, useRef, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode} from 'react';

export function Button({kind = 'secondary', type = 'button', ...props}: ComponentPropsWithRef<'button'> & {
  kind?: 'primary' | 'secondary' | 'quiet';
}) {
  return <button {...props} type={type} className={`ui-button ui-button-${kind}${props.className ? ` ${props.className}` : ''}`}/>;
}

export function Panel({id, title, description, children}: {id?: string; title: string; description?: string; children: ReactNode}) {
  const titleId = useId();
  return <section id={id} className="ui-panel" aria-labelledby={titleId}>
    <div className="ui-panel-heading"><h2 id={titleId}>{title}</h2>{description && <p>{description}</p>}</div>
    {children}
  </section>;
}

export function Field({label, hint, error, children}: {
  label: string; hint?: string; error?: string;
  children: (attributes: {id: string; 'aria-describedby'?: string; 'aria-invalid'?: true}) => ReactNode;
}) {
  const id = useId();
  const message = error || hint;
  return <div className="ui-field">
    <label htmlFor={id}>{label}</label>
    {children({id, 'aria-describedby': message ? `${id}-help` : undefined, 'aria-invalid': error ? true : undefined})}
    {message && <small id={`${id}-help`} className={error ? 'ui-error-text' : undefined}>{message}</small>}
  </div>;
}

export function Tabs<T extends string>({label, options, value, onChange, children, orientation = 'horizontal'}: {
  label: string;
  orientation?: 'horizontal' | 'vertical';
  options: ReadonlyArray<{id: T; label: string}>;
  value: T;
  onChange: (id: T) => void;
  children: ReactNode;
}) {
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);

  function keyboard(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1;
    const next = event.key === (orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight') ? (index + 1) % options.length :
      event.key === (orientation === 'vertical' ? 'ArrowUp' : 'ArrowLeft') ? (index + last) % options.length :
        event.key === 'Home' ? 0 : event.key === 'End' ? last : undefined;
    if (next === undefined) return;
    event.preventDefault();
    onChange(options[next].id);
    tabs.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
  }

  return <>
    <div ref={tabs} role="tablist" aria-label={label} aria-orientation={orientation} className="ui-tabs">
      {options.map((option, index) => <button key={option.id} type="button" role="tab" id={`${id}-${option.id}`}
        aria-selected={value === option.id} aria-controls={`${id}-panel`} tabIndex={value === option.id ? 0 : -1}
        onClick={() => onChange(option.id)} onKeyDown={event => keyboard(event, index)}>{option.label}</button>)}
    </div>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`} tabIndex={0} className="ui-tab-content">{children}</div>
  </>;
}

export function Notice({tone, title, children}: {tone: 'success' | 'loading' | 'empty' | 'error'; title: string; children: ReactNode}) {
  const symbols = {success:'✓', loading:'', empty:'○', error:'!'};
  return <div className={`ui-notice ui-notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
    <span className="ui-notice-icon" aria-hidden="true">{symbols[tone]}</span>
    <div><strong>{title}</strong><p>{children}</p></div>
  </div>;
}

export function Dialog({open, title, onDismiss, children, actions}: {
  open: boolean; title: string; onDismiss: () => void; children: ReactNode; actions: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) element?.showModal();
    if (!open && element?.open) element.close();
  }, [open]);
  return <dialog ref={dialog} className="ui-dialog" aria-labelledby={titleId} onCancel={event => {event.preventDefault(); onDismiss();}}>
    <div className="ui-dialog-heading"><h2 id={titleId}>{title}</h2>
      <Button kind="quiet" onClick={onDismiss} aria-label="关闭弹窗">×</Button></div>
    <div className="ui-dialog-body">{children}</div>
    <div className="ui-dialog-actions">{actions}</div>
  </dialog>;
}
