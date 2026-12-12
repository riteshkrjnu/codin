import { dateBoundary, getEffectiveStatus } from './courseStatus';

export const executiveDirectory = '/academy/executive-development';
export const executiveApi = '/api/lms/executive-programs';

export const programPath = (slug: string) => executiveDirectory + '/' + encodeURIComponent(slug);
export const cohortPath = (program: string, cohort: string) => programPath(program) + '/cohorts/' + encodeURIComponent(cohort);

export type Organisation = { name: string; logo?: string; website?: string };
export type ExecutiveInstructor = { name: string; role?: string; affiliation?: string; bio?: string; photo?: string; profile?: string };
export type ExecutiveProgram = {
  _id: string; __v: number; slug: string; title: string; description: string; status: string;
  pitch?: string; image?: string; imageAlt?: string; accent?: string; featured?: boolean;
  organiser: Organisation; partners: Organisation[]; instructors: ExecutiveInstructor[];
  audience?: string; outcomes?: string; credential?: string; curriculum?: string;
  delivery?: string; admissions?: string; faq?: string; contact?: string;
  cohorts: ExecutiveCohort[];
};
export type CohortCourse = { courseId: string; isOptional: boolean; title?: string; slug?: string; credits?: number; description?: string };
export type ExecutiveCohort = {
  _id: string; __v: number; slug: string; title: string; description?: string; status: string;
  startDate?: string; endDate?: string; location?: string; deliveryFormat?: string; schedule?: string;
  registrationState: 'open' | 'closed'; opens?: string; closes?: string;
  application: 'codin' | 'organiser'; applicationUrl?: string;
  fee: number; paymentInstructions?: string; requiredCredits: number; requiredCoursesCount: number; courses: CohortCourse[];
  copiedFrom?: string;
};

export function cohortApplicationsOpen(cohort: ExecutiveCohort, now = Date.now()) {
  const opens = dateBoundary(cohort.opens);
  const closes = dateBoundary(cohort.closes, true);
  return getEffectiveStatus(cohort, now) !== 'Draft' && cohort.status !== 'Archived'
    && getEffectiveStatus(cohort, now) !== 'Completed' && cohort.registrationState === 'open'
    && (opens === undefined || opens <= now) && (closes === undefined || closes >= now);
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
