import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ConnectedWriting from '../features/writing/ConnectedWriting';
import { getEffectiveStatus } from '../lib/courseStatus';
import { useLifecycleNow } from '../lib/lifecycleClock';
import { cohortApplicationsOpen, cohortPath, executiveApi, executiveDirectory, nextScheduledCohort, programPath, type ExecutiveCohort, type ExecutiveProgram, type Organisation } from '../lib/executivePrograms';
import brandLogo from '../components/brand-logo.png';
import { dateLabel, useSiteData } from './data';
import { eventParticipationActions } from './eventParticipation';
import { Arrow, Badge, Empty, Heading, Image, RichText, SmartLink } from './ui';
import { learningHref } from './layout/learningAccess';
import RecordExperience, { type RecordSection } from './layout/RecordExperience';
import RecordContent from './layout/RecordContent';
import ExecutiveLandingDetails, { ExecutiveFaculty } from './ExecutiveLandingDetails';
import './theme/executive-programs.css';
import './theme/executive-landing.css';

export const executiveManage = '/admin?tab=certifications&kind=executive';
export const editExecutive = (slug: string, cohort?: string) => executiveManage + '&program=' + encodeURIComponent(slug)
  + (cohort ? '&cohort=' + encodeURIComponent(cohort) : '');
export const manageExecutiveCohorts = (slug: string) => editExecutive(slug) + '#program-cohorts';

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

function Mark({ organisation, primary = false }: { organisation: Organisation; primary?: boolean }) {
  const logo = organisation.logo || (/^codin$/i.test(organisation.name) ? brandLogo : '');
  return <SmartLink to={organisation.website} className={'executive-mark' + (primary ? ' executive-mark-primary' : '')}>
    {logo && <Image src={logo} alt="" />}<span>{organisation.name}</span>
  </SmartLink>;
}

function Partners({ organisations }: { organisations: Organisation[] }) {
  return <ul className="executive-partners">{organisations.map((organisation, index) =>
    <li key={organisation.name + index}><Mark organisation={organisation} /></li>)}</ul>;
}

function ProgramCards({ programs }: { programs: ExecutiveProgram[] }) {
  return <div className="executive-cards">{programs.map(program => <article className="executive-card" key={program.slug}>
    {program.image && <Link to={programPath(program.slug, program.kind)} tabIndex={-1} aria-hidden="true"><Image src={program.image} alt="" /></Link>}
    <div>
      <p className="eyebrow">{program.organiser.name}</p>
      <h3><Link to={programPath(program.slug, program.kind)}>{program.title} <Arrow /></Link></h3>
      {program.description && <p>{executiveExcerpt(program.description, 210)}</p>}
      {!!program.partners.length && <><p className="eyebrow">In partnership with</p><Partners organisations={program.partners} /></>}
    </div>
  </article>)}</div>;
}

export function ExecutiveSpotlight({ academy = false }: { academy?: boolean }) {
  const { data } = useSiteData();
  const programs = ((data.executivePrograms || []) as ExecutiveProgram[]).filter(item => item.kind !== 'residential');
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
  const programs = ((data.executivePrograms || []) as ExecutiveProgram[]).filter(program => program.kind !== 'residential' &&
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
    <h3><Link to={cohortPath(program.slug, cohort.slug, program.kind) + (preview ? '?preview=1' : '')}>{cohort.title} <Arrow /></Link></h3>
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
  const card = cohort.dossier?.registrationCard;
  const phaseLinks = program.status === 'Published' && card?.actionPhases?.length
    ? eventParticipationActions({ record: { ...cohort, registrationCard: card }, status: getEffectiveStatus(cohort, now),
        registration: participant && { accepted: true, participant }, materialsAccess: admitted, now }).filter(action => action.kind === 'external')
    : [];
  return <section className="executive-panel" id="apply">
    {card?.description && <RichText text={card.description} />}
    {phaseLinks.map(action => preview ? <button className="action" disabled key={action.id}>{action.label}</button>
      : <SmartLink className="action" to={action.href} key={action.id}>{action.label} <Arrow /></SmartLink>)}
    {admitted && <h3>Your courses</h3>}
    {participant ? admitted ? <ul>{cohort.courses.filter(course => participant.executiveCourses?.includes(course.courseId)).map(course =>
      <li key={course.courseId}><Link to={learningHref(course.slug || '', 'course', 'academy')}>{course.title} <Arrow /></Link></li>)}</ul>
      : <><p role="status">{participant.admissionStatus === 'Pending' ? 'Application received. Admission is pending.' : 'Admission confirmed. Fee confirmation is pending.'}</p>
        {participant.admissionStatus === 'Confirmed' && <>
          {(cohort.dossier?.registrationCard?.paymentMarkdown || cohort.paymentInstructions) && <RichText text={cohort.dossier?.registrationCard?.paymentMarkdown || cohort.paymentInstructions} />}
          {!preview && cohort.dossier?.registrationCard?.paymentGatewayLink && <SmartLink className="action" to={cohort.dossier.registrationCard.paymentGatewayLink}>Go to payment</SmartLink>}
        </>}</>
      : !open ? (phaseLinks.length === 0 && <p>Applications are currently closed.</p>)
      : cohort.application === 'organiser' ? preview ? <button className="action" disabled>{card?.buttonText || `Apply with ${program.organiser.name}`} <Arrow /></button> : <SmartLink className="action" to={cohort.applicationUrl}>{card?.buttonText || `Apply with ${program.organiser.name}`} <Arrow /></SmartLink>
      : <form onSubmit={submit}>
        {cohort.courses.some(course => course.isOptional) && <fieldset><legend>Choose optional courses</legend>
          {cohort.courses.filter(course => course.isOptional).map(course => <label key={course.courseId}><input type="checkbox"
            checked={optional.includes(course.courseId)} onChange={event => setOptional(event.target.checked
              ? [...optional, course.courseId] : optional.filter(id => id !== course.courseId))} /> {course.title} ({course.credits || 0} credits)</label>)}
          <p>Minimum {cohort.requiredCoursesCount || 0} courses and {cohort.requiredCredits || 0} credits across required and optional courses.</p>
        </fieldset>}
        <button className="action" disabled={busy || preview}>{busy ? 'Submitting…' : token && !preview ? card?.buttonText || 'Submit application' : 'Sign in to apply'}</button>
        {error && <p role="alert">{error}</p>}
      </form>}
  </section>;
}

function HeroCohortDates({ cohort, label, details }: { cohort: ExecutiveCohort; label: string; details?: string }) {
  const dates = [...new Set([cohort.startDate, cohort.endDate].filter((date): date is string => !!date))];
  return <section className="executive-next-cohort" aria-label={label}>
    <p className="executive-cohort-label">{label}</p>
    <p className="executive-cohort-date">{dates.length ? dates.map((date, index) => <span key={date}>
      {index > 0 && ' – '}<time dateTime={date}>{dateLabel(date)}</time>
    </span>) : 'Dates to be announced'}</p>
    {details && <Link className="executive-cohort-date-link" to={details}>{cohort.title} <Arrow /></Link>}
    {cohort.closes && <p className="executive-cohort-deadline">Applications close <time dateTime={cohort.closes}>{dateLabel(cohort.closes)}</time></p>}
  </section>;
}

function SignInLink() {
  const { setShowModal } = useAuth();
  return <button type="button" onClick={() => setShowModal(true)}>Sign in</button>;
}

export default function ExecutiveDetail() {
  const { program: slug = '', cohort: cohortSlug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, restoringSession } = useAuth();
  const [query] = useSearchParams();
  const preview = query.get('preview') === '1';
  const token = preview ? user?.token : undefined;
  const previewWaiting = preview && restoringSession && !token;
  const loadKey = JSON.stringify([slug, cohortSlug, preview, token]);
  const [loaded, setLoaded] = useState<{ key: string; program?: ExecutiveProgram; error?: string }>();
  useEffect(() => {
    const legacy: Record<string, string> = { '#apply': 'apply', '#cohort-curriculum': 'curriculum', '#cohorts': 'cohorts', '#contact': 'contact' };
    const section = legacy[location.hash];
    const current = new URLSearchParams(location.search);
    if (!section || current.has('section')) return;
    current.set('section', section);
    navigate({ pathname: location.pathname, search: '?' + current }, { replace: true, preventScrollReset: true });
  }, [location.hash, location.pathname, location.search, navigate]);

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

type ExecutiveChapter = RecordSection & { body?: ReactNode };

function executiveExcerpt(value: string, length: number) {
  const text = value.replace(/<[^>]*>/g, '').replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[#*\x60]/g, '').replace(/\s+/g, ' ').trim();
  return text.length <= length ? text : text.slice(0, length).trimEnd() + '…';
}

function CourseOutline({ program, cohort }: { program: ExecutiveProgram; cohort: ExecutiveCohort }) {
  return <>
    {program.curriculum && <RichText text={program.curriculum} />}
    {!!cohort.courses.length && <ul className="executive-cohort-list">{cohort.courses.map(course => <li key={course.courseId}>
      <h3>{course.title}</h3><p>{course.isOptional ? 'Optional' : 'Required'} · {course.credits || 0} credits</p>
      {course.description && <RichText text={course.description} />}
    </li>)}</ul>}
  </>;
}

function executiveChapters(program: ExecutiveProgram, cohort: ExecutiveCohort | undefined, now: number, preview: boolean, data: ReturnType<typeof useSiteData>['data']) {
  const dossier = cohort ? cohort.dossier : program.dossier;
  const shared = dossier?.subPages || [];
  const registration = shared.find(section => section.type === 'registration');
  const chapters: ExecutiveChapter[] = [];
  const addText = (slug: string, heading: string, text?: string) => {
    if (text?.trim() && !chapters.some(section => section.slug === slug)) chapters.push({
      slug, title: heading, type: 'markdown', preview: executiveExcerpt(text, 155), content: { markdown: text },
    });
  };
  chapters.push(...shared.filter(section => section.type !== 'registration'));
  if (!cohort && registration && (registration.content?.deadline || registration.content?.instructions?.length)) {
    chapters.push({ ...registration, content: { ...registration.content, fees: [] } });
  }
  const description = dossier?.longDescription || cohort?.description || program.description;
  if (!shared.some(section => section.type === 'course_overview' && section.content?.description === description)) {
    addText('overview', cohort ? 'About this cohort' : 'Program overview', description);
  }
  if (cohort) {
    if ((cohort.courses.length || program.curriculum) && !chapters.some(section => section.slug === 'curriculum')) chapters.push({
      slug: 'curriculum', title: 'Curriculum and courses', preview: cohort.courses.map(course => course.title).filter(Boolean).join(' · ') || program.curriculum,
      body: <CourseOutline program={program} cohort={cohort} />,
    });
    if (!chapters.some(section => section.type === 'schedule' || section.slug === 'schedule')) addText('schedule', 'Schedule', cohort.schedule);
  } else {
    addText('curriculum', 'Curriculum', program.curriculum);
  }
  if (cohort) {
    chapters.push({ slug: 'apply', type: 'registration', title: 'Applications',
      preview: [formatDates(cohort), cohort.closes && 'Apply by ' + dateLabel(cohort.closes)].filter(Boolean).join(' · '),
      body: <>{registration && <RecordContent section={{ ...registration, content: { ...registration.content, fees: [] } }} />}
        <Apply key={cohort.slug} program={program} cohort={cohort} preview={preview} /></> });
  } else {
    chapters.push({ slug: 'cohorts', title: 'Cohorts',
      preview: program.cohorts.slice(0, 3).map(item => [item.title, formatDates(item)].filter(Boolean).join(' · ')).join(' / ') || 'Dates will be posted here.',
      body: <CohortCards program={program.status === 'Published' ? program : { ...program, cohorts: program.cohorts.map(item => ({ ...item, registrationState: 'closed' })) }} now={now} preview={preview} /> });
  }
  addText('contact', 'Contact', program.contact);
  const presenters = dossier?.presenters?.filter(person => !program.instructors.some(instructor =>
    instructor.name.trim().toLowerCase() === person.name?.trim().toLowerCase()));
  if (presenters?.length) chapters.push({ slug: 'presenters', title: 'Presenters', type: 'list', content: presenters });
  if (dossier?.sponsors?.length) chapters.push({ slug: 'sponsors', title: 'Sponsors', body: <Partners organisations={dossier.sponsors} /> });
  if (dossier?.supportOfficeText || dossier?.supportOfficeEmail) chapters.push({ slug: 'support-office', title: 'Support office',
    body: <div className="dossier-reading"><RichText text={dossier.supportOfficeText} />{dossier.supportOfficeEmail &&
      <SmartLink to={'mailto:' + dossier.supportOfficeEmail}>{dossier.supportOfficeEmail}</SmartLink>}</div> });
  const connections = [
    ...data.centres.filter(item => dossier?.associatedCentres?.includes(item.slug)).map(item => ({ title: item.name || item.title, url: '/centres/' + encodeURIComponent(item.slug) })),
    ...data.projects.filter(item => dossier?.associatedProjects?.includes(item.slug)).map(item => ({ title: item.title, url: '/projects/' + encodeURIComponent(item.slug) })),
    ...data.people.filter(item => dossier?.associatedPeople?.includes(item.slug)).map(item => ({ title: item.name, url: '/people/' + encodeURIComponent(item.slug) })),
  ];
  if (connections.length) chapters.push({ slug: 'connections', title: 'Connections', type: 'list', content: connections });
  if (cohort?.legacyCourseSlug) chapters.push({ slug: 'writing-media', title: 'Writing & media',
    body: <ConnectedWriting type="event" slug={cohort.legacyCourseSlug} /> });
  for (const section of (cohort ? cohort.sections : program.sections) || []) {
    const links = section.links?.filter(link => link.name && link.url) || [];
    if (!section.title.trim() || chapters.some(chapter => chapter.slug === section.slug) || !(section.markdown?.trim() || links.length)) continue;
    chapters.push({ slug: section.slug, title: section.title, preview: section.preview || section.markdown || links.map(link => link.name).join(' · '),
      body: <>{section.markdown && <RecordContent section={{ ...section, type: 'markdown', content: { markdown: section.markdown } }} />}
        {!!links.length && <RecordContent section={{ ...section, type: 'list', content: links }} />}</> });
  }
  return chapters;
}

export function ExecutiveProgramPage({ program, cohort, preview = false, inline = false }: {
  program: ExecutiveProgram; cohort?: ExecutiveCohort; preview?: boolean; inline?: boolean;
}) {
  const { user } = useAuth();
  const { data } = useSiteData();
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const now = useLifecycleNow();
  const suffix = preview ? '?preview=1' : '';
  const canEdit = ['admin', 'superadmin'].includes(user?.role || '');
  const activeCohorts = program.status === 'Published' ? program.cohorts.filter(item => item.status === 'Published')
    .sort((a, b) => (a.startDate || '9999').localeCompare(b.startDate || '9999')) : [];
  const next = nextScheduledCohort(activeCohorts, now);
  const open = next && cohortApplicationsOpen(next, now) ? next : activeCohorts.find(item => cohortApplicationsOpen(item, now));
  const upcoming = activeCohorts.find(item => getEffectiveStatus(item, now) === 'Upcoming');
  const ongoing = activeCohorts.find(item => getEffectiveStatus(item, now) === 'Ongoing');
  const title = (cohort ? cohort.title : program.title) || (cohort ? 'Untitled cohort' : 'Untitled program');
  const intro = program.pitch || executiveExcerpt(cohort?.description || program.description, 240);
  const brand = { '--executive-accent': program.accent || '#338477' } as CSSProperties;
  const readerStyle = { ...brand, '--site-nav-height': '0px' } as CSSProperties;
  const sectionLink = (slug: string) => '?' + new URLSearchParams({ ...Object.fromEntries(params), section: slug });
  const applicationOpen = !!cohort && program.status === 'Published' && cohortApplicationsOpen(cohort, now);
  const heroImage = cohort?.dossier?.image || program.image;
  const highlights = (program.highlights || []).filter(item => item.label.trim() && item.value.trim());
  const applicationLink = cohort
    ? { to: sectionLink('apply'), section: 'apply', label: applicationOpen ? 'Apply now' : 'Application details' }
    : open && !inline
      ? { to: cohortPath(program.slug, open.slug, program.kind) + (preview ? '?preview=1&section=apply' : '?section=apply'),
          label: next && next.slug !== open.slug ? 'Apply for ' + open.title : 'Apply now' }
      : { to: sectionLink('cohorts'), section: 'cohorts', label: open ? 'Apply now' : 'View cohorts' };
  const partners = [...program.partners];
  for (const partner of cohort?.dossier?.collaborators || []) {
    if (![program.organiser, ...partners].some(item => item.name.trim().toLowerCase() === partner.name.trim().toLowerCase())) partners.push(partner);
  }
  const codinCredited = [program.organiser, ...partners].some(organisation =>
    /^(codin|council for diversity and innovation(?: \(codin\))?)$/i.test(organisation.name));
  const highlightedCohort = cohort || next || upcoming || ongoing;
  const cohortLabel = cohort ? 'Cohort dates' : next ? 'Next cohort' : upcoming ? 'Upcoming cohort' : 'Current cohort';
  const applyAction = <Link className="action" to={applicationLink.to} data-preview-section={applicationLink.section}>
    {applicationLink.label} <Arrow />
  </Link>;
  return <div className="executive-site" style={brand}
    onClickCapture={inline ? event => {
      const link = (event.target as HTMLElement).closest('a');
      if (!link || link.closest('.record-contents')) return;
      const href = link.getAttribute('href');
      if (href?.startsWith('#')) {
        const target = href.length > 1 ? event.currentTarget.querySelector('#' + CSS.escape(href.slice(1))) : null;
        if (target) {
          event.preventDefault();
          target.scrollIntoView({ block: 'start' });
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (link.dataset.previewSection) {
        const root = event.currentTarget as HTMLElement;
        root.querySelector<HTMLButtonElement>('[data-record-section="' + CSS.escape(link.dataset.previewSection) + '"]')?.click();
      }
    } : undefined}>
    {preview && <div className="executive-preview-banner">{inline ? 'Preview of your unsaved edits. Applications are disabled here.' : 'Preview of the saved page. Applications are disabled here.'}
      {!inline && <Link to={editExecutive(program.slug, cohort?.slug)}>Back to editor</Link>}</div>}
    <header className="executive-header">
      <div className="executive-brandline">
        <Mark organisation={program.organiser} primary />
        {!!partners.length && <div className="executive-header-partners">
          <span>In partnership with</span><Partners organisations={partners} />
        </div>}
      </div>
      <nav aria-label="Program navigation">
        {cohort && <Link to={programPath(program.slug, program.kind) + suffix}>Program overview</Link>}
        {canEdit && !preview && <Link to={editExecutive(program.slug, cohort?.slug) + '&editor=1'}>Edit {cohort ? 'Cohort' : 'Program'}</Link>}
        {canEdit && !preview && !cohort && <Link to={manageExecutiveCohorts(program.slug)}>Manage cohorts</Link>}
        {!preview && (user ? <Link to="/profile">My learning</Link> : <SignInLink />)}
      </nav>
    </header>
    <section className="executive-hero" id="program-overview">
      <div className="executive-hero-copy">
        <p className="eyebrow">{cohort ? program.title : program.kind === 'residential' ? 'W2M Residential Program' : 'Executive Development Program'}</p>
        <h1>{title}</h1>
        {intro && <div className="executive-hero-intro"><RichText text={intro} /></div>}
        <div className="executive-hero-actions">
          {applyAction}
          {program.instructors.some(person => person.name.trim()) && <a href="#instructors">Meet the instructors <span aria-hidden="true">↓</span></a>}
          <a href="#course-details">Explore the course <span aria-hidden="true">↓</span></a>
        </div>
        {highlightedCohort && <HeroCohortDates cohort={highlightedCohort} label={cohortLabel}
          details={!cohort ? cohortPath(program.slug, highlightedCohort.slug, program.kind) + suffix : undefined} />}
      </div>
      {(heroImage || highlights.length > 0) && <div className="executive-hero-feature">
        {heroImage && <Image src={heroImage} alt={heroImage === program.image ? program.imageAlt || '' : ''} loading="eager" fetchPriority="high" />}
        {!!highlights.length && <div className="executive-highlights">
          <h2>Course highlights</h2>
          <dl>{highlights.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>
        </div>}
      </div>}
    </section>
    <ExecutiveFaculty instructors={program.instructors} />
    <div id="course-details">
      <ExecutiveLandingDetails program={program} cohort={cohort} referenceCohort={cohort || open || highlightedCohort} application={applyAction}
        inline={inline} requested={hash.slice(1) || params.get('section') || params.get('tab')} />
    </div>
    <section className="executive-section-index" id="sections" aria-label={cohort ? 'Explore the cohort' : 'Explore the program'}>
      <h2>{cohort ? 'Explore this cohort' : 'Explore the program'}</h2>
      <RecordExperience key={cohort?.slug || 'program'} title={title} sections={executiveChapters(program, cohort, now, preview, data)} embedded={inline}
        readerStyle={readerStyle} renderSection={section => section.body || <RecordContent section={section} />} />
    </section>
    <footer className="executive-footer"><Mark organisation={program.organiser} />
      <Link to={program.kind === 'residential' ? '/academy/residential' : executiveDirectory}>W2M Academy · {program.kind === 'residential' ? 'Residential Courses' : 'Executive Development Programs'}</Link>
      {!codinCredited && <small>Hosted by CoDIN</small>}
    </footer>
  </div>;
}
