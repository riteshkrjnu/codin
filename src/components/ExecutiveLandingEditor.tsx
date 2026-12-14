import { useRef, useState, type ReactNode } from 'react';
import type { ExecutiveLandingContent, ExecutiveProgram, ProgramModule } from '../lib/executivePrograms';
import ExecutiveImageField from './ExecutiveImageField';
import RichTextField from './RichTextField';

type RowField<T> = { name: keyof T; label: string; kind?: 'rich' | 'image'; max?: number };

function Rows<T extends Record<string, string | undefined>>({ rows = [], blank, fields, name, limit, change, onBusy, uploading }: {
  rows?: T[]; blank: T; fields: RowField<T>[]; name: string; limit: number; change: (rows: T[]) => void;
  onBusy: (busy: boolean) => void; uploading: boolean;
}) {
  const latestRows = useRef(rows);
  latestRows.current = rows;
  return <div className="executive-structured-rows">
    {rows.map((row, index) => <fieldset key={index} className="executive-structured-row">
      <legend>{name} {index + 1}</legend>
      {fields.map(field => {
        const update = (value: string) => {
          const next = latestRows.current.map((item, position) => position === index ? { ...item, [field.name]: value } : item);
          latestRows.current = next;
          change(next);
        };
        const key = String(field.name);
        if (field.kind === 'image') return <ExecutiveImageField key={key} label={field.label} value={row[field.name]} onBusy={onBusy} onChange={update} />;
        if (field.kind === 'rich') return <RichTextField key={key} label={field.label} value={row[field.name]} onBusy={onBusy} onChange={update} rows={3} />;
        return <label key={key}>{field.label}<input value={row[field.name] || ''} maxLength={field.max || 150} onChange={event => update(event.target.value)} /></label>;
      })}
      <div className="executive-row-actions">
        <button type="button" disabled={index === 0 || uploading} aria-label={'Move ' + name.toLowerCase() + ' ' + (index + 1) + ' up'} onClick={() => {
          const next = [...rows];
          [next[index - 1], next[index]] = [next[index], next[index - 1]];
          change(next);
        }}>Move up</button>
        <button type="button" disabled={uploading} aria-label={'Remove ' + name.toLowerCase() + ' ' + (index + 1)} onClick={() => change(rows.filter((_, position) => position !== index))}>Remove</button>
      </div>
    </fieldset>)}
    {rows.length < limit && <button type="button" onClick={() => change([...rows, { ...blank }])}>Add {name.toLowerCase()}</button>}
  </div>;
}

function ExistingText({ label, value, onChange, onBusy }: {
  label: string; value?: string; onChange: (value: string) => void; onBusy: (busy: boolean) => void;
}) {
  const [hadSavedText] = useState(() => !!value);
  if (!value && !hadSavedText) return null;
  return <details className="executive-existing-text">
    <summary>{label}</summary>
    <p>The saved text appears when there are no structured entries.</p>
    <RichTextField label={label} value={value} onBusy={onBusy} onChange={onChange} />
  </details>;
}

export default function ExecutiveLandingEditor({ program, setLanding, setText, deliveryMode, onBusy, uploading }: {
  program: ExecutiveProgram; setLanding: (value: Partial<ExecutiveLandingContent>) => void;
  setText: (key: 'audience' | 'outcomes' | 'qualifications' | 'credential' | 'delivery' | 'admissions' | 'faq', value: string) => void;
  deliveryMode: ReactNode; onBusy: (busy: boolean) => void; uploading: boolean;
}) {
  const landing = program.landing || {};
  const rowControls = { onBusy, uploading };
  return <>
    <fieldset><legend>Who’s it for?</legend>
      <Rows rows={landing.audiences} blank={{ title: '', description: '' }} name="Audience profile" limit={10}
        fields={[{ name: 'title', label: 'Audience name' }, { name: 'description', label: 'Why this program fits', kind: 'rich' }]}
        change={audiences => setLanding({ audiences })} {...rowControls} />
      <ExistingText label="Existing audience text" value={program.audience} onChange={value => setText('audience', value)} onBusy={onBusy} />
    </fieldset>
    <fieldset><legend>Qualifications</legend>
      <Rows rows={landing.qualifications} blank={{ title: '', description: '' }} name="Requirement" limit={10}
        fields={[{ name: 'title', label: 'Requirement' }, { name: 'description', label: 'How applicants can meet it', kind: 'rich' }]}
        change={qualifications => setLanding({ qualifications })} {...rowControls} />
      <RichTextField label="Qualifications notes" value={program.qualifications} onBusy={onBusy}
        placeholder="Add any exceptions or equivalent experience applicants can use."
        onChange={value => setText('qualifications', value)} />
    </fieldset>
    <fieldset><legend>Awarded credentials</legend>
      <Rows rows={landing.awards} blank={{ title: '', issuer: '', criteria: '', sampleImage: undefined }} name="Credential" limit={6}
        fields={[{ name: 'title', label: 'Certificate or credential name' }, { name: 'issuer', label: 'Awarded by', max: 180 },
          { name: 'criteria', label: 'What participants must complete', kind: 'rich' },
          { name: 'sampleImage', label: 'Sample certificate image (optional)', kind: 'image' }]}
        change={awards => setLanding({ awards })} {...rowControls} />
      <RichTextField label="Award notes" value={program.credential} onBusy={onBusy}
        onChange={value => setText('credential', value)} />
    </fieldset>
    <fieldset><legend>What you’ll learn</legend>
      <Rows rows={landing.outcomes} blank={{ title: '', description: '' }} name="Learning outcome" limit={10}
        fields={[{ name: 'title', label: 'Skill or capability' }, { name: 'description', label: 'What participants will do', kind: 'rich' }]}
        change={outcomes => setLanding({ outcomes })} {...rowControls} />
      <ExistingText label="Existing learning outcomes" value={program.outcomes} onChange={value => setText('outcomes', value)} onBusy={onBusy} />
    </fieldset>
    <fieldset><legend>Program mode and delivery</legend>
      {deliveryMode}
      <Rows rows={landing.delivery} blank={{ title: '', format: '', timing: '', description: '' }} name="Delivery step" limit={12}
        fields={[{ name: 'title', label: 'Step name' }, { name: 'format', label: 'Format', max: 80 },
          { name: 'timing', label: 'Timing', max: 120 }, { name: 'description', label: 'Step details', kind: 'rich' }]}
        change={delivery => setLanding({ delivery })} {...rowControls} />
      <RichTextField label="Delivery notes" value={program.delivery} onBusy={onBusy} onChange={value => setText('delivery', value)} />
    </fieldset>
    <fieldset><legend>Fee details and inclusions</legend>
      <p>Set each cohort’s prices and tiers under Cohort setup → Applications.</p>
      <Rows rows={landing.inclusions} blank={{ title: '' }} name="Included item" limit={12}
        fields={[{ name: 'title', label: 'What the fee covers', max: 160 }]} change={inclusions => setLanding({ inclusions })} {...rowControls} />
      <RichTextField label="Fee and admissions notes" value={program.admissions} onBusy={onBusy} onChange={value => setText('admissions', value)} />
    </fieldset>
    <fieldset><legend>Frequently asked questions</legend>
      <Rows rows={landing.questions} blank={{ question: '', answer: '' }} name="Question" limit={20}
        fields={[{ name: 'question', label: 'Question', max: 240 }, { name: 'answer', label: 'Answer', kind: 'rich' }]}
        change={questions => setLanding({ questions })} {...rowControls} />
      <ExistingText label="Existing FAQ text" value={program.faq} onChange={value => setText('faq', value)} onBusy={onBusy} />
    </fieldset>
  </>;
}

export function ProgramModulesEditor({ modules, change, onBusy, uploading }: {
  modules: ProgramModule[]; change: (modules: ProgramModule[]) => void;
  onBusy: (busy: boolean) => void; uploading: boolean;
}) {
  return <Rows<ProgramModule> rows={modules} blank={{ title: '', duration: '', description: '' }} name="Module" limit={50}
    fields={[{ name: 'title', label: 'Module title' }, { name: 'duration', label: 'Timing or duration', max: 100 },
      { name: 'description', label: 'Details and components', kind: 'rich' }]}
    change={change} onBusy={onBusy} uploading={uploading} />;
}
