import type { ReactNode } from 'react';
import { Award, Check, Users } from 'lucide-react';
import { Arrow, Image, RichText, SmartLink } from './ui';
import { dateLabel } from './data';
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

export function ExecutiveFaculty({ instructors, inReader }: { instructors: ExecutiveInstructor[]; inReader?: boolean }) {
  const faculty = instructors.filter(person => person.name.trim());
  if (!faculty.length) return null;
  return <section className="executive-faculty" id={inReader ? undefined : "instructors"}>
    {!inReader && <h2>Program instructors</h2>}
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
            <summary><span className="executive-bio-excerpt">{person.bio.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/<[^>]+>|[*#`]/g, '')}</span>
              <span className="executive-bio-expand">Read biography</span><span className="executive-bio-collapse">Hide biography</span></summary>
            <RichText text={person.bio} />
          </details>}
        </li>;
      })}
    </ul>
  </section>;
}

function landingContent(program: ExecutiveProgram, referenceCohort?: ExecutiveCohort) {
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
  const feeRows: { category: string; fee: string }[] = referenceCohort?.feeTiers !== undefined
    ? referenceCohort.feeTiers.filter(tier => tier.label.trim()).map(tier => ({ category: tier.label, fee: tier.amount ? '₹' + tier.amount.toLocaleString('en-IN') : 'Free' }))
    : (feeDossier?.registrationCard?.fees?.length ? feeDossier.registrationCard.fees : Array.isArray(registration?.content?.fees) ? registration.content.fees : [])
      .filter(item => item?.category && item?.fee);
  const price = typeof referenceCohort?.fee === 'number' && !feeRows.length
    ? (referenceCohort.fee ? '₹' + referenceCohort.fee.toLocaleString('en-IN') : 'Free') : '';
  const qualificationsVisible = !!(requirements.length || program.qualifications?.trim());
  const awardsVisible = !!(awards.length || program.credential?.trim());
  const audienceVisible = !!(audiences.length || program.audience);
  const outcomesVisible = !!(outcomes.length || program.outcomes);
  const deliveryVisible = !!(mode || venue || landing.delivery?.length || program.delivery);
  const feesVisible = !!(price || feeRows.length || landing.inclusions?.length || program.admissions || referenceCohort?.startDate);
  const faqVisible = !!(questions.length || program.faq);
  const sections = [
    [audienceVisible, 'audience', 'Who’s it for?'],
    [outcomesVisible, 'outcomes', 'What you’ll learn'],
    [qualificationsVisible, 'qualifications', 'Qualifications'],
    [awardsVisible, 'credential', 'Awarded credentials'],
    [deliveryVisible, 'delivery', 'Program mode'],
    [feesVisible, 'admissions', 'Fee details'],
    [program.instructors.some(person => person.name.trim()), 'instructors', 'Program instructors'],
    [faqVisible, 'faq', 'FAQ'],
  ] as const;

  return { landing, audiences, outcomes, requirements, awards, questions, mode, venue, feeRows, price, sections };
}

export function executiveLandingSections(program: ExecutiveProgram, cohort?: ExecutiveCohort) {
  return landingContent(program, cohort).sections.filter(([visible]) => visible).map(([, slug, title]) => ({ slug, title }));
}

export default function ExecutiveLandingDetails({ program, cohort, referenceCohort, application, cohortsLink, chapter }: {
  program: ExecutiveProgram; cohort?: ExecutiveCohort; referenceCohort?: ExecutiveCohort;
  application: ReactNode; cohortsLink: ReactNode; chapter?: string;
}) {
  const { landing, sections, audiences, outcomes, requirements, awards, questions, mode, venue, feeRows, price } = landingContent(program, referenceCohort);
  const show = (id: string) => (!chapter || chapter === id) && sections.some(([visible, slug]) => visible && slug === id);
  const id = (slug: string) => chapter ? undefined : slug;
  if (!sections.some(([visible]) => visible)) return null;
  return <div className={'executive-landing-details' + (chapter ? ' executive-reader-chapter' : '')}>
    {(show('audience') || show('outcomes')) && <div className="executive-fit-layout">
      {show('audience') && <section id={id('audience')}>
        {!chapter && <h2>Who’s it for?</h2>}
        {audiences.length ? <dl className="executive-audiences">
          {audiences.map((item, index) => <div key={index}><dt><Users size={19} aria-hidden="true" /><RichText text={item.title} /></dt>
            {item.description && <dd><RichText text={item.description} /></dd>}</div>)}
        </dl> : program.audience && <RichText text={program.audience} />}
      </section>}
      {show('outcomes') && <section id={id('outcomes')}>
        {!chapter && <h2>What you’ll learn</h2>}
        {outcomes.length ? <ul className="executive-outcomes">
          {outcomes.map((item, index) => <li key={index}><div className="executive-outcome-name"><Check size={19} aria-hidden="true" /><RichText text={item.title} /></div>
            {item.description && <RichText text={item.description} />}</li>)}
        </ul> : <RichText text={program.outcomes} />}
      </section>}
    </div>}
    {show('qualifications') && <section className="executive-qualifications" id={id('qualifications')}>
      {!chapter && <h2>Qualifications</h2>}
      <div>
        {!!requirements.length && <ul className="executive-requirements">{requirements.map((item, index) => <li key={index}>
          <strong>{item.title}</strong>{item.description && <RichText text={item.description} />}
        </li>)}</ul>}
        {program.qualifications?.trim() && <RichText text={program.qualifications} />}
      </div>
    </section>}
    {show('credential') && <section className="executive-awards" id={id('credential')}>
      {!chapter && <div className="executive-awards-header"><Award aria-hidden="true" strokeWidth={1.45} />
        <h2>Awarded credentials</h2></div>}
      <div className="executive-awards-content">
        {!!awards.length && <ul>{awards.map((item, index) => <li key={index} className={item.sampleImage ? 'executive-award-with-sample' : undefined}>
          <div>
            <h3>{item.title}</h3>
            {item.issuer?.trim() && <p className="executive-award-issuer">Awarded by <strong>{item.issuer}</strong></p>}
            {item.criteria?.trim() && <div className="executive-award-criteria"><h4>Requirements</h4><RichText text={item.criteria} /></div>}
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
    {show('delivery') && <section className="executive-delivery-layout" id={id('delivery')}>
      <div className="executive-delivery-intro">
        {!chapter && <h2>Program mode</h2>}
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
    {show('admissions') && <section className="executive-fee-layout" id={id('admissions')}>
      <div className="executive-fee-amount">
        {!chapter && <h2>Fee details</h2>}
        {!cohort && referenceCohort?.title && <p>{referenceCohort.title}</p>}
        {price && <p className="executive-fee-figure">{price}</p>}
        {!!feeRows.length && <table>
          <thead><tr><th scope="col">Category</th><th scope="col">Fee</th></tr></thead>
          <tbody>{feeRows.map((item, index) => <tr key={index}><td>{item.category}</td><td>{item.fee}</td></tr>)}</tbody>
        </table>}
        {referenceCohort && (referenceCohort.startDate || referenceCohort.closes) && <dl className="executive-fee-dates">
          {referenceCohort.startDate && <div><dt>Cohort starts</dt><dd><time dateTime={referenceCohort.startDate}>{dateLabel(referenceCohort.startDate)}</time></dd></div>}
          {referenceCohort.closes && <div><dt>Apply by</dt><dd><time dateTime={referenceCohort.closes}>{dateLabel(referenceCohort.closes)}</time></dd></div>}
        </dl>}
        <div className="executive-fee-actions">{application}{cohortsLink}</div>
      </div>
      {(landing.inclusions?.length || program.admissions) ? <div className="executive-fee-inclusions">
        {!!landing.inclusions?.length && <><h3>What’s included</h3><ul>{landing.inclusions.map((item, index) => <li key={index}>{item.title}</li>)}</ul></>}
        {program.admissions && <RichText text={program.admissions} />}
      </div> : null}
    </section>}
    {show('faq') && <section className="executive-faq" id={id('faq')}>
      {!chapter && <h2>Frequently asked questions</h2>}
      {questions.length ? <div>{questions.map((item, index) => <details key={index}>
        <summary>{item.question}</summary><RichText text={item.answer} />
      </details>)}</div> : <RichText text={program.faq} />}
    </section>}
  </div>;
}
