import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getEffectiveStatus } from '../lib/courseStatus';
import { useLifecycleNow } from '../lib/lifecycleClock';
import { cohortApplicationsOpen, cohortPath, executiveApi, executiveDirectory, programPath, type ExecutiveCohort, type ExecutiveProgram, type Organisation } from '../lib/executivePrograms';
import brandLogo from '../components/brand-logo.png';
import { dateLabel, useSiteData } from './data';
import { Arrow, Badge, Empty, Heading, Image, RichText, SmartLink } from './ui';
import { learningHref } from './layout/learningAccess';
import './theme/executive-programs.css';

export const executiveManage = '/admin?tab=certifications&kind=executive';
export const editExecutive = (slug: string, cohort?: string) => executiveManage + '&program=' + encodeURIComponent(slug)
  + (cohort ? '&cohort=' + encodeURIComponent(cohort) : '');

export async function executiveRequest<T>(path = '', token?: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(executiveApi + path, {
    method, signal,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result as T;
}

function Mark({ organisation }: { organisation: Organisation }) {
  const logo = organisation.logo || (/^codin$/i.test(organisation.name) ? brandLogo : '');
  return <SmartLink to={organisation.website} className="executive-mark">
    {logo && <Image src={logo} alt="" />}<span>{organisation.name}</span>
  </SmartLink>;
}

function Partners({ organisations }: { organisations: Organisation[] }) {
  return <ul className="executive-partners">{organisations.map((organisation, index) =>
    <li key={organisation.name + index}><Mark organisation={organisation} /></li>)}</ul>;
}

function ProgramCards({ programs }: { programs: ExecutiveProgram[] }) {
  return <div className="executive-cards">{programs.map(program => <article className="executive-card" key={program.slug}>
    {program.image && <Link to={programPath(program.slug)} tabIndex={-1} aria-hidden="true"><Image src={program.image} alt="" /></Link>}
    <div>
      <p className="eyebrow">{program.organiser.name}</p>
      <h3><Link to={programPath(program.slug)}>{program.title} <Arrow /></Link></h3>
      {program.description && <p>{program.description}</p>}
      {!!program.partners.length && <><p className="eyebrow">In partnership with</p><Partners organisations={program.partners} /></>}
    </div>
  </article>)}</div>;
}

export function ExecutiveSpotlight({ academy = false }: { academy?: boolean }) {
  const { data } = useSiteData();
  const programs = (data.executivePrograms || []) as ExecutiveProgram[];
  const featured = programs.filter(program => program.featured && program.status === 'Published').slice(0, 3);
  const choices = academy && !featured.length ? programs.slice(0, 3) : featured;
  if (!choices.length && !academy) return null;
  return <section className="page-section executive-spotlight">
    <div className="section-title"><h2>Executive Development Programs</h2>
      <Link to={executiveDirectory}>Explore programs <Arrow /></Link></div>
    {!!choices.length && <ProgramCards programs={choices} />}
  </section>;
}

export function ExecutiveDirectory() {
  const { data, loading, errors, refresh } = useSiteData();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const programs = ((data.executivePrograms || []) as ExecutiveProgram[]).filter(program =>
    [program.title, program.description, program.organiser.name, ...program.partners.map(partner => partner.name)]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <Heading eyebrow="W2M Academy" title="Executive Development Programs" intro="Explore blended programs led by partner organisations and CoDIN." />
    <section className="page-section executive-spotlight">
      {['admin', 'superadmin'].includes(user?.role || '') && <Link className="action" to={executiveManage + '&new=1'}>Add Program</Link>}
      <label className="search-control">Find a program<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      {loading ? <p role="status">Loading programs…</p> : errors.includes('executivePrograms')
        ? <p role="status">Programs are temporarily unavailable. <button onClick={refresh}>Try again</button></p>
        : programs.length ? <ProgramCards programs={programs} /> : <Empty>{query ? 'No programs match your search.' : 'No executive programs have been published yet.'}</Empty>}
    </section>
  </>;
}

const formatDates = (cohort: ExecutiveCohort) => [dateLabel(cohort.startDate), dateLabel(cohort.endDate)].filter(Boolean).join(' – ');
const feeLabel = (fee: number) => fee ? '₹' + fee.toLocaleString('en-IN') : 'Free';

function CohortCards({ program, now, preview }: { program: ExecutiveProgram; now: number; preview?: boolean }) {
  const cohorts = [...program.cohorts].sort((a, b) => {
    const order = (item: ExecutiveCohort) => ({ Upcoming: 1, Ongoing: 2, Completed: 3, Archived: 4, Draft: 5 })[getEffectiveStatus(item, now)];
    const priority = Number(cohortApplicationsOpen(b, now)) - Number(cohortApplicationsOpen(a, now));
    const status = order(a) - order(b);
    if (priority || status) return priority || status;
    return order(a) >= 3 ? (b.startDate || '').localeCompare(a.startDate || '') : (a.startDate || '').localeCompare(b.startDate || '');
  });
  return <div className="executive-cohort-list">{cohorts.length ? cohorts.map(cohort => <article key={cohort.slug}>
    <Badge status={getEffectiveStatus(cohort, now)} />
    <h3><Link to={cohortPath(program.slug, cohort.slug) + (preview ? '?preview=1' : '')}>{cohort.title} <Arrow /></Link></h3>
    {formatDates(cohort) && <p>{formatDates(cohort)}</p>}
    {cohortApplicationsOpen(cohort, now) && <p>Applications open</p>}
  </article>) : <Empty>Cohort dates will be published here.</Empty>}</div>;
}

type Participant = { admissionStatus: string; paymentStatus: string; executiveCourses?: string[] };

function Apply({ program, cohort, preview }: { key?: string; program: ExecutiveProgram; cohort: ExecutiveCohort; preview?: boolean }) {
  const { user, setShowModal } = useAuth();
  const now = useLifecycleNow();
  const token = user?.token;
  const path = '/' + encodeURIComponent(program.slug) + '/cohorts/' + encodeURIComponent(cohort.slug);
  const [participant, setParticipant] = useState<Participant>();
  const [optional, setOptional] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setParticipant(undefined);
    if (!token || preview) return;
    const controller = new AbortController();
    executiveRequest<{ participant?: Participant }>(path + '/me', token, 'GET', undefined, controller.signal)
      .then(result => setParticipant(result.participant)).catch(() => {});
    return () => controller.abort();
  }, [path, token, preview]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (preview) { event.stopPropagation(); return; }
    if (!token) { setShowModal(true); return; }
    setBusy(true);
    setError('');
    try { setParticipant((await executiveRequest<{ participant: Participant }>(path + '/apply', token, 'POST', { optional })).participant); }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  const admitted = participant?.admissionStatus === 'Confirmed' && participant.paymentStatus === 'Confirmed';
  const open = program.status === 'Published' && cohortApplicationsOpen(cohort, now);
  return <section className="executive-panel" id="apply">
    <h2>{admitted ? 'Your courses' : 'Applications'}</h2>
    {participant ? admitted ? <ul>{cohort.courses.filter(course => participant.executiveCourses?.includes(course.courseId)).map(course =>
      <li key={course.courseId}><Link to={learningHref(course.slug || '', 'course', 'academy')}>{course.title} <Arrow /></Link></li>)}</ul>
      : <><p role="status">{participant.admissionStatus === 'Pending' ? 'Application received. Admission is pending.' : 'Admission confirmed. Fee confirmation is pending.'}</p>
        {participant.admissionStatus === 'Confirmed' && cohort.paymentInstructions && <RichText text={cohort.paymentInstructions} />}</>
      : !open ? <p>Applications are currently closed.</p>
      : cohort.application === 'organiser' ? preview ? <button className="action" disabled>Apply with {program.organiser.name} <Arrow /></button> : <SmartLink className="action" to={cohort.applicationUrl}>Apply with {program.organiser.name} <Arrow /></SmartLink>
      : <form onSubmit={submit}>
        {cohort.courses.some(course => course.isOptional) && <fieldset><legend>Choose optional courses</legend>
          {cohort.courses.filter(course => course.isOptional).map(course => <label key={course.courseId}><input type="checkbox"
            checked={optional.includes(course.courseId)} onChange={event => setOptional(event.target.checked
              ? [...optional, course.courseId] : optional.filter(id => id !== course.courseId))} /> {course.title} ({course.credits || 0} credits)</label>)}
          <p>Minimum {cohort.requiredCoursesCount || 0} courses and {cohort.requiredCredits || 0} credits across required and optional courses.</p>
        </fieldset>}
        <button className="action" disabled={busy || preview}>{busy ? 'Submitting…' : token && !preview ? 'Submit application' : 'Sign in to apply'}</button>
        {error && <p role="alert">{error}</p>}
      </form>}
  </section>;
}

function CohortFacts({ cohort, heading }: { cohort: ExecutiveCohort; heading?: string }) {
  const facts = [
    ['Dates', formatDates(cohort)],
    ['Application deadline', dateLabel(cohort.closes)],
    ['Fee', typeof cohort.fee === 'number' ? feeLabel(cohort.fee) : ''],
    ['Delivery', [cohort.deliveryFormat, cohort.location].filter(Boolean).join(' · ')],
  ].filter(([, value]) => value);
  if (!facts.length) return null;
  return <div className="executive-next-cohort">
    {heading && <h2>{heading}</h2>}
    <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </div>;
}

function SignInLink() {
  const { setShowModal } = useAuth();
  return <button type="button" onClick={() => setShowModal(true)}>Sign in</button>;
}

export default function ExecutiveDetail() {
  const { program: slug = '', cohort: cohortSlug } = useParams();
  const { user, restoringSession } = useAuth();
  const [query] = useSearchParams();
  const preview = query.get('preview') === '1';
  const token = preview ? user?.token : undefined;
  const previewWaiting = preview && restoringSession && !token;
  const loadKey = JSON.stringify([slug, cohortSlug, preview, token]);
  const [loaded, setLoaded] = useState<{ key: string; program?: ExecutiveProgram; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    if (previewWaiting) return;
    const path = '/' + encodeURIComponent(slug) + (preview ? '/preview' + (cohortSlug ? '?' + new URLSearchParams({ cohort: cohortSlug }) : '')
      : cohortSlug ? '/cohorts/' + encodeURIComponent(cohortSlug) : '');
    setLoaded(undefined);
    executiveRequest<{ program: ExecutiveProgram }>(path, token, 'GET', undefined, controller.signal)
      .then(result => setLoaded({ key: loadKey, program: result.program }))
      .catch(error => { if (!controller.signal.aborted) setLoaded({ key: loadKey, error: error.message }); });
    return () => controller.abort();
  }, [slug, cohortSlug, preview, token, previewWaiting, loadKey]);
  useEffect(() => {
    if (loaded?.key !== loadKey || !loaded.program) return;
    const program = loaded.program;
    const previous = document.title;
    const cohort = program.cohorts.find(item => item.slug === cohortSlug);
    document.title = [cohort?.title, program.title, program.organiser.name].filter(Boolean).join(' · ');
    return () => { document.title = previous; };
  }, [loaded, loadKey, cohortSlug]);
  if (loaded?.key !== loadKey) return <p className="loading-state" role="status">Loading program…</p>;
  const saved = loaded.program;
  const program = saved && preview && saved.status === 'Draft' ? { ...saved, status: 'Published' } : saved;
  const selected = program?.cohorts.find(item => item.slug === cohortSlug);
  const cohort = selected && preview && selected.status === 'Draft' ? { ...selected, status: 'Published' } : selected;
  if (!program || (cohortSlug && !cohort)) return <Heading eyebrow="Executive Development Programs"
    title="This page is unavailable" intro={<>{loaded.error && <p>{loaded.error}</p>}<Link to={executiveDirectory}>Browse executive programs <Arrow /></Link></>} />;
  return <ExecutiveProgramPage program={program} cohort={cohort} preview={preview} />;
}

export function ExecutiveProgramPage({ program, cohort, preview = false, inline = false }: {
  program: ExecutiveProgram; cohort?: ExecutiveCohort; preview?: boolean; inline?: boolean;
}) {
  const { user } = useAuth();
  const now = useLifecycleNow();
  const suffix = preview ? '?preview=1' : '';
  const canEdit = ['admin', 'superadmin'].includes(user?.role || '');
  const upcoming = program.status === 'Published' ? program.cohorts.filter(item => getEffectiveStatus(item, now) === 'Upcoming')
    .sort((a, b) => (a.startDate || '9999').localeCompare(b.startDate || '9999')) : [];
  const open = program.status === 'Published' ? program.cohorts.filter(item => cohortApplicationsOpen(item, now))
    .sort((a, b) => (a.startDate || '9999').localeCompare(b.startDate || '9999'))[0] : undefined;
  const next = open || upcoming[0];
  const sections = [
    ['audience', 'Who should attend', program.audience], ['outcomes', 'What you’ll take away', program.outcomes],
    ['credential', 'Credential', program.credential], ['curriculum', 'Curriculum', program.curriculum],
    ['delivery', 'How you’ll learn', program.delivery], ['admissions', 'Admissions and fees', program.admissions],
    ['faq', 'Frequently asked questions', program.faq], ['contact', 'Contact', program.contact],
  ];
  const organisations = [program.organiser, ...program.partners];
  const codinCredited = organisations.some(organisation => /^codin$|^council for diversity and innovation$/i.test(organisation.name));
  const title = (cohort ? cohort.title : program.title) || (cohort ? 'Untitled cohort' : 'Untitled program');
  return <div className="executive-site" style={{ '--executive-accent': program.accent || '#338477' } as CSSProperties}
    onClickCapture={inline ? event => {
      const link = (event.target as HTMLElement).closest('a');
      if (link && !link.getAttribute('href')?.startsWith('#')) { event.preventDefault(); event.stopPropagation(); }
    } : undefined}>
    {preview && <div className="executive-preview-banner">{inline ? 'Preview of your unsaved edits. Links and applications are disabled here.' : 'Preview of the saved page. Applications are disabled here.'}
      {!inline && <Link to={editExecutive(program.slug, cohort?.slug)}>Back to editor</Link>}</div>}
    <header className="executive-header">
      <div><span className="eyebrow">Run by</span><Mark organisation={program.organiser} /></div>
      <nav aria-label="Program navigation">
        {!cohort && <><a href="#program-overview">Overview</a>{!!program.instructors.length && <a href="#instructors">Instructors</a>}<a href="#cohorts">Cohorts</a></>}
        {cohort && <><Link to={programPath(program.slug) + suffix}>Program overview</Link><a href="#cohort-curriculum">Courses</a><a href="#apply">Applications</a></>}
        {canEdit && !preview && <Link to={editExecutive(program.slug, cohort?.slug)}>Edit {cohort ? 'Cohort' : 'Program'}</Link>}
        {!preview && (user ? <Link to="/profile">My learning</Link> : <SignInLink/>)}
      </nav>
    </header>
    <section className="executive-hero" id="program-overview">
      <div><p className="eyebrow">{cohort ? program.title : 'Executive Development Program'}</p>
        <h1>{title}</h1>
        {(cohort?.description || program.pitch || program.description) && <p>{cohort?.description || program.pitch || program.description}</p>}
        {(cohort || next) && <CohortFacts cohort={(cohort || next)!} heading={!cohort ? next?.title : undefined} />}
        {cohort ? <a className="action" href="#apply">{program.status === 'Published' && cohortApplicationsOpen(cohort, now) ? 'Apply for this cohort' : 'View application details'} <Arrow /></a>
          : next ? <Link className="action" to={cohortPath(program.slug, next.slug) + suffix + (open ? '#apply' : '')}>{open ? 'Apply for ' : 'View '}{next.title} <Arrow /></Link>
          : <a className="action" href={program.cohorts.length || !program.contact ? '#cohorts' : '#contact'}>{program.cohorts.length || !program.contact ? 'Explore cohorts' : 'Program enquiries'} <Arrow /></a>}
      </div>
      {program.image && <Image src={program.image} alt={program.imageAlt || ''} />}
    </section>
    {!!program.partners.length && <section className="executive-panel executive-partner-panel"><h2>In partnership with</h2><Partners organisations={program.partners} /></section>}
    {cohort ? <>
      {cohort.schedule && <section className="executive-panel"><h2>Schedule and delivery</h2><RichText text={cohort.schedule} /></section>}
      <section className="executive-panel" id="cohort-curriculum"><h2>Courses</h2>
        {cohort.courses.length ? <ul className="executive-cohort-list">{cohort.courses.map(course => <li key={course.courseId}>
          <h3>{course.title}</h3><p>{course.isOptional ? 'Optional' : 'Required'} · {course.credits || 0} credits</p>
          {course.description && <RichText text={course.description} />}
        </li>)}</ul> : <Empty>Course details will be published here.</Empty>}
      </section>
      <Apply key={cohort.slug} program={program} cohort={cohort} preview={preview} />
    </> : <>
      {program.description && program.pitch && <section className="executive-panel"><h2>About the program</h2><RichText text={program.description} /></section>}
      {sections.slice(0, 3).map(([id, label, value]) => value && <section className="executive-panel" id={id} key={id}><h2>{label}</h2><RichText text={value} /></section>)}
    </>}
    {!!program.instructors.length && <section className="executive-panel" id="instructors"><h2>Program instructors</h2>
      <div className="executive-instructors">{program.instructors.map((person, index) => <article key={person.name + index}>
        {person.photo && <Image src={person.photo} alt="" />}
        <h3><SmartLink to={person.profile}>{person.name}</SmartLink></h3>
        {(person.role || person.affiliation) && <p>{[person.role, person.affiliation].filter(Boolean).join(' · ')}</p>}
        {person.bio && <RichText text={person.bio} />}
      </article>)}</div>
    </section>}
    {!cohort && <>
      {sections.slice(3).map(([id, label, value]) => value && <section className="executive-panel" id={id} key={id}><h2>{label}</h2><RichText text={value} /></section>)}
      <section className="executive-panel" id="cohorts"><h2>Cohorts</h2>
        <CohortCards program={program.status === 'Published' ? program : { ...program, cohorts: program.cohorts.map(item => ({ ...item, registrationState: 'closed' })) }} now={now} preview={preview} />
      </section>
    </>}
    <footer className="executive-footer"><Mark organisation={program.organiser} />
      <Link to={executiveDirectory}>W2M Academy · Executive Development Programs</Link>
      {!codinCredited && <small>Hosted by CoDIN</small>}
    </footer>
  </div>;
}
