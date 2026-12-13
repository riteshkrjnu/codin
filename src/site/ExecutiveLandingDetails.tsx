import { useEffect, type ReactNode } from 'react';
import { Award } from 'lucide-react';
import { Arrow, Image, RichText, SmartLink } from './ui';
import type { ExecutiveCohort, ExecutiveInstructor, ExecutiveProgram } from '../lib/executivePrograms';

function listTopics(text = '') {
  const lines = text.trim().split('\n').filter(line => line.trim());
  if (!lines.length || !lines.every(line => /^\s*(?:[-*+]\s|\d+[.)]\s)/.test(line))) return [];
  return lines.map(line => ({ title: line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''), description: '' }));
}

// Previous editors could write FAQ entries as Markdown headings. Keep unstructured copy as authored.
function headingQuestions(text = '') {
  const lines = text.trim().split('\n');
  if (!/^#{1,5}\s+/.test(lines[0] || '')) return [];
  const headings = lines.flatMap((line, index) => /^#{1,5}\s+/.test(line) ? [index] : []);
  const questions = headings.map((start, index) => ({
    question: lines[start].replace(/^#{1,5}\s+/, ''),
    answer: lines.slice(start + 1, headings[index + 1]).join('\n').trim(),
  }));
  return questions.every(item => item.question && item.answer) ? questions : [];
}

export function ExecutiveFaculty({ instructors }: { instructors: ExecutiveInstructor[] }) {
  const faculty = instructors.filter(person => person.name.trim());
  if (!faculty.length) return null;
  return <section className="executive-faculty" id="instructors" aria-labelledby="executive-instructors-heading">
    <h2 id="executive-instructors-heading">Program instructors</h2>
    <ul className="executive-faculty-list">
      {faculty.map((person, index) => {
        const initials = person.name.trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toLocaleUpperCase();
        return <li key={person.name + index}>
          <div className="executive-faculty-identity">
            <div className="executive-faculty-portrait" aria-hidden="true">
              <span>{initials}</span>
              {person.photo && <Image src={person.photo} alt="" />}
            </div>
            <div>
              <h3><SmartLink to={person.profile}>{person.name}{person.profile && <> <Arrow /></>}</SmartLink></h3>
              {person.role && <p className="executive-faculty-role">{person.role}</p>}
              {person.affiliation && <p className="executive-faculty-affiliation">{person.affiliation}</p>}
            </div>
          </div>
          {person.bio?.trim() && <details className="executive-faculty-bio">
            <summary aria-label={'Read biography of ' + person.name}>Read biography</summary>
            <RichText text={person.bio} />
          </details>}
        </li>;
      })}
    </ul>
  </section>;
}

export default function ExecutiveLandingDetails({ program, cohort, referenceCohort, application, requested, inline }: {
  program: ExecutiveProgram; cohort?: ExecutiveCohort; referenceCohort?: ExecutiveCohort;
  application: ReactNode; requested?: string | null; inline?: boolean;
}) {
  const landing = program.landing || {};
  const audiences = landing.audiences?.length ? landing.audiences : listTopics(program.audience);
  const outcomes = landing.outcomes?.length ? landing.outcomes : listTopics(program.outcomes);
  const requirements = landing.qualifications?.filter(item => item.title.trim()) || [];
  const awards = landing.awards?.filter(item => item.title.trim()) || [];
  const questions = landing.questions?.length ? landing.questions : headingQuestions(program.faq);
  const mode = referenceCohort?.deliveryFormat || program.courseMode;
  const venue = referenceCohort?.location;
  const feeDossier = referenceCohort?.dossier || program.dossier;
  const registration = feeDossier?.subPages?.find(section => section.type === 'registration');
  const feeRows: { category: string; fee: string }[] = (Array.isArray(registration?.content?.fees)
    ? registration.content.fees : feeDossier?.registrationCard?.fees || []).filter(item => item?.category && item?.fee);
  const price = typeof referenceCohort?.fee === 'number' && !feeRows.length
    ? (referenceCohort.fee ? '₹' + referenceCohort.fee.toLocaleString('en-IN') : 'Free') : '';
  const qualificationsVisible = !!(requirements.length || program.qualifications?.trim());
  const awardsVisible = !!(awards.length || program.credential?.trim());
  const audienceVisible = !!(audiences.length || program.audience || qualificationsVisible);
  const outcomesVisible = !!(outcomes.length || program.outcomes);
  const deliveryVisible = !!(mode || venue || landing.delivery?.length || program.delivery);
  const feesVisible = !!(price || feeRows.length || landing.inclusions?.length || program.admissions);
  const faqVisible = !!(questions.length || program.faq);
  const sections = [
    [audienceVisible, 'audience', 'Who’s it for?'],
    [outcomesVisible, 'outcomes', 'What you’ll learn'],
    [awardsVisible, 'credential', 'Awarded credentials'],
    [deliveryVisible, 'delivery', 'Course mode'],
    [feesVisible, 'admissions', 'Fee details'],
    [program.instructors.some(person => person.name.trim()), 'instructors', 'Instructors'],
    [faqVisible, 'faq', 'FAQ'],
  ] as const;

  useEffect(() => {
    if (inline || !requested || !sections.some(([visible, id]) => visible && id === requested)) return;
    const frame = requestAnimationFrame(() => document.getElementById(requested)?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [requested, inline, program, referenceCohort]);

  if (!sections.some(([visible]) => visible)) return null;
  return <div className="executive-landing-details">
    <nav className="executive-section-links" aria-label="On this page">
      {sections.filter(([visible]) => visible).map(([, id, label]) => <a key={id} href={'#' + id}>{label}</a>)}
      <a href="#sections">More program details</a>
    </nav>
    {(audienceVisible || outcomesVisible) && <div className="executive-fit-layout">
      {audienceVisible && <section id="audience" aria-labelledby="executive-audience-heading">
        <h2 id="executive-audience-heading">Who’s it for?</h2>
        {audiences.length ? <dl className="executive-audiences">
          {audiences.map((item, index) => <div key={index}><dt><RichText text={item.title} /></dt>
            {item.description && <dd><RichText text={item.description} /></dd>}</div>)}
        </dl> : program.audience && <RichText text={program.audience} />}
        {qualificationsVisible && <div className="executive-qualifications">
          <h3>Qualifications</h3>
          {!!requirements.length && <ul className="executive-requirements">{requirements.map((item, index) => <li key={index}>
            <strong>{item.title}</strong>{item.description && <RichText text={item.description} />}
          </li>)}</ul>}
          {program.qualifications?.trim() && <RichText text={program.qualifications} />}
        </div>}
      </section>}
      {outcomesVisible && <section id="outcomes" aria-labelledby="executive-outcomes-heading">
        <h2 id="executive-outcomes-heading">What you’ll learn</h2>
        {outcomes.length ? <ul className="executive-outcomes">
          {outcomes.map((item, index) => <li key={index}><div className="executive-outcome-name"><RichText text={item.title} /></div>
            {item.description && <RichText text={item.description} />}</li>)}
        </ul> : <RichText text={program.outcomes} />}
      </section>}
    </div>}
    {awardsVisible && <section className="executive-awards" id="credential" aria-labelledby="executive-awards-heading">
      <div className="executive-awards-header"><Award aria-hidden="true" strokeWidth={1.45} />
        <h2 id="executive-awards-heading">Awarded credentials</h2></div>
      <div className="executive-awards-content">
        {!!awards.length && <ul>{awards.map((item, index) => <li key={index} className={item.sampleImage ? 'executive-award-with-sample' : undefined}>
          <div>
            <h3>{item.title}</h3>
            {item.issuer?.trim() && <p className="executive-award-issuer">Awarded by <strong>{item.issuer}</strong></p>}
            {item.criteria?.trim() && <RichText text={item.criteria} />}
          </div>
          {item.sampleImage && <figure className="executive-certificate-sample">
            <SmartLink to={item.sampleImage} target="_blank" rel="noreferrer">
              <Image src={item.sampleImage} alt={'Sample certificate for ' + item.title} />
              <span>View full-size sample <Arrow /></span>
            </SmartLink>
          </figure>}
        </li>)}</ul>}
        {program.credential?.trim() && <RichText text={program.credential} />}
      </div>
    </section>}
    {deliveryVisible && <section className="executive-delivery-layout" id="delivery" aria-labelledby="executive-delivery-heading">
      <div className="executive-delivery-intro">
        <h2 id="executive-delivery-heading">Course mode</h2>
        {(mode || venue) && <dl>{mode && <div><dt>Format</dt><dd>{mode}</dd></div>}{venue && <div><dt>Location</dt><dd>{venue}</dd></div>}</dl>}
        {program.delivery && <RichText text={program.delivery} />}
      </div>
      {!!landing.delivery?.length && <ol className="executive-delivery-steps">
        {landing.delivery.map((item, index) => <li key={index}>
          {(item.format || item.timing) && <p className="executive-delivery-meta">{[item.format, item.timing].filter(Boolean).join(' · ')}</p>}
          <h3>{item.title}</h3>{item.description && <RichText text={item.description} />}
        </li>)}
      </ol>}
    </section>}
    {feesVisible && <section className="executive-fee-layout" id="admissions" aria-labelledby="executive-fees-heading">
      <div className="executive-fee-amount">
        <h2 id="executive-fees-heading">Fee details</h2>
        {!cohort && referenceCohort?.title && <p>{referenceCohort.title}</p>}
        {price && <p className="executive-fee-figure">{price}</p>}
        {!!feeRows.length && <table>
          <thead><tr><th scope="col">Category</th><th scope="col">Fee</th></tr></thead>
          <tbody>{feeRows.map((item, index) => <tr key={index}><td>{item.category}</td><td>{item.fee}</td></tr>)}</tbody>
        </table>}
        {application}
      </div>
      {(landing.inclusions?.length || program.admissions) ? <div className="executive-fee-inclusions">
        {!!landing.inclusions?.length && <><h3>What’s included</h3><ul>{landing.inclusions.map((item, index) => <li key={index}>{item.title}</li>)}</ul></>}
        {program.admissions && <RichText text={program.admissions} />}
      </div> : null}
    </section>}
    {faqVisible && <section className="executive-faq" id="faq" aria-labelledby="executive-faq-heading">
      <h2 id="executive-faq-heading">Frequently asked questions</h2>
      {questions.length ? <div>{questions.map((item, index) => <details key={index}>
        <summary>{item.question}</summary><RichText text={item.answer} />
      </details>)}</div> : <RichText text={program.faq} />}
    </section>}
  </div>;
}
