import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { cohortPath, executiveDirectory, programPath, type CohortCourse, type ExecutiveCohort, type ExecutiveProgram } from '../lib/executivePrograms';
import { editExecutive, executiveManage, executiveRequest } from '../site/ExecutivePrograms';

type CourseOption = { _id: string; title: string; slug: string; status: string; storedStatus?: string; executiveCohortId?: string; deleted?: boolean; linkedCerts?: unknown[]; certIds?: unknown[] };
type Participant = { _id: string; name: string; email: string; admissionStatus: string; paymentStatus: string; executiveCourses?: string[] };

const blankProgram: ExecutiveProgram = {
  _id: '', __v: 0, slug: '', title: '', description: '', status: 'Draft', organiser: { name: '' },
  partners: [], instructors: [], cohorts: [],
};
const blankCohort: ExecutiveCohort = {
  _id: '', __v: 0, slug: '', title: '', status: 'Draft', application: 'codin', registrationState: 'closed',
  fee: 0, requiredCredits: 0, requiredCoursesCount: 0, courses: [],
};
const marketingFields = [
  ['description', 'Short description'], ['pitch', 'Hero pitch'], ['audience', 'Who should attend'],
  ['outcomes', 'Learning outcomes'], ['credential', 'Credential'], ['curriculum', 'Curriculum'],
  ['delivery', 'Online and in-person delivery'], ['admissions', 'Admissions and fees'],
  ['faq', 'Frequently asked questions'], ['contact', 'Program contact'],
] as const;
const partnerFields = [['name', 'Name'], ['logo', 'Logo URL'], ['website', 'Website URL']] as const;
const instructorFields = [['name', 'Name'], ['role', 'Role'], ['affiliation', 'Affiliation'], ['photo', 'Photo URL'], ['profile', 'Profile URL'], ['bio', 'Biography']] as const;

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

function ProgramForm({ initial, submit, busy }: { key?: string; initial: ExecutiveProgram; submit: (program: ExecutiveProgram) => void; busy: boolean }) {
  const [form, setForm] = useState(initial);
  return <form className="executive-editor" onSubmit={event => { event.preventDefault(); submit(form); }}>
    <h3>{initial.slug ? 'Edit Program' : 'Add Program'}</h3>
    <Field label="Program title" required value={form.title} onChange={title => setForm({ ...form, title })} />
    <Publication value={form.status} onChange={status => setForm({ ...form, status })} />
    <fieldset><legend>Primary organisation</legend>
      {partnerFields.map(([key, label]) => <Field key={key} label={'Primary organisation ' + label.toLowerCase()} value={form.organiser[key]}
        onChange={value => setForm({ ...form, organiser: { ...form.organiser, [key]: value } })} />)}
      <Field label="Brand accent color (hex)" value={form.accent} onChange={accent => setForm({ ...form, accent })} />
      <Field label="Hero image URL" value={form.image} onChange={image => setForm({ ...form, image })} />
      <Field label="Hero image description" value={form.imageAlt} onChange={imageAlt => setForm({ ...form, imageAlt })} />
    </fieldset>
    <label className="executive-check"><input type="checkbox" checked={!!form.featured} onChange={event => setForm({ ...form, featured: event.target.checked })} /> Feature on the homepage</label>
    {marketingFields.map(([key, label]) => <label key={key}>{label}<textarea value={form[key] || ''} onChange={event => setForm({ ...form, [key]: event.target.value })} /></label>)}
    <fieldset><legend>Partner organisations</legend>
      {form.partners.map((partner, index) => <fieldset key={index}><legend>Partner {index + 1}</legend>
        {partnerFields.map(([key, label]) => <Field key={key} label={label} value={partner[key]}
          onChange={value => setForm({ ...form, partners: form.partners.map((item, position) => position === index ? { ...item, [key]: value } : item) })} />)}
        <button type="button" onClick={() => setForm({ ...form, partners: form.partners.filter((_, position) => position !== index) })}>Remove partner</button>
      </fieldset>)}
      <button type="button" onClick={() => setForm({ ...form, partners: [...form.partners, { name: '' }] })}>Add partner</button>
    </fieldset>
    <fieldset><legend>Program instructors</legend>
      {form.instructors.map((person, index) => <fieldset key={index}><legend>Instructor {index + 1}</legend>
        {instructorFields.map(([key, label]) => <Field key={key} label={label} value={person[key]}
          onChange={value => setForm({ ...form, instructors: form.instructors.map((item, position) => position === index ? { ...item, [key]: value } : item) })} />)}
        <button type="button" onClick={() => setForm({ ...form, instructors: form.instructors.filter((_, position) => position !== index) })}>Remove instructor</button>
      </fieldset>)}
      <button type="button" onClick={() => setForm({ ...form, instructors: [...form.instructors, { name: '' }] })}>Add instructor</button>
    </fieldset>
    <button className="action" disabled={busy}>{busy ? 'Saving…' : 'Save Program'}</button>
  </form>;
}

function CohortForm({ initial, program, courses, submit, busy }: {
  key?: string; initial: ExecutiveCohort; program: ExecutiveProgram; courses: CourseOption[]; submit: (cohort: ExecutiveCohort) => void; busy: boolean;
}) {
  const [form, setForm] = useState(initial);
  const copy = !initial.slug && !!form.copiedFrom;
  const options = courses.filter(course => !course.deleted && (course.executiveCohortId
    ? course.executiveCohortId === initial._id
    : (course.storedStatus || course.status) === 'Draft' && !course.linkedCerts?.length && !course.certIds?.length));
  const setCourse = (courseId: string, selection: string) => {
    const remaining = form.courses.filter(course => course.courseId !== courseId);
    setForm({ ...form, courses: selection === 'none' ? remaining : [...remaining, { courseId, isOptional: selection === 'optional' }] });
  };
  return <form className="executive-editor" onSubmit={event => { event.preventDefault(); submit(form); }}>
    <h3>{initial.slug ? 'Edit Cohort' : 'Add Cohort'}</h3>
    <Field label="Cohort title" required value={form.title} onChange={title => setForm({ ...form, title })} />
    {!initial.slug && !!program.cohorts.length && <label>Course setup<select value={form.copiedFrom || ''} onChange={event => setForm({ ...form, copiedFrom: event.target.value })}>
      <option value="">Start with an empty cohort</option>
      {program.cohorts.map(cohort => <option key={cohort.slug} value={cohort.slug}>Copy courses from {cohort.title}</option>)}
    </select></label>}
    {!copy && <Publication value={form.status} onChange={status => setForm({ ...form, status })} />}
    <label>Cohort description<textarea value={form.description || ''} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
    <fieldset><legend>Dates and delivery</legend>
      <Field label="Starts" type="date" value={form.startDate} onChange={startDate => setForm({ ...form, startDate })} />
      <Field label="Ends" type="date" value={form.endDate} onChange={endDate => setForm({ ...form, endDate })} />
      <Field label="Venue or delivery format" value={form.location} onChange={location => setForm({ ...form, location })} />
      <label>Schedule and delivery details<textarea value={form.schedule || ''} onChange={event => setForm({ ...form, schedule: event.target.value })} /></label>
    </fieldset>
    <fieldset><legend>Applications</legend>
      <label>Application method<select value={form.application} onChange={event => setForm({ ...form, application: event.target.value as ExecutiveCohort['application'] })}>
        <option value="codin">CoDIN registration</option><option value="organiser">Organizer-owned link</option></select></label>
      {form.application === 'organiser' && <Field label="Organizer application URL" value={form.applicationUrl} onChange={applicationUrl => setForm({ ...form, applicationUrl })} />}
      {!copy && <label>Registration<select value={form.registrationState} onChange={event => setForm({ ...form, registrationState: event.target.value as ExecutiveCohort['registrationState'] })}>
        <option value="closed">Closed</option><option value="open">Open</option></select></label>}
      <Field label="Applications open" type="date" value={form.opens} onChange={opens => setForm({ ...form, opens })} />
      <Field label="Applications close" type="date" value={form.closes} onChange={closes => setForm({ ...form, closes })} />
      <Field label="Cohort fee (INR)" type="number" value={form.fee} onChange={fee => setForm({ ...form, fee: Number(fee) })} />
      {form.application === 'codin' && !!form.fee && <label>Payment instructions<textarea value={form.paymentInstructions || ''} onChange={event => setForm({ ...form, paymentInstructions: event.target.value })} /></label>}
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
    <button className="action" disabled={busy}>{busy ? 'Saving…' : copy ? 'Copy to Draft Cohort' : 'Save Cohort'}</button>
  </form>;
}
function selection(courses: CohortCourse[], id: string) {
  const course = courses.find(item => item.courseId === id);
  return course ? course.isOptional ? 'optional' : 'required' : 'none';
}

function Participants({ program, cohort, token }: { key?: string; program: ExecutiveProgram; cohort: ExecutiveCohort; token: string }) {
  const path = '/' + encodeURIComponent(program.slug) + '/cohorts/' + encodeURIComponent(cohort.slug) + '/participants';
  const [people, setPeople] = useState<Participant[]>([]);
  const [person, setPerson] = useState({ email: '', name: '', paymentConfirmed: false, optional: [] as string[] });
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
      <span>{item.name} · {item.email} · Admission {item.admissionStatus.toLowerCase()} · Payment {item.paymentStatus.toLowerCase()}</span>
      <button type="button" onClick={() => setPerson({
        email: item.email, name: item.name, paymentConfirmed: item.paymentStatus === 'Confirmed',
        optional: cohort.courses.filter(course => course.isOptional && item.executiveCourses?.includes(course.courseId)).map(course => course.courseId),
      })}>Select participant</button></div>)}
    <form onSubmit={submit} className="executive-editor">
      <Field label="Participant email" type="email" required value={person.email} onChange={email => setPerson({ ...person, email })} />
      <Field label="Participant name" value={person.name} onChange={name => setPerson({ ...person, name })} />
      {!!cohort.fee && <label className="executive-check"><input type="checkbox" checked={person.paymentConfirmed}
        onChange={event => setPerson({ ...person, paymentConfirmed: event.target.checked })} /> Fee confirmed by the organizer</label>}
      {cohort.courses.filter(course => course.isOptional).map(course => <label key={course.courseId} className="executive-check">
        <input type="checkbox" checked={person.optional.includes(course.courseId)} onChange={event => setPerson({ ...person, optional: event.target.checked
          ? [...person.optional, course.courseId] : person.optional.filter(id => id !== course.courseId) })} /> {course.title}</label>)}
      <button className="action" disabled={busy}>{busy ? 'Saving…' : 'Confirm admission'}</button>
    </form>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </section>;
}

export default function ExecutiveProgramEditor({ token, courses }: { token: string; courses: CourseOption[] }) {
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
  const refresh = async (signal?: AbortSignal) => setPrograms((await executiveRequest<{ programs: ExecutiveProgram[] }>('/manage', token, 'GET', undefined, signal)).programs);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch(failure => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);
  async function save(form: ExecutiveProgram | ExecutiveCohort, cohortRecord = false) {
    setBusy(true); setError(''); setNotice('');
    const path = cohortRecord ? '/' + encodeURIComponent(program!.slug) + '/cohorts' + (form.slug ? '/' + encodeURIComponent(form.slug) : '')
      : form.slug ? '/' + encodeURIComponent(form.slug) : '';
    try {
      const result = await executiveRequest<{ program?: ExecutiveProgram; cohort?: ExecutiveCohort }>(path, token, form.slug ? 'PUT' : 'POST', form);
      await refresh();
      const next = new URLSearchParams({ tab: 'certifications', kind: 'executive', program: result.program?.slug || program!.slug });
      if (result.cohort) next.set('cohort', result.cohort.slug);
      setQuery(next);
      window.dispatchEvent(new Event('codin-content-updated'));
      setNotice('Changes saved.');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="executive-admin">
    <div className="section-title"><h2>Executive Development Programs</h2><Link to={executiveDirectory}>View directory ↗</Link></div>
    <Link className="action" to={executiveManage + '&new=1'}>Add Program</Link>
    {loading && <p role="status">Loading programs…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {mode === '1' ? <ProgramForm key="new" initial={blankProgram} busy={busy} submit={save} />
      : program ? <>
        <nav className="executive-editor-row" aria-label="Manage program"><Link to={editExecutive(program.slug)}>Edit Program</Link>
          <Link to={editExecutive(program.slug) + '&new=cohort'}>Add Cohort</Link>
          {program.status !== 'Draft' && <Link to={programPath(program.slug)}>View program ↗</Link>}</nav>
        {!!program.cohorts.length && <ul>{program.cohorts.map(item => <li key={item.slug}><Link to={editExecutive(program.slug, item.slug)}>{item.title}</Link> · {item.status}</li>)}</ul>}
        {cohort || mode === 'cohort' ? <>
          <CohortForm key={cohort ? cohort.slug + ':' + cohort.__v : 'new-cohort'} initial={cohort || { ...blankCohort, copiedFrom: program.cohorts[0]?.slug }}
            program={program} courses={courses} busy={busy} submit={form => save(form, true)} />
          {cohort && <>
            {program.status !== 'Draft' && cohort.status !== 'Draft' && <Link to={cohortPath(program.slug, cohort.slug)}>View cohort ↗</Link>}
            <Participants key={cohort.slug} cohort={cohort} program={program} token={token} />
          </>}
        </> : <ProgramForm key={program.slug + ':' + program.__v} initial={program} busy={busy} submit={save} />}
      </> : <ul>{programs.map(item => <li key={item.slug}><Link to={editExecutive(item.slug)}>{item.title}</Link> · {item.status}</li>)}</ul>}
    {program && <Link to={executiveManage}>All executive programs</Link>}
  </section>;
}
