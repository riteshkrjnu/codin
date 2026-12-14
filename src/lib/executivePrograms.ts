import { dateBoundary, getEffectiveStatus } from './courseStatus';
import { registrationAvailability, type ParticipationRecord } from './participation';

export const executiveDirectory = '/academy/executive-development';
export const executiveApi = '/api/lms/executive-programs';

export type W2MProgramKind = 'executive' | 'residential';
export const residentialProgramDirectory = '/academy/residential/programs';
export const programPath = (slug: string, kind?: W2MProgramKind) => (kind === 'residential' ? residentialProgramDirectory : executiveDirectory) + '/' + encodeURIComponent(slug);
export const cohortPath = (program: string, cohort: string, kind?: W2MProgramKind) => programPath(program, kind) + '/cohorts/' + encodeURIComponent(cohort);

export type Organisation = { name: string; logo?: string; website?: string };
export type ExecutiveInstructor = { name: string; role?: string; affiliation?: string; bio?: string; photo?: string; profile?: string };
export type ExecutiveSection = {
  slug: string; title: string; preview?: string; markdown?: string;
  links?: { name: string; url: string }[];
};
export type W2MDossier = {
  subPages?: { slug: string; title: string; type: string; content?: any; icon?: string; preview?: string }[];
  registrationCard?: ParticipationRecord['registrationCard'] & { description?: string; paymentMarkdown?: string; paymentGatewayLink?: string; fees?: { category: string; fee: string }[] };
  longDescription?: string; image?: string; dates?: string; location?: string;
  associatedCentres?: string[]; associatedProjects?: string[]; associatedPeople?: string[];
  collaborators?: Organisation[]; sponsors?: Organisation[]; presenters?: { name: string; role?: string; affiliation?: string; photoUrl?: string; profileUrl?: string }[];
  supportOfficeText?: string; supportOfficeEmail?: string;
};
export const courseModes = ['Online', 'In person', 'Blended'] as const;
export type CohortFeeTier = { label: string; amount: number };
export type ProgramModule = { title: string; duration?: string; description: string };
export type CourseHighlight = { label: string; value: string };
export type ExecutiveLandingContent = {
  audiences?: { title: string; description: string }[];
  outcomes?: { title: string; description: string }[];
  curriculum?: { title: string; duration: string; description: string }[];
  qualifications?: { title: string; description: string }[];
  awards?: { title: string; issuer: string; criteria: string; sampleImage?: string }[];
  delivery?: { title: string; format: string; timing: string; description: string }[];
  inclusions?: { title: string }[];
  questions?: { question: string; answer: string }[];
};
export type ExecutiveProgram = {
  _id: string; __v: number; slug: string; title: string; description: string; status: string;
  pitch?: string; image?: string; imageAlt?: string; accent?: string; featured?: boolean;
  organiser: Organisation; partners: Organisation[]; instructors: ExecutiveInstructor[];
  audience?: string; outcomes?: string; qualifications?: string; credential?: string; curriculum?: string;
  courseMode?: typeof courseModes[number]; highlights?: CourseHighlight[]; landing?: ExecutiveLandingContent;
  modules?: ProgramModule[]; groupNominations?: boolean;
  delivery?: string; admissions?: string; faq?: string; contact?: string;
  cohorts: ExecutiveCohort[]; sections?: ExecutiveSection[]; kind?: W2MProgramKind; dossier?: W2MDossier;
};
export type CohortCourse = { courseId: string; isOptional: boolean; title?: string; slug?: string; credits?: number; description?: string };
export type ExecutiveCohort = {
  _id: string; __v: number; slug: string; title: string; description?: string; status: string;
  startDate?: string; endDate?: string; location?: string; deliveryFormat?: string; schedule?: string;
  registrationState: 'open' | 'closed'; opens?: string; closes?: string;
  application: 'codin' | 'organiser'; applicationUrl?: string;
  fee: number; feeTiers?: CohortFeeTier[]; paymentInstructions?: string; requiredCredits: number; requiredCoursesCount: number; courses: CohortCourse[];
  copiedFrom?: string; sections?: ExecutiveSection[]; dossier?: W2MDossier; legacyCourseSlug?: string;
};

export function programModules(program: ExecutiveProgram) {
  if (program.modules !== undefined) return program.modules;
  const legacy = [program.dossier, ...program.cohorts.filter(cohort => cohort.status !== 'Draft').map(cohort => cohort.dossier)];
  const modules: ProgramModule[] = [...(program.landing?.curriculum || [])];
  for (const dossier of legacy) {
    const outline = dossier?.subPages?.find(page => page.type === 'course_overview')?.content?.modules;
    if (Array.isArray(outline)) modules.push(...outline);
  }
  const titles = new Set<string>();
  return modules.filter(module => {
    const title = typeof module?.title === 'string' ? module.title.trim().toLowerCase() : '';
    if (!title || titles.has(title)) return false;
    titles.add(title);
    return true;
  });
}

export function programOverview(program: ExecutiveProgram) {
  const legacy = program.dossier?.subPages?.find(page => page.type === 'course_overview')?.content?.description;
  return program.dossier?.longDescription || (typeof legacy === 'string' && legacy) || program.description;
}

export function nextScheduledCohort(cohorts: ExecutiveCohort[], now = Date.now()) {
  let next: ExecutiveCohort | undefined;
  let earliest = Infinity;
  for (const cohort of cohorts) {
    const start = dateBoundary(cohort.startDate);
    if (cohort.status === 'Published' && start !== undefined && start > now && start < earliest && getEffectiveStatus(cohort, now) === 'Upcoming') {
      next = cohort;
      earliest = start;
    }
  }
  return next;
}

export function cohortApplicationsOpen(cohort: ExecutiveCohort, now = Date.now()) {
  const opens = dateBoundary(cohort.opens);
  const closes = dateBoundary(cohort.closes, true);
  return getEffectiveStatus(cohort, now) !== 'Draft' && cohort.status !== 'Archived'
    && getEffectiveStatus(cohort, now) !== 'Completed' && cohort.registrationState === 'open'
    && (opens === undefined || opens <= now) && (closes === undefined || closes >= now)
    && registrationAvailability({ ...cohort, registrationCard: cohort.dossier?.registrationCard }, undefined, now).allowed;
}

export function cohortReadiness(cohort: Pick<ExecutiveCohort, 'startDate' | 'endDate' | 'application' | 'applicationUrl' | 'courses'>, unpublishedCourses = 0) {
  const issues: string[] = [];
  if (!cohort.startDate || !cohort.endDate) issues.push('Set the cohort start and end dates.');
  if (cohort.application === 'organiser' && !/^https?:\/\/[^\s/]+/i.test(cohort.applicationUrl || '')) issues.push('Add the organiser’s application link.');
  if (cohort.application === 'codin' && !cohort.courses.length) issues.push('Add at least one LMS course for CoDIN registration.');
  if (unpublishedCourses) issues.push('Publish the assigned LMS courses.');
  return issues;
}

export function cohortCourseSelection(cohort: Pick<ExecutiveCohort, 'courses' | 'requiredCredits' | 'requiredCoursesCount'>, optional: readonly string[]) {
  const ids = new Set(optional);
  const allowed = new Set(cohort.courses.filter(course => course.isOptional).map(course => course.courseId));
  if ([...ids].some(id => !allowed.has(id))) return null;
  const selected = cohort.courses.filter(course => !course.isOptional || ids.has(course.courseId));
  return selected.length >= cohort.requiredCoursesCount
    && selected.reduce((credits, course) => credits + (course.credits || 0), 0) >= cohort.requiredCredits
    ? selected.map(course => course.courseId) : null;
}

export function isExecutiveCohortSlug(slug: string) {
  return slug.startsWith('edp-cohort-');
}
