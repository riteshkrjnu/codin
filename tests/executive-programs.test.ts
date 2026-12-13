import test from 'node:test';
import assert from 'node:assert/strict';
import { cohortApplicationsOpen, cohortCourseSelection, cohortPath, nextScheduledCohort, type ExecutiveCohort } from '../src/lib/executivePrograms';
import { buildActivities } from '../src/site/activityFeed';

const cohort: ExecutiveCohort = {
  _id: 'cohort', __v: 0, slug: 'edp-cohort-test', title: 'June cohort', status: 'Published',
  registrationState: 'open', application: 'codin', opens: '2026-05-01', closes: '2026-05-31',
  startDate: '2026-06-01', endDate: '2026-06-30', fee: 0, requiredCoursesCount: 2, requiredCredits: 4,
  courses: [{ courseId: 'a', isOptional: false, credits: 2 }, { courseId: 'b', isOptional: true, credits: 2 }],
};

test('cohort applications follow the admissions window and publication status', () => {
  const now = Date.parse('2026-05-31T18:29:00Z');
  assert.equal(cohortApplicationsOpen(cohort, now), true);
  assert.equal(cohortApplicationsOpen({ ...cohort, application: 'organiser' }, now), true);
  assert.equal(cohortApplicationsOpen(cohort, now + 120_000), false);
  for (const status of ['Draft', 'Archived']) assert.equal(cohortApplicationsOpen({ ...cohort, status }, now), false);
  assert.equal(cohortApplicationsOpen({ ...cohort, registrationState: 'closed' }, now), false);
  assert.equal(cohortApplicationsOpen({ ...cohort, closes: undefined }, Date.parse('2026-07-01')), false);
});

test('only required and selected optional courses count toward admission requirements', () => {
  assert.deepEqual(cohortCourseSelection(cohort, ['b', 'b']), ['a', 'b']);
  assert.equal(cohortCourseSelection(cohort, []), null);
  assert.equal(cohortCourseSelection(cohort, ['b', 'other']), null);
  assert.equal(cohortCourseSelection({ ...cohort, requiredCredits: 5 }, ['b']), null);
});

test('the hero dates use the earliest future published cohort regardless of applications', () => {
  const now = Date.parse('2026-06-01T00:00:00Z');
  const next = { ...cohort, slug: 'july', startDate: '2026-07-01', endDate: '2026-07-30', registrationState: 'closed' as const };
  const earlierDraft = { ...next, slug: 'draft', status: 'Draft', startDate: '2026-06-10' };
  const earlierArchived = { ...earlierDraft, slug: 'archived', status: 'Archived' };
  const laterOpen = { ...cohort, slug: 'august', startDate: '2026-08-01', endDate: '2026-08-30' };
  assert.equal(nextScheduledCohort([laterOpen, earlierDraft, earlierArchived, cohort, next], now), next);
  assert.equal(nextScheduledCohort([cohort, earlierDraft, { ...next, startDate: undefined }], now), undefined);
});

test('the Academy feed links public dated cohorts to their program', () => {
  const path = cohortPath('leadership', cohort.slug);
  const data = { courses: [], events: [], items: [], resources: [], projects: [], executivePrograms: [{
    slug: 'leadership', title: 'Leadership', cohorts: [cohort, { ...cohort, slug: 'unpublished', status: 'Draft' }],
  }] };
  const activities = buildActivities(data, () => '/unused');
  assert.equal(activities.length, 1);
  assert.equal(activities[0].link, path);
  assert.equal(activities[0].title, 'Leadership · June cohort');
});
