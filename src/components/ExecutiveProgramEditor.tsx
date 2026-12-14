import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import ExecutiveImageField from './ExecutiveImageField';
import EventFormModal from './EventFormModal';
import RichTextField from './RichTextField';
import ExecutiveLandingEditor, { ProgramModulesEditor } from './ExecutiveLandingEditor';
import { ExecutiveDraftTools, useExecutiveDraft } from './ExecutiveDraft';
import { useAuth } from '../context/AuthContext';
import { dateLabel } from '../site/data';
import { useLifecycleNow } from '../lib/lifecycleClock';
import { dateBoundary } from '../lib/courseStatus';
import { Link, useSearchParams } from 'react-router-dom';
import { cohortApplicationsOpen, cohortPath, cohortReadiness, courseModes, executiveDirectory, programModules, programOverview, programPath, type CohortCourse, type ExecutiveCohort, type ExecutiveInstructor, type ExecutiveProgram, type Organisation, type W2MDossier, type W2MProgramKind } from '../lib/executivePrograms';
import { ExecutiveProgramPage, editExecutive, executiveManage, executiveRequest, manageExecutiveCohorts } from '../site/ExecutivePrograms';

type CourseOption = { _id: string; __v?: number; title: string; slug: string; status: string; description?: string; credits?: number; storedStatus?: string; publicationState?: string; executiveCohortId?: string; deleted?: boolean; linkedCerts?: unknown[]; certIds?: unknown[] };
type Participant = { _id: string; name: string; email: string; admissionStatus: string; paymentStatus: string; fee?: number; feeCategory?: string; executiveCourses?: string[] };

const blankProgram: ExecutiveProgram = {
  _id: '', __v: 0, slug: '', title: '', description: '', status: 'Draft', organiser: { name: '' },
  partners: [], instructors: [], cohorts: [],
};
const blankCohort: ExecutiveCohort = {
  _id: '', __v: 0, slug: '', title: '', status: 'Draft', application: 'codin', registrationState: 'closed',
  fee: 0, requiredCredits: 0, requiredCoursesCount: 0, courses: [],
};
const marketingFields = [
  ['description', 'Full description'], ['pitch', 'Short summary'],
  ['curriculum', 'Module notes'], ['contact', 'Program contact'],
] as const;
const partnerFields = [['name', 'Name'], ['website', 'Website link']] as const;
const instructorFields = [['name', 'Name'], ['role', 'Role'], ['affiliation', 'Affiliation'], ['profile', 'Profile link']] as const;

function Field({ label, value = '', onChange, type = 'text', required = false }: {
  key?: string | number; label: string; value?: string | number; onChange: (value: string) => void; type?: string; required?: boolean;
}) {
  return <label>{label}<input type={type} value={value} onChange={event => onChange(event.target.value)} required={required} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} /></label>;
}

function Publication({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label>Publication status<select value={value} onChange={event => onChange(event.target.value)}>
    <option>Draft</option><option>Published</option><option>Archived</option>
  </select></label>;
}

function DeliveryMode({ label, value, onChange }: { label: string; value?: string; onChange: (value: string) => void }) {
  return <label>{label}<select value={value || ''} onChange={event => onChange(event.target.value)}>
    <option value="">Select a mode</option>
    {courseModes.map(mode => <option key={mode}>{mode}</option>)}
  </select></label>;
}

function ProfileChoice<T extends { name: string }>({ label, profiles, caption, choose }: {
  label: string; profiles: T[]; caption: (profile: T) => string; choose: (profile: T) => void;
}) {
  if (!profiles.length) return null;
  return <label>{label}<select value="" onChange={event => {
    if (event.target.value) choose({ ...profiles[Number(event.target.value) - 1] });
  }}>
    <option value="">Choose a saved profile</option>
    {profiles.map((profile, index) => <option key={index} value={index + 1}>{caption(profile)}</option>)}
  </select></label>;
}

function distinctProfiles<T extends { name: string }>(profiles: T[], identity: (profile: T) => string) {
  const unique = new Map<string, T>();
  for (const profile of profiles) {
    const key = profile.name.trim().toLowerCase() + '|' + identity(profile).trim().toLowerCase();
    if (profile.name.trim() && !unique.has(key)) unique.set(key, profile);
  }
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function ProgramForm({ initial, submit, busy, draftKey, programs }: {
  key?: string; initial: ExecutiveProgram; submit: (program: ExecutiveProgram, committed: () => void) => Promise<boolean>; busy: boolean;
  draftKey: string; programs: ExecutiveProgram[];
}) {
  const draft = useExecutiveDraft(draftKey, initial);
  const { form, setForm } = draft;
  const otherPrograms = programs.filter(program => program.slug !== initial.slug);
  const organisations = distinctProfiles<Organisation>(otherPrograms.flatMap(item => [item.organiser, ...item.partners]), item => item.website || '');
  const instructors = distinctProfiles<ExecutiveInstructor>(otherPrograms.flatMap(item => item.instructors), item => item.profile || item.affiliation || '');
  const preview = { ...form, status: form.status === 'Draft' ? 'Published' : form.status, cohorts: form.cohorts.filter(item => item.status !== 'Draft') };
  const [uploads, setUploads] = useState(0);
  const updateUploads = (uploading: boolean) => setUploads(count => count + (uploading ? 1 : -1));
  return <form className="executive-editor" onSubmit={event => { event.preventDefault(); if (!uploads && !busy) void draft.save(submit); }}>
    <h3>{initial.slug ? 'Edit Program' : 'Add Program'}</h3>
    <ExecutiveDraftTools {...draft} recovery={!!draft.recovery}>
      <ExecutiveProgramPage program={preview} preview inline />
    </ExecutiveDraftTools>
    <Field label="Program title" required value={form.title} onChange={title => setForm({ ...form, title })} />
    <Publication value={form.status} onChange={status => setForm({ ...form, status })} />
    {initial.slug ? <p><Link className="executive-editor-link" to={manageExecutiveCohorts(initial.slug)}>Manage cohorts and dates</Link></p>
      : <p>Save the program to add a cohort and set its dates.</p>}
    <fieldset><legend>Primary organisation</legend>
      <ProfileChoice label="Use a saved primary organisation" profiles={organisations} caption={item => item.name}
        choose={organiser => setForm(current => ({ ...current, organiser }))} />
      {partnerFields.map(([key, label]) => <Field key={key} label={'Primary organisation ' + label.toLowerCase()} value={form.organiser[key]}
        onChange={value => setForm({ ...form, organiser: { ...form.organiser, [key]: value } })} />)}
      <ExecutiveImageField label="Primary organisation logo" value={form.organiser.logo} onBusy={updateUploads}
        onChange={logo => setForm(current => ({ ...current, organiser: { ...current.organiser, logo } }))} />
      <div className="executive-brand-color">
        <label>Brand color<input type="color" value={form.accent || '#338477'}
          onChange={event => setForm({ ...form, accent: event.target.value })} /></label>
        {form.accent && <button type="button" onClick={() => setForm({ ...form, accent: '' })}>Use default color</button>}
      </div>
    </fieldset>
    <fieldset><legend>Program cover</legend>
      <ExecutiveImageField label="Cover image" value={form.image} onBusy={updateUploads}
        onChange={image => setForm(current => ({ ...current, image }))} />
      <Field label="Describe the cover image for screen readers" value={form.imageAlt} onChange={imageAlt => setForm({ ...form, imageAlt })} />
    </fieldset>
    <label className="executive-check"><input type="checkbox" checked={!!form.featured} onChange={event => setForm({ ...form, featured: event.target.checked })} /> Feature on the homepage</label>
    <fieldset className="executive-highlight-editor"><legend>Program highlights</legend>
      <p>Add up to six short facts visitors can scan, such as duration or the certificate awarded.</p>
      {(form.highlights || []).map((item, index, highlights) => <div key={index} className="executive-highlight-row">
        <label>Label<input value={item.label} maxLength={48} placeholder="Duration" onChange={event =>
          setForm({ ...form, highlights: highlights.map((entry, position) => position === index ? { ...entry, label: event.target.value } : entry) })} /></label>
        <label>Value<input value={item.value} maxLength={90} placeholder="Six weeks" onChange={event =>
          setForm({ ...form, highlights: highlights.map((entry, position) => position === index ? { ...entry, value: event.target.value } : entry) })} /></label>
        <button type="button" aria-label={'Remove highlight ' + (index + 1)} onClick={() => setForm({ ...form, highlights: highlights.filter((_, position) => position !== index) })}>Remove</button>
      </div>)}
      {(form.highlights?.length || 0) < 6 && <button type="button" onClick={() => setForm({ ...form, highlights: [...(form.highlights || []), { label: '', value: '' }] })}>Add highlight</button>}
    </fieldset>
    <fieldset><legend>Program overview</legend>
      {initial.slug && <p>Edit the short summary and full description in Core Details.</p>}
      {marketingFields.filter(([key]) => !initial.slug || (key !== 'pitch' && key !== 'description')).map(([key, label]) => <RichTextField key={key} label={label} value={form[key]} onBusy={updateUploads}
        onChange={value => setForm(current => ({ ...current, [key]: value }))} />)}
    </fieldset>
    <fieldset><legend>Modules</legend>
      <ProgramModulesEditor modules={programModules(form)} change={modules => setForm(current => ({ ...current, modules }))}
        onBusy={updateUploads} uploading={uploads > 0} />
    </fieldset>
    <label className="executive-check"><input type="checkbox" checked={!!form.groupNominations}
      onChange={event => setForm({ ...form, groupNominations: event.target.checked })} /> Invite group applications and organisational nominations</label>
    <ExecutiveLandingEditor program={form} onBusy={updateUploads} uploading={uploads > 0}
      setLanding={patch => setForm(current => ({ ...current, landing: { ...current.landing, ...patch } }))}
      setText={(key, value) => setForm(current => ({ ...current, [key]: value }))}
      deliveryMode={<DeliveryMode label="Program mode" value={form.courseMode}
        onChange={courseMode => setForm({ ...form, courseMode: courseMode as ExecutiveProgram['courseMode'] })} />} />
    <fieldset><legend>Partner organisations</legend>
      <ProfileChoice label="Add a saved partner organisation" profiles={organisations.filter(item => ![form.organiser, ...form.partners].some(existing => existing.name.trim().toLowerCase() === item.name.trim().toLowerCase()))}
        caption={item => item.name} choose={partner => setForm(current => ({ ...current, partners: [...current.partners, partner] }))} />
      {form.partners.map((partner, index) => <fieldset key={index}><legend>Partner {index + 1}</legend>
        {partnerFields.map(([key, label]) => <Field key={key} label={label} value={partner[key]}
          onChange={value => setForm({ ...form, partners: form.partners.map((item, position) => position === index ? { ...item, [key]: value } : item) })} />)}
        <ExecutiveImageField label="Partner logo" value={partner.logo} onBusy={updateUploads}
          onChange={logo => setForm(current => ({ ...current, partners: current.partners.map((item, position) => position === index ? { ...item, logo } : item) }))} />
        <button type="button" disabled={uploads > 0} onClick={() => setForm({ ...form, partners: form.partners.filter((_, position) => position !== index) })}>Remove partner</button>
      </fieldset>)}
      <button type="button" onClick={() => setForm({ ...form, partners: [...form.partners, { name: '' }] })}>Add partner</button>
    </fieldset>
    <fieldset><legend>Program instructors</legend>
      <ProfileChoice label="Add a saved instructor" profiles={instructors.filter(item => !form.instructors.some(existing => existing.name === item.name && existing.affiliation === item.affiliation))}
        caption={item => [item.name, item.affiliation].filter(Boolean).join(' · ')}
        choose={instructor => setForm(current => ({ ...current, instructors: [...current.instructors, instructor] }))} />
      {form.instructors.map((person, index) => <fieldset key={index}><legend>Instructor {index + 1}</legend>
        {instructorFields.map(([key, label]) => <Field key={key} label={label} value={person[key]}
          onChange={value => setForm({ ...form, instructors: form.instructors.map((item, position) => position === index ? { ...item, [key]: value } : item) })} />)}
        <RichTextField label="Biography" value={person.bio} onBusy={updateUploads}
          onChange={bio => setForm(current => ({ ...current, instructors: current.instructors.map((item, position) => position === index ? { ...item, bio } : item) }))} />
        <ExecutiveImageField label="Instructor photo" value={person.photo} onBusy={updateUploads}
          onChange={photo => setForm(current => ({ ...current, instructors: current.instructors.map((item, position) => position === index ? { ...item, photo } : item) }))} />
        <button type="button" disabled={uploads > 0} onClick={() => setForm({ ...form, instructors: form.instructors.filter((_, position) => position !== index) })}>Remove instructor</button>
      </fieldset>)}
      <button type="button" onClick={() => setForm({ ...form, instructors: [...form.instructors, { name: '' }] })}>Add instructor</button>
    </fieldset>
    <button className="action" disabled={busy || uploads > 0}>{busy ? 'Saving…' : uploads ? 'Uploading images…' : 'Save Program'}</button>
  </form>;
}

function CohortForm({ initial, program, courses, submit, busy, draftKey }: {
  key?: string; initial: ExecutiveCohort; program: ExecutiveProgram; courses: CourseOption[];
  submit: (cohort: ExecutiveCohort, committed: () => void) => Promise<boolean>; busy: boolean; draftKey: string;
}) {
  const draft = useExecutiveDraft(draftKey, initial);
  const { form, setForm } = draft;
  const [uploads, setUploads] = useState(0);
  const updateUploads = (uploading: boolean) => setUploads(count => count + (uploading ? 1 : -1));
  const storedRegistration = form.dossier?.subPages?.find(page => page.type === 'registration');
  const legacyFees: { category: string; fee: string }[] = form.feeTiers === undefined
    ? form.dossier?.registrationCard?.fees?.length ? form.dossier.registrationCard.fees : Array.isArray(storedRegistration?.content?.fees) ? storedRegistration.content.fees : []
    : [];
  const importedFees = legacyFees.map(item => {
    const fee = String(item.fee ?? '').trim();
    const amount = /^(complimentary(?: \/ free)?|free|nil)$/i.test(fee) ? 0
      : /^(?:(?:INR|₹)\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*INR)?$/i.test(fee) ? Number(fee.replace(/[^\d.]/g, '')) : NaN;
    return { label: item.category?.trim(), amount };
  });
  const canImportFees = !!importedFees.length && importedFees.every(tier => tier.label && Number.isFinite(tier.amount)) &&
    new Set(importedFees.map(tier => tier.label.toLowerCase())).size === importedFees.length;
  const copy = !initial.slug && !!form.copiedFrom;
  const options = courses.filter(course => !course.deleted && (course.executiveCohortId
    ? course.executiveCohortId === initial._id
    : (course.storedStatus || course.status) === 'Draft' && !course.linkedCerts?.length && !course.certIds?.length));
  const unpublishedCourses = form.courses.filter(link => {
    const item = courses.find(course => course._id === link.courseId);
    return !item || item.deleted || ['Draft', 'Trash', 'Archived', 'Closed'].includes(item.storedStatus || item.status) || ['draft', 'archived'].includes(item.publicationState || '');
  }).length;
  const issues = copy ? [] : cohortReadiness(form, unpublishedCourses);
  const blocked = form.status === 'Published' && form.registrationState === 'open' && issues.length > 0;
  const setCourse = (courseId: string, selection: string) => {
    const remaining = form.courses.filter(course => course.courseId !== courseId);
    setForm({ ...form, courses: selection === 'none' ? remaining : [...remaining, { courseId, isOptional: selection === 'optional' }] });
  };
  return <form className="executive-editor" id="cohort-editor" onSubmit={event => { event.preventDefault(); if (!blocked && !busy && !uploads) void draft.save(submit); }}>
    <h3>{initial.slug ? 'Edit Cohort' : copy ? 'Duplicate Cohort' : 'Add Cohort'}</h3>
    <ExecutiveDraftTools {...draft} recovery={!!draft.recovery}>
      <ExecutiveProgramPage program={{ ...program, status: program.status === 'Draft' ? 'Published' : program.status }}
        cohort={{ ...form, status: form.status === 'Draft' ? 'Published' : form.status,
          courses: copy ? program.cohorts.find(item => item.slug === form.copiedFrom)?.courses || []
            : form.courses.map(link => {
              const course = courses.find(item => item._id === link.courseId);
              return { title: course?.title, credits: course?.credits, description: course?.description, ...link };
            }) }} preview inline />
    </ExecutiveDraftTools>
    {copy && <p>Courses and modules are copied into drafts. Set new dates for this cohort. Learner records stay with the original.</p>}
    <Field label="Cohort title" required value={form.title} onChange={title => setForm({ ...form, title })} />
    {!initial.slug && !!program.cohorts.length && <label>Course setup<select value={form.copiedFrom || ''} onChange={event => setForm({ ...form, copiedFrom: event.target.value })}>
      <option value="">Start with an empty cohort</option>
      {program.cohorts.map(cohort => <option key={cohort.slug} value={cohort.slug}>Copy courses from {cohort.title}</option>)}
    </select></label>}
    {!copy && <Publication value={form.status} onChange={status => setForm({ ...form, status })} />}
    {!!issues.length && <section className="executive-readiness" aria-label="Application readiness">
      <strong>{blocked ? 'Complete these steps to open applications' : 'Before opening applications'}</strong>
      <ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
      {blocked && <p>You can save a draft or close registration while you finish.</p>}
    </section>}
    <RichTextField label="Cohort description" value={form.description} onBusy={updateUploads}
      onChange={description => setForm(current => ({ ...current, description }))} />
    <fieldset><legend>Dates and delivery</legend>
      <p>The program hero shows the dates of the next published cohort.</p>
      <Field label="Cohort start date" type="date" value={form.startDate} onChange={startDate => setForm({ ...form, startDate })} />
      <Field label="Cohort end date" type="date" value={form.endDate} onChange={endDate => setForm({ ...form, endDate })} />
      <DeliveryMode label="Delivery format" value={form.deliveryFormat} onChange={deliveryFormat => setForm({ ...form, deliveryFormat })} />
      <Field label="Venue or location" value={form.location} onChange={location => setForm({ ...form, location })} />
      <RichTextField label="Schedule and delivery details" value={form.schedule} onBusy={updateUploads}
        onChange={schedule => setForm(current => ({ ...current, schedule }))} />
    </fieldset>
    <fieldset><legend>Applications</legend>
      <label>Application method<select value={form.application} onChange={event => setForm({ ...form, application: event.target.value as ExecutiveCohort['application'] })}>
        <option value="codin">CoDIN registration</option><option value="organiser">Organizer-owned link</option></select></label>
      {form.application === 'organiser' && <Field label="Organizer application URL" value={form.applicationUrl} onChange={applicationUrl => setForm({ ...form, applicationUrl })} />}
      {!copy && <label>Registration<select value={form.registrationState} onChange={event => setForm({ ...form, registrationState: event.target.value as ExecutiveCohort['registrationState'] })}>
        <option value="closed">Closed</option><option value="open">Open</option></select></label>}
      <Field label="Applications open" type="date" value={form.opens} onChange={opens => setForm({ ...form, opens })} />
      <Field label="Applications close" type="date" value={form.closes} onChange={closes => setForm({ ...form, closes })} />
      <fieldset><legend>Fee tiers</legend>
        <p>Add a name and price for each tier. CoDIN applicants choose a tier when applying.</p>
        {!!legacyFees.length && <div><p>Previously published fee table</p>
          <ul>{legacyFees.map((tier, index) => <li key={index}>{tier.category} · {tier.fee}</li>)}</ul>
          {canImportFees && <button type="button" className="executive-secondary-action"
            onClick={() => setForm({ ...form, feeTiers: importedFees })}>Use these as fee tiers</button>}
        </div>}
        {(form.feeTiers || []).map((tier, index, tiers) => <div className="executive-editor-row" key={index}>
          <Field label={`Tier ${index + 1} name`} value={tier.label} required onChange={label =>
            setForm({ ...form, feeTiers: tiers.map((item, position) => position === index ? { ...item, label } : item) })} />
          <Field label={`Tier ${index + 1} amount (INR)`} type="number" value={tier.amount} required onChange={amount =>
            setForm({ ...form, feeTiers: tiers.map((item, position) => position === index ? { ...item, amount: Number(amount) } : item) })} />
          <button type="button" onClick={() => setForm({ ...form, feeTiers: tiers.filter((_, position) => position !== index) })}>Remove tier</button>
        </div>)}
        <button type="button" onClick={() => setForm({ ...form, feeTiers: [...(form.feeTiers || []), { label: '', amount: 0 }] })}>Add fee tier</button>
      </fieldset>
      <Field label="Cohort fee (INR)"  type="number" value={form.fee} onChange={fee => setForm({ ...form, fee: Number(fee) })} />
      {form.application === 'codin' && (form.fee > 0 || form.feeTiers?.some(tier => tier.amount > 0)) && <RichTextField label="Payment instructions" value={form.paymentInstructions} onBusy={updateUploads}
        onChange={paymentInstructions => setForm(current => ({ ...current, paymentInstructions,
          ...(current.dossier?.registrationCard ? { dossier: { ...current.dossier,
            registrationCard: { ...current.dossier.registrationCard, paymentMarkdown: paymentInstructions } } } : {}),
        }))} />}
    </fieldset>
    {!copy && <fieldset><legend>Certification track courses</legend>
      <Field label="Minimum credits" type="number" value={form.requiredCredits} onChange={requiredCredits => setForm({ ...form, requiredCredits: Number(requiredCredits) })} />
      <Field label="Minimum course count" type="number" value={form.requiredCoursesCount} onChange={requiredCoursesCount => setForm({ ...form, requiredCoursesCount: Number(requiredCoursesCount) })} />
      <Link to="/admin?tab=courses&new=1">Add a course in the LMS ↗</Link>
      {!options.length && <p>Create draft courses in the LMS, then return to assign them here.</p>}
      {options.map(course => <div className="executive-editor-row" key={course._id}>
        <label>{course.title}<select value={selection(form.courses, course._id)} onChange={event => setCourse(course._id, event.target.value)}>
          <option value="none">Not included</option><option value="required">Required</option><option value="optional">Optional</option>
        </select></label>
        <Link to={'/admin?tab=courses&edit=' + encodeURIComponent(course._id)}>Edit course</Link>
        {course.executiveCohortId && <Link to={'/academy/online/' + encodeURIComponent(course.slug) + '?learn=1&context=course'}>Edit modules</Link>}
      </div>)}
    </fieldset>}
    <button className="action" disabled={busy || blocked || uploads > 0}>{busy ? 'Saving…' : uploads ? 'Uploading images…' : copy ? 'Copy to Draft Cohort' : 'Save Cohort'}</button>
  </form>;
}
function selection(courses: CohortCourse[], id: string) {
  const course = courses.find(item => item.courseId === id);
  return course ? course.isOptional ? 'optional' : 'required' : 'none';
}

function Participants({ program, cohort, token }: { key?: string; program: ExecutiveProgram; cohort: ExecutiveCohort; token: string }) {
  const path = '/' + encodeURIComponent(program.slug) + '/cohorts/' + encodeURIComponent(cohort.slug) + '/participants';
  const [people, setPeople] = useState<Participant[]>([]);
  const [person, setPerson] = useState({ email: '', name: '', feeTier: '', paymentConfirmed: false, optional: [] as string[] });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = async (signal?: AbortSignal) => setPeople((await executiveRequest<{ participants: Participant[] }>(path, token, 'GET', undefined, signal)).participants);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [path, token]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      await executiveRequest(path, token, 'POST', person);
      await refresh();
      setMessage('Participant admission saved.');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="executive-editor">
    <h3>Cohort participants</h3>
    {people.map(item => <div className="executive-editor-row" key={item._id}>
      <span>{item.name} · {item.email} · Admission {item.admissionStatus.toLowerCase()} · Payment {item.paymentStatus.toLowerCase()}{item.feeCategory && ' · ' + item.feeCategory}</span>
      <button type="button" onClick={() => setPerson({
        email: item.email, name: item.name, feeTier: cohort.feeTiers?.some(tier => tier.label === item.feeCategory) ? item.feeCategory || '' : '', paymentConfirmed: item.paymentStatus === 'Confirmed',
        optional: cohort.courses.filter(course => course.isOptional && item.executiveCourses?.includes(course.courseId)).map(course => course.courseId),
      })}>Select participant</button></div>)}
    <form onSubmit={submit} className="executive-editor">
      <Field label="Participant email" type="email" required value={person.email} onChange={email => setPerson({ ...person, email })} />
      <Field label="Participant name" value={person.name} onChange={name => setPerson({ ...person, name })} />
      {!!cohort.feeTiers?.length && <label>Participant fee tier<select value={person.feeTier} onChange={event => setPerson({ ...person, feeTier: event.target.value, paymentConfirmed: false })}>
        <option value="">Use recorded or base fee</option>
        {cohort.feeTiers.map(tier => <option key={tier.label} value={tier.label}>{tier.label} · ₹{tier.amount.toLocaleString('en-IN')}</option>)}
      </select></label>}
      {(cohort.fee > 0 || cohort.feeTiers?.some(tier => tier.amount > 0) || people.some(item => item.email === person.email && (item.fee || 0) > 0)) && <label className="executive-check"><input type="checkbox" checked={person.paymentConfirmed}
        onChange={event => setPerson({ ...person, paymentConfirmed: event.target.checked })} /> Fee confirmed by the organizer</label>}
      {cohort.courses.filter(course => course.isOptional).map(course => <label key={course.courseId} className="executive-check">
        <input type="checkbox" checked={person.optional.includes(course.courseId)} onChange={event => setPerson({ ...person, optional: event.target.checked
          ? [...person.optional, course.courseId] : person.optional.filter(id => id !== course.courseId) })} /> {course.title}</label>)}
      <button className="action" disabled={busy}>{busy ? 'Saving…' : 'Confirm admission'}</button>
    </form>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </section>;
}

function applicationStatus(program: ExecutiveProgram, cohort: ExecutiveCohort, now: number) {
  if (program.status !== 'Published' || cohort.status !== 'Published') return 'Unavailable';
  if (cohortApplicationsOpen(cohort, now)) return 'Open';
  if (cohort.registrationState === 'open' && (dateBoundary(cohort.opens) || 0) > now) return 'Scheduled';
  return 'Closed';
}

type GroupNomination = {
  _id: string; organisation: string; contact: string; email: string; groupSize: number;
  cohortTitle: string; note: string; createdAt: string;
};

function NominationInbox({ program, token }: { key?: string; program: ExecutiveProgram; token: string }) {
  const [nominations, setNominations] = useState<GroupNomination[]>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    setLoading(true);
    setError('');
    try {
      setNominations((await executiveRequest<{ nominations: GroupNomination[] }>('/' + encodeURIComponent(program.slug) + '/nominations', token)).nominations);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return <details className="executive-editor" onToggle={event => { if (event.currentTarget.open && !nominations && !loading && !error) void load(); }}>
    <summary>Group nominations</summary>
    <button type="button" className="executive-secondary-action" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh nominations'}</button>
    {error && <p role="alert">{error}</p>}
    {nominations?.length === 0 && <p>No group nominations received.</p>}
    {!!nominations?.length && <ul>{nominations.map(item => <li key={item._id}>
      <strong>{item.organisation}</strong> · {item.groupSize} participants {item.cohortTitle && ' · ' + item.cohortTitle} · {dateLabel(item.createdAt)}
      <p>{item.contact} · <a href={'mailto:' + item.email}>{item.email}</a></p>
      {item.note && <p>{item.note}</p>}
    </li>)}</ul>}
  </details>;
}

function CohortOverview({ program }: { program: ExecutiveProgram }) {
  const now = useLifecycleNow();
  const addUrl = editExecutive(program.slug) + '&new=cohort';
  return <section id="program-cohorts" className="executive-cohort-overview" aria-labelledby="manage-cohorts">
    <div className="executive-editor-row"><h3 id="manage-cohorts">Cohorts &amp; dates</h3>
      <Link className="action" to={addUrl + '#cohort-editor'}>{program.cohorts.length ? 'Add Cohort' : 'Add your first cohort'}</Link></div>
    {!program.cohorts.length ? <p>Set the dates, application window, and courses for the first offering of this program.</p>
      : <div className="executive-cohort-table" role="region" aria-label="Cohort list" tabIndex={0}><table>
        <thead><tr><th scope="col">Cohort</th><th scope="col">Dates</th><th scope="col">Applications</th><th scope="col">Publication</th><th scope="col">Actions</th></tr></thead>
        <tbody>{program.cohorts.map(cohort => <tr key={cohort.slug}>
          <th scope="row">{cohort.title}</th>
          <td>{[cohort.startDate, cohort.endDate].filter(Boolean).map(dateLabel).join(' – ') || 'Dates to be set'}</td>
          <td>{applicationStatus(program, cohort, now)}{(cohort.opens || cohort.closes) && <small>{cohort.opens && 'Opens ' + dateLabel(cohort.opens)}{cohort.opens && cohort.closes && ' · '}{cohort.closes && 'Closes ' + dateLabel(cohort.closes)}</small>}</td>
          <td>{cohort.status}</td>
          <td><div className="executive-cohort-actions">
            <Link to={editExecutive(program.slug, cohort.slug) + '&editor=1'} aria-label={'Edit ' + cohort.title}>Edit</Link>
            <Link to={addUrl + '&copy=' + encodeURIComponent(cohort.slug) + '#cohort-editor'} aria-label={'Duplicate ' + cohort.title}>Duplicate</Link>
            <Link to={cohortPath(program.slug, cohort.slug, program.kind) + '?preview=1'} aria-label={'Preview ' + cohort.title}>Preview</Link>
          </div></td>
        </tr>)}</tbody>
      </table></div>}
  </section>;
}

function dossierRecord(record: ExecutiveProgram | ExecutiveCohort) {
  const isProgram = 'cohorts' in record;
  const saved = record.dossier || {};
  const chapters = [...(saved.subPages || [])];
  for (const section of record.sections || []) {
    if (chapters.some(chapter => chapter.slug === section.slug)) continue;
    const links = (section.links || []).map(link => '[' + link.name.replace(/[\[\]]/g, '') + '](' + encodeURI(link.url) + ')');
    chapters.push({ slug: section.slug, title: section.title, type: 'markdown',
      content: { teaser: section.preview, markdown: [section.markdown, ...links].filter(Boolean).join('\n\n') } });
  }
  if (isProgram) {
    const index = chapters.findIndex(page => page.type === 'course_overview');
    const savedOverview = chapters[index];
    const sharedOverview = { ...(savedOverview || {}), slug: savedOverview?.slug || 'program-modules', title: 'Modules',
      type: 'course_overview', content: { ...savedOverview?.content, modules: programModules(record) } };
    if (index < 0) chapters.unshift(sharedOverview);
    else chapters[index] = sharedOverview;
  }
  return {
    ...saved, _id: record._id, __v: record.__v, slug: record.slug, title: record.title,
    description: isProgram ? record.pitch || record.description : record.description, type: 'W2M Residential Course', isCourse: true,
    status: record.status === 'Published' ? 'Upcoming' : record.status,
    ...(isProgram ? { image: record.image, longDescription: programOverview(record), collaborators: record.partners }
      : { startDate: record.startDate, endDate: record.endDate, location: record.location, fee: record.fee,
          registrationState: record.registrationState, registrationCard: {
            ...saved.registrationCard, buttonLink: record.applicationUrl || saved.registrationCard?.buttonLink,
            paymentMarkdown: saved.registrationCard?.paymentMarkdown || record.paymentInstructions,
          } }),
    subPages: chapters,
  };
}

function SharedW2MEditor({ selected, setup, heading, token, save, close, modulesLink }: {
  key?: string; selected: ExecutiveProgram | ExecutiveCohort; setup: ReactNode; heading: string; token: string;
  modulesLink?: ReactNode; save: (record: any) => Promise<void>; close: () => void;
}) {
  const record = useMemo(() => dossierRecord(selected), [selected]);
  return <EventFormModal isOpen isCourse token={token} heading={heading} setup={setup}
    eventToEdit={record} saveRecord={save} cohortModulesLink={modulesLink} onClose={close} onSuccess={() => {}} />;
}

function ConversionForm({ course, busy, submit }: {
  course: CourseOption; busy: boolean; submit: (title: string, name: string, kind: W2MProgramKind) => void;
}) {
  const [title, setTitle] = useState(course.title);
  const [name, setName] = useState('CoDIN');
  const [kind, setKind] = useState<W2MProgramKind>('residential');
  return <form className="executive-editor" onSubmit={event => { event.preventDefault(); if (!busy) submit(title, name, kind); }}>
    <h3>Convert {course.title} to a program</h3>
    <p>The existing offering becomes the first cohort. Its public link and learning records carry over.</p>
    <Field label="Program title" value={title} onChange={setTitle} required />
    <Field label="Lead organisation" value={name} onChange={setName} required />
    <label>Program setup<select value={kind} onChange={event => setKind(event.target.value as W2MProgramKind)}>
      <option value="residential">Organiser-led Residential program</option>
      <option value="executive">Executive Development Program</option>
    </select></label>
    <button className="action" disabled={busy}>{busy ? 'Converting…' : 'Convert course'}</button>
    <Link to={executiveManage}>Cancel</Link>
  </form>;
}

export default function ExecutiveProgramEditor({ token, courses }: { token: string; courses: CourseOption[] }) {
  const { user } = useAuth();
  const draftScope = 'codin:executive-draft:' + (user?.email || user?.id || 'editor') + ':';
  const [query, setQuery] = useSearchParams();
  const [programs, setPrograms] = useState<ExecutiveProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const slug = query.get('program');
  const selected = query.get('cohort');
  const program = programs.find(item => item.slug === slug);
  const cohort = program?.cohorts.find(item => item.slug === selected);
  const mode = query.get('new');
  const starter: W2MProgramKind = query.get('starter') === 'residential' ? 'residential' : 'executive';
  const conversion = courses.find(item => item._id === query.get('convert'));
  const source = program?.cohorts.find(item => item.slug === query.get('copy'));
  const refresh = async (signal?: AbortSignal) => setPrograms((await executiveRequest<{ programs: ExecutiveProgram[] }>('/manage', token, 'GET', undefined, signal)).programs);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch(failure => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);
  async function save(form: ExecutiveProgram | ExecutiveCohort, committed: () => void, cohortRecord = false) {
    setBusy(true); setError(''); setNotice('');
    const path = cohortRecord ? '/' + encodeURIComponent(program!.slug) + '/cohorts' + (form.slug ? '/' + encodeURIComponent(form.slug) : '')
      : form.slug ? '/' + encodeURIComponent(form.slug) : '';
    try {
      const result = await executiveRequest<{ program?: ExecutiveProgram; cohort?: ExecutiveCohort }>(path, token, form.slug ? 'PUT' : 'POST', form);
      committed();
      await refresh();
      const next = new URLSearchParams({ tab: 'certifications', kind: 'executive', program: result.program?.slug || program!.slug });
      if (result.cohort) next.set('cohort', result.cohort.slug);
      setQuery(next);
      window.dispatchEvent(new Event('codin-content-updated'));
      setNotice(result.program && !form.slug ? 'Program saved. You can now add your first cohort.' : 'Changes saved.');
      return true;
    } catch (failure) { setError((failure as Error).message); return false; }
    finally { setBusy(false); }
  }
  async function saveDossier(record: any) {
    if (!program) return;
    const selected = cohort || program;
    const status = ['Draft', 'Archived'].includes(record.status) ? record.status : 'Published';
    const modules = record.subPages?.find((page: any) => page.type === 'course_overview')?.content?.modules;
    const dossier: W2MDossier = { ...record, subPages: [
      ...(record.subPages || []).filter((page: any) => page.type !== 'course_overview'),
      ...(selected.dossier?.subPages || []).filter(page => page.type === 'course_overview'),
    ] };
    const payload = cohort
      ? { ...cohort, title: record.title, description: record.description, startDate: record.startDate, endDate: record.endDate,
          location: record.location, fee: cohort.fee, registrationState: record.registrationState, status, dossier, sections: [],
          application: /^https?:\/\//i.test(record.registrationCard?.buttonLink || '') ? 'organiser' : 'codin',
          applicationUrl: record.registrationCard?.buttonLink || '', paymentInstructions: record.registrationCard?.paymentMarkdown }
      : { ...program, title: record.title, pitch: record.description, description: record.longDescription, image: record.image, status,
          ...(Array.isArray(modules) && JSON.stringify(modules) !== JSON.stringify(programModules(program)) ? { modules } : {}),
          partners: record.collaborators, dossier, sections: [] };
    const path = '/' + encodeURIComponent(program.slug) + (cohort ? '/cohorts/' + encodeURIComponent(cohort.slug) : '');
    await executiveRequest(path, token, 'PUT', { ...payload, __v: selected.__v });
    await refresh();
    window.dispatchEvent(new Event('codin-content-updated'));
    setNotice(cohort ? 'Cohort details saved.' : 'Program details saved.');
  }

  async function convert(course: CourseOption, title: string, organisation: string, kind: W2MProgramKind) {
    setBusy(true); setError('');
    try {
      const result = await executiveRequest<{ program: ExecutiveProgram; cohort: ExecutiveCohort }>('/convert-residential', token, 'POST',
        { courseId: course._id, __v: course.__v || 0, title, organiser: { name: organisation }, kind });
      await refresh();
      setQuery(new URLSearchParams({ tab: 'certifications', kind: 'executive', program: result.program.slug, cohort: result.cohort.slug }));
      window.dispatchEvent(new Event('codin-content-updated'));
      setNotice('Course converted. Its existing link, registrations, and learning records are retained.');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  const settings = (form: ReactNode) => <>{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{form}</>;
  const openEditor = (form: ReactNode, selected: ExecutiveProgram | ExecutiveCohort, heading: string) =>
    <SharedW2MEditor key={selected.slug + ':' + ('cohorts' in selected ? 'program' : 'cohort')} selected={selected} token={token}
      heading={heading} setup={settings(form)} save={saveDossier}
      modulesLink={cohort && <Link className="executive-editor-link" to={editExecutive(program!.slug) + '&editor=1'}>Edit shared program modules</Link>}
      close={() => setQuery(new URLSearchParams({ tab: 'certifications', kind: 'executive', program: program!.slug, ...(cohort ? { cohort: cohort.slug } : {}) }))} />;

  return <section className="executive-admin">
    <div className="section-title"><h2>Executive Development Programs</h2><Link to={executiveDirectory}>View directory ↗</Link></div>
    <Link className="action" to={executiveManage + '&new=1'}>Add Program</Link>
    {loading && <p role="status">Loading programs…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {conversion ? <ConversionForm course={conversion} busy={busy} submit={(title, name, kind) => convert(conversion, title, name, kind)} />
      : mode === '1' ? <ProgramForm key={starter} initial={{ ...blankProgram, kind: starter }} busy={busy} submit={save} programs={programs} draftKey={draftScope + 'program:new:' + starter} />
      : program ? <>
        <nav className="executive-editor-row" aria-label="Manage program"><Link to={editExecutive(program.slug) + '&editor=1'}>Edit Program</Link>
          <Link to={programPath(program.slug, program.kind) + '?preview=1'}>Preview program</Link>
          {program.status !== 'Draft' && <Link to={programPath(program.slug, program.kind)}>View program ↗</Link>}</nav>
        <CohortOverview program={program} />
        <NominationInbox key={program.slug} program={program} token={token} />
        {cohort || mode === 'cohort' ? <>
          {(() => {
            const form = <CohortForm key={cohort ? cohort.slug + ':' + cohort.__v : (source?.slug || 'new-cohort')} initial={cohort || { ...blankCohort, copiedFrom: source?.slug }}
              program={program} courses={courses} busy={busy} submit={(form, committed) => save(form, committed, true)}
              draftKey={draftScope + 'cohort:' + program.slug + ':' + (cohort?.slug || 'new:' + (source?.slug || 'empty'))} />;
            return cohort && query.get('editor') === '1' ? openEditor(<>{form}<Participants key={cohort.slug} cohort={cohort} program={program} token={token} /></>, cohort, 'Edit cohort') : cohort ? <>
              <Link className="action" to={editExecutive(program.slug, cohort.slug) + '&editor=1'}>Open W2M editor</Link>
              {program.status !== 'Draft' && cohort.status !== 'Draft' && <Link to={cohortPath(program.slug, cohort.slug, program.kind)}>View cohort ↗</Link>}
            </> : form;
          })()}
        </> : query.get('editor') === '1' ? openEditor(<ProgramForm key={program.slug + ':' + program.__v} initial={program} busy={busy} submit={save}
          programs={programs} draftKey={draftScope + 'program:' + program.slug} />, program, 'Edit program')
          : <Link className="action" to={editExecutive(program.slug) + '&editor=1'}>Open W2M editor</Link>}
      </> : <ul>{programs.map(item => <li key={item.slug}><Link to={editExecutive(item.slug)}>{item.title}</Link> · {item.status}</li>)}</ul>}
    {program && <Link to={executiveManage}>All executive programs</Link>}
  </section>;
}
