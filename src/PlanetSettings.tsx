import {planetFields, planetaryScale, type PlanetParameters} from './natural/parameters';

type Field = keyof PlanetParameters;
const astronomy = ['rotationHours','orbitDays','tilt','irradiance'] as const;
const geology = ['plates','continents','activity','coast','cells','temperature','rainfall'] as const;

export function PlanetField({field,value,disabled,onChange}: {
  field: Field;
  value: number;
  disabled: boolean;
  onChange: (field: Field,value: number) => void;
}) {
  const {label,unit,min,max,step} = planetFields[field];
  if (field === 'coast') return <label>{label}
    <select value={value} disabled={disabled} onChange={e=>onChange(field,Number(e.target.value))}>
      <option value={0}>平顺</option><option value={1}>适中</option><option value={2}>破碎</option>
    </select>
  </label>;
  const automatic = field === 'cells' || field === 'continents';
  return <div className="planet-field">
    <label>{label}{unit ? '（'+unit+'）' : ''}
      {!(automatic && value === 0) && <input type="number" required disabled={disabled}
        value={Number.isNaN(value) ? '' : value} min={min} max={max} step={step === 1000 ? 1 : step}
        onChange={e=>onChange(field,e.target.valueAsNumber)}/>}
    </label>
    {automatic && <label className="planet-auto"><input type="checkbox" checked={value === 0} disabled={disabled}
      onChange={e=>onChange(field,e.target.checked ? 0 : field === 'cells' ? 36000 : 7)}/>自动</label>}
  </div>;
}

export function PlanetAdvanced({planet, disabled, imported, onChange}: {
  planet: PlanetParameters; disabled: boolean; imported: boolean;
  onChange: (field: Field,value: number) => void;
}) {
  const scale = planetaryScale(planet);
  const fields = imported ? geology.filter(key=>key !== 'continents' && key !== 'activity' && key !== 'coast') : geology;
  return <details className="advanced">
    <summary>天文、地质与气候参数</summary>
    <div className="planet-fields">{astronomy.map(field=>
      <PlanetField key={field} field={field} value={planet[field]} disabled={disabled} onChange={onChange}/>)}</div>
    <p className="muted">一年约 {scale.yearWorldDays.toLocaleString('zh-CN',{maximumFractionDigits:2})} 个世界日。气候使用简化类地模型。</p>
    <div className="planet-fields">{fields.map(field=>
      <PlanetField key={field} field={field} value={planet[field]} disabled={disabled} onChange={onChange}/>)}</div>
    <p className="muted">目标约 {scale.cells.toLocaleString('zh-CN')} 个球面地块。</p>
  </details>;
}
