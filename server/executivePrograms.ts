import { createHash } from 'node:crypto';
import type { Router } from 'express';
import mongoose from 'mongoose';
import { cohortApplicationsOpen, cohortCourseSelection, cohortReadiness, courseModes, isExecutiveCohortSlug, type ExecutiveCohort, type ExecutiveLandingContent } from '../src/lib/executivePrograms';
import { validateParticipationPhases } from '../src/lib/participation';
import { dateBoundary, getEffectiveStatus } from '../src/lib/courseStatus';
import { courseOverviewPages } from '../src/site/coursePresentation';
import { ContentError } from './content';

const programFields = ['pitch', 'image', 'imageAlt', 'audience', 'outcomes', 'credential', 'curriculum', 'delivery', 'admissions', 'faq', 'contact'] as const;
const clonedCourseFields = ['title', 'description', 'longDescription', 'type', 'credits', 'duration', 'outline', 'curriculum', 'subPages', 'image', 'tagline', 'highlights', 'modules', 'instructors', 'tas'];
const dossierFields = ['subPages', 'registrationCard', 'longDescription', 'image', 'dates', 'location', 'associatedCentres', 'associatedProjects', 'associatedPeople', 'collaborators', 'sponsors', 'presenters', 'supportOfficeText', 'supportOfficeEmail'];
const statuses = ['Draft', 'Published', 'Archived'];
const publicStatus = { $in: ['Published', 'Archived'] };

const fail = (status: number, message: string): never => { throw new ContentError(status, message); };
const text = (value: unknown, max = 20000) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const slugify = (value: string) => [...value.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')].slice(0, 90).join('');
const objectId = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const pick = (source: any, fields: readonly string[]) => Object.fromEntries(fields.map(field => [field, source?.[field]]).filter(([, value]) => value !== undefined));
const entries = (value: unknown) => Array.isArray(value) ? value.slice(0, 50) : [];
const validStatus = (value: unknown) => statuses.includes(String(value)) ? String(value) : fail(400, 'Choose a publication status.');
const date = (value: unknown) => {
  const result = text(value, 10);
  if (result && (!/^\d{4}-\d{2}-\d{2}$/.test(result) || dateBoundary(result) === undefined)) fail(400, 'Enter valid calendar dates.');
  return result;
};
const number = (value: unknown, integer = false) => {
  const result = Number(value || 0);
  if (!Number.isFinite(result) || result < 0 || (integer && !Number.isInteger(result))) fail(400, 'Enter valid, non-negative fees and course requirements.');
  return result;
};
const url = (value: unknown, local = false) => {
  const result = text(value, 2048);
  if (!result || (local && /^\/(?!\/)[^\s\\]*$/.test(result))) return result;
  try {
    if (['https:', 'http:'].includes(new URL(result).protocol) && !/[\s\\]/.test(result)) return result;
  } catch { /* Report the field error below. */ }
  return fail(400, 'Enter a valid website or image URL.');
};
const organisation = (value: any) => ({
  name: text(value?.name, 240), logo: url(value?.logo, true), website: url(value?.website),
});

function publicSections(input: unknown) {
  const seen = new Set<string>();
  return entries(input).flatMap(item => {
    const slug = text(item?.slug, 80);
    const title = text(item?.title, 160);
    if (!/^extra-[a-z0-9-]+$/.test(slug) || !title || seen.has(slug)) return [];
    seen.add(slug);
    const links = entries(item.links).map(link => ({ name: text(link?.name, 160), url: url(link?.url, true) }))
      .filter(link => link.name && link.url);
    return [{ slug, title, preview: text(item.preview, 250), markdown: text(item.markdown), links }];
  });
}

function dossier(input: unknown) {
  const details = pick(input, dossierFields);
  const card = details.registrationCard;
  if (card?.actionPhases !== undefined) {
    const error = validateParticipationPhases(card.actionPhases);
    if (error) fail(400, error);
  }
  if (details.subPages !== undefined && !Array.isArray(details.subPages)) fail(400, 'Page sections must be a list.');
  if (Array.isArray(details.subPages)) details.subPages = details.subPages.filter(page =>
    ['markdown', 'course_overview', 'schedule', 'registration', 'dates', 'contact', 'logistics', 'committees', 'list'].includes(page?.type));
  return details;
}

function feeSummary(details: any) {
  const pages = Array.isArray(details?.subPages) ? details.subPages : [];
  const registration = pages.find(page => page?.type === 'registration');
  const fees = details?.registrationCard?.fees?.length ? details.registrationCard.fees : registration?.content?.fees;
  return entries(fees).map(item => ({ category: text(item?.category, 120), fee: text(item?.fee, 120) }))
    .filter(item => item.category && item.fee);
}

function landingContent(input: any): ExecutiveLandingContent {
  const topics = (value: unknown) => entries(value).slice(0, 10)
    .map(item => ({ title: text(item?.title, 150), description: text(item?.description) })).filter(item => item.title);
  return {
    audiences: topics(input?.audiences),
    outcomes: topics(input?.outcomes),
    curriculum: entries(input?.curriculum).map(item => ({
      title: text(item?.title, 150), duration: text(item?.duration, 100), description: text(item?.description),
    })).filter(item => item.title),
    qualifications: topics(input?.qualifications),
    awards: entries(input?.awards).slice(0, 6).flatMap(item => {
      const title = text(item?.title, 150);
      if (!title) return [];
      const sampleImage = url(item?.sampleImage, true);
      return [{ title, issuer: text(item?.issuer, 180), criteria: text(item?.criteria), ...(sampleImage ? { sampleImage } : {}) }];
    }),
    delivery: entries(input?.delivery).slice(0, 12).map(item => ({
      title: text(item?.title, 150), format: text(item?.format, 80), timing: text(item?.timing, 120), description: text(item?.description),
    })).filter(item => item.title),
    inclusions: entries(input?.inclusions).slice(0, 12).map(item => ({ title: text(item?.title, 160) })).filter(item => item.title),
    questions: entries(input?.questions).slice(0, 20).map(item => ({
      question: text(item?.question, 240), answer: text(item?.answer),
    })).filter(item => item.question && item.answer),
  };
}

function programPatch(body: any) {
  const title = text(body.title, 180);
  if (!title) fail(400, 'Enter the program title.');
  const status = validStatus(body.status);
  const organiser = organisation(body.organiser);
  if (status !== 'Draft' && !organiser.name) fail(400, 'Name the primary organisation before publishing.');
  const accent = text(body.accent, 7);
  if (accent && !/^#[a-f0-9]{6}$/i.test(accent)) fail(400, 'Use a six-digit hex brand color.');
  const executive = {
    ...Object.fromEntries(programFields.map(field => [field, text(body[field])])),
    image: url(body.image, true), accent, organiser, featured: body.featured === true,
    ...(body.modules !== undefined ? { modules: entries(body.modules).map(item => ({
      title: text(item?.title, 150), duration: text(item?.duration, 100), description: text(item?.description),
    })).filter(item => item.title) } : {}),
    ...(body.groupNominations !== undefined ? { groupNominations: body.groupNominations === true } : {}),
    ...(body.qualifications !== undefined ? { qualifications: text(body.qualifications) } : {}),
    ...(body.courseMode !== undefined ? { courseMode: courseModes.find(mode => mode === body.courseMode) || '' } : {}),
    ...(body.landing !== undefined ? { landing: landingContent(body.landing) } : {}),
    ...(body.highlights !== undefined ? { highlights: entries(body.highlights).slice(0, 6)
      .map(item => ({ label: text(item?.label, 48), value: text(item?.value, 90) }))
      .filter(item => item.label && item.value) } : {}),
    ...(body.kind !== undefined ? { kind: body.kind === 'residential' ? 'residential' : 'executive' } : {}),
    ...(body.dossier !== undefined ? { dossier: dossier(body.dossier) } : {}),
    ...(body.sections !== undefined ? { sections: publicSections(body.sections) } : {}),
    partners: entries(body.partners).map(organisation).filter(partner => partner.name && partner.name.toLowerCase() !== organiser.name.toLowerCase()),
    instructors: entries(body.instructors).map(person => ({
      name: text(person?.name, 200), role: text(person?.role, 200), affiliation: text(person?.affiliation, 240),
      bio: text(person?.bio), photo: url(person?.photo, true), profile: url(person?.profile, true),
    })).filter(person => person.name),
  };
  return { title, description: text(body.description), status, executive };
}

function cohortPatch(body: any) {
  const title = text(body.title, 180);
  if (!title) fail(400, 'Enter the cohort title.');
  const status = validStatus(body.status);
  const startDate = date(body.startDate), endDate = date(body.endDate);
  const opens = date(body.opens), closes = date(body.closes);
  if ((startDate && endDate && startDate > endDate) || (opens && closes && opens > closes)) fail(400, 'End dates must follow their start dates.');
  const application = body.application === 'organiser' ? 'organiser' : 'codin';
  const applicationUrl = application === 'organiser' ? url(body.applicationUrl) : '';
  if (application === 'organiser' && status === 'Published' && !applicationUrl) fail(400, 'Enter the organiser’s application URL.');
  const feeTiers = body.feeTiers === undefined ? undefined : entries(body.feeTiers).map(item => {
    const label = text(item?.label, 100);
    if (!label || item.amount === '' || item.amount == null) fail(400, 'Enter a name and amount for each fee tier.');
    return { label, amount: number(item.amount) };
  });
  if (feeTiers && new Set(feeTiers.map(tier => tier.label.toLowerCase())).size !== feeTiers.length) fail(400, 'Give each fee tier a unique name.');
  const courses = entries(body.courses).map(item => {
    if (!objectId(item?.courseId)) fail(400, 'Choose existing courses from the course list.');
    return { courseId: String(item.courseId), isOptional: item.isOptional === true };
  });
  if (new Set(courses.map(course => course.courseId)).size !== courses.length) fail(400, 'Add each course only once.');
  return {
    title, description: text(body.description), status, startDate, endDate, courses,
    registrationState: body.registrationState === 'open' ? 'open' : 'closed',
    fee: number(body.fee), requiredCredits: number(body.requiredCredits), requiredCoursesCount: number(body.requiredCoursesCount, true),
    details: { opens, closes, application, applicationUrl, ...(feeTiers !== undefined ? { feeTiers } : {}), ...(body.dossier !== undefined ? { dossier: dossier(body.dossier) } : {}), location: text(body.location, 500), ...(body.sections !== undefined ? { sections: publicSections(body.sections) } : {}), deliveryFormat: text(body.deliveryFormat, 120), schedule: text(body.schedule), paymentInstructions: text(body.paymentInstructions) },
  };
}

function cloneCourse(course: any, cohort: any, index: number) {
  return {
    ...pick(course, clonedCourseFields),
    slug: cohort.slug + '-course-' + (index + 1),
    status: 'Draft', publicationState: 'draft', registrationState: 'closed',
    executiveCohortId: cohort._id, createdBy: cohort.createdBy, updatedBy: cohort.createdBy,
    subPages: (course.subPages || []).filter((page: any) => page.type === 'course_overview'),
    modulesList: (course.modulesList || []).map((module: any) => ({
      ...pick(module, ['_id', 'title', 'description']),
      materials: (module.materials || []).filter((material: any) => material.type !== 'live_lecture')
        .map((material: any) => pick(material, ['_id', 'title', 'type', 'description', 'group', 'url', 'driveFileId', 'text', 'youtubeVideoId'])),
    })),
  };
}

export function installExecutivePrograms(router: Router, auth: any, models: { Certification: any; Course: any; Registration: any }, residentialDossier: (course: any) => any) {
  const { Certification, Course, Registration } = models;
  const root = '/executive-programs';
  const handle = (handler: (req: any, res: any) => Promise<void>) => async (req: any, res: any) => {
    try { await handler(req, res); } catch (error: any) {
      const status = error.status || (error.code === 11000 ? 409 : error.name === 'ValidationError' ? 400 : 500);
      if (status === 500) console.error('Executive program operation failed', error);
      res.status(status).json({ error: status === 500 ? 'Executive program operation failed.' : error.code === 11000 ? 'This program or cohort already exists.' : error.message });
    }
  };
  const editor = (user: any, record?: any) => user && (['admin', 'superadmin'].includes(user.role) || (record && String(record.createdBy) === String(user._id)));
  async function findProgram(slug: string, user?: any) {
    const program = await Certification.findOne({ slug, executive: { $exists: true }, ...(user ? {} : { status: publicStatus }) }).lean();
    if (!program || (user && !editor(user, program))) fail(404, 'Program not found.');
    return program;
  }
  async function findCohort(program: any, slug: string, includeDraft = false) {
    const cohort = await Certification.findOne({
      slug, 'executiveCohort.programId': program._id, ...(includeDraft ? {} : { status: publicStatus }),
    }).lean();
    if (!cohort) fail(404, 'Cohort not found.');
    return cohort;
  }
  async function courseViews(cohort: any, includeDraft = false): Promise<ExecutiveCohort> {
    const courses = await Course.find({ _id: { $in: cohort.courses.map((link: any) => link.courseId) }, deleted: { $ne: true },
      ...(includeDraft ? {} : { status: { $nin: ['Draft', 'Trash'] }, publicationState: { $ne: 'draft' } }) })
      .select('title slug credits description').lean();
    return {
      ...pick(cohort, ['_id', '__v', 'slug', 'title', 'description', 'status', 'startDate', 'endDate', 'registrationState', 'fee', 'requiredCredits', 'requiredCoursesCount']),
      ...pick(cohort.executiveCohort, ['location', 'deliveryFormat', 'sections', 'schedule', 'application', 'applicationUrl', 'opens', 'closes', 'copiedFrom', 'paymentInstructions', 'dossier', 'legacyCourseSlug', 'feeTiers']),
      courses: cohort.courses.flatMap((link: any) => {
        const course = courses.find((item: any) => String(item._id) === link.courseId);
        return course ? [{ ...pick(course, ['title', 'slug', 'credits', 'description']), courseId: link.courseId, isOptional: link.isOptional }] : [];
      }),
    } as ExecutiveCohort;
  }
  async function programView(program: any, admin = false) {
    const cohorts = await Certification.find({
      'executiveCohort.programId': program._id, ...(admin ? {} : { status: publicStatus }),
    }).sort({ startDate: -1, createdAt: -1 }).lean();
    return {
      ...pick(program, ['_id', '__v', 'slug', 'title', 'description', 'status']), ...program.executive,
      cohorts: await Promise.all(cohorts.map((cohort: any) => admin
        ? courseViews(cohort, admin)
        : { ...pick(cohort, ['_id', 'slug', 'title', 'status', 'startDate', 'endDate', 'registrationState', 'fee']), ...pick(cohort.executiveCohort, ['opens', 'closes', 'location', 'deliveryFormat', 'application', 'applicationUrl', 'feeTiers']), dossier: {
            subPages: (cohort.executiveCohort.dossier?.subPages || []).filter((page: any) => page?.type === 'course_overview')
              .map((page: any) => ({ ...pick(page, ['slug', 'title', 'type']), content: { modules: entries(page.content?.modules).map(item => pick(item, ['title', 'description', 'duration'])) } })),
            registrationCard: {
            ...pick(cohort.executiveCohort.dossier?.registrationCard, ['actionPhases', 'paymentDeadline']),
            fees: feeSummary(cohort.executiveCohort.dossier),
          } } })),
    };
  }
  function version(record: any, expected: number) {
    if (!Number.isInteger(expected)) fail(428, 'Reload this editor before saving.');
    if ((record.__v || 0) !== expected) fail(409, 'This record changed in another editor. Your changes remain here.');
    return { _id: record._id, __v: expected };
  }
  async function linkCourses(cohort: any, links: any[], session: mongoose.ClientSession) {
    let unpublishedCourses = 0;
    for (const link of links) {
      const course = await Course.findById(link.courseId).session(session);
      if (!course || course.deleted || (course.executiveCohortId && !course.executiveCohortId.equals(cohort._id))
        || (!course.executiveCohortId && (course.status !== 'Draft' || course.linkedCerts?.length || course.certIds?.length))) {
        fail(400, 'Choose a draft reserved for this cohort or create a new course.');
      }
      if (['Draft', 'Trash', 'Archived', 'Closed'].includes(course.status) || ['draft', 'archived'].includes(course.publicationState)) unpublishedCourses++;
      if (!course.executiveCohortId) {
        if (await Registration.exists({ eventSlug: course.slug }).session(session)) fail(400, 'This course already has learners. Create a new course for the cohort.');
        course.executiveCohortId = cohort._id;
        await course.save({ session });
      }
    }
    if (cohort.status === 'Published' && cohort.registrationState === 'open') {
      const issues = cohortReadiness({ ...cohort.toObject(), ...cohort.executiveCohort }, unpublishedCourses);
      if (issues.length) fail(400, issues.join(' '));
    }
  }
  async function registration(req: any, res: any, managed: boolean) {
    const program = await findProgram(req.params.program, managed ? req.user : undefined);
    const cohort = await findCohort(program, req.params.cohort, managed);
    const view = await courseViews(cohort);
    if (!managed && (program.status !== 'Published' || view.application !== 'codin' || !cohortApplicationsOpen(view))) fail(403, 'Applications are closed.');
    const email = text(managed ? req.body.email : req.user.email, 320).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid participant email.');
    const eventSlug = cohort.executiveCohort.legacyCourseSlug || cohort.slug;
    const existing = await Registration.findOne({ eventSlug, email }).lean();
    if (existing && !managed) { res.json({ participant: participantView(existing, cohort) }); return; }
    const selected = cohortCourseSelection(view, entries(req.body.optional).map(String));
    if (!selected?.length || view.courses.length !== cohort.courses.length) fail(400, 'Select courses that meet the cohort requirements. All courses must be published before enrollment.');
    const selectedIds = selected as string[];
    const chosenTier = view.feeTiers?.find(tier => tier.label === req.body.feeTier);
    if (view.feeTiers?.length && (!managed || req.body.feeTier) && !chosenTier) fail(400, 'Choose a valid fee tier.');
    const fee = chosenTier?.amount ?? existing?.fee ?? view.fee ?? 0;
    const filter = existing ? { _id: existing._id } : { eventSlug, email, executiveCourses: { $exists: true } };
    const details = {
      name: text(managed ? req.body.name : req.user.name, 240) || email,
      executiveCourses: selectedIds, fee, ...(chosenTier ? { feeCategory: chosenTier.label } : {}), isPublished: true,
      admissionStatus: managed ? 'Confirmed' : 'Pending',
      paymentStatus: fee === 0 || existing?.paymentStatus === 'Confirmed' && fee === existing.fee || managed && req.body.paymentConfirmed === true ? 'Confirmed' : 'Pending',
    };
    const participant = await Registration.findOneAndUpdate(filter,
      managed ? { $set: details, $setOnInsert: { eventSlug, email } }
        : { $setOnInsert: { ...details, eventSlug, email } },
      { new: true, upsert: true, setDefaultsOnInsert: true });
    res.json({ participant });
  }

  function participantView(participant: any, cohort: any) {
    if (!participant || participant.executiveCourses?.length || !cohort.executiveCohort.legacyCourseId) return participant;
    return { ...participant, executiveCourses: [cohort.executiveCohort.legacyCourseId] };
  }

  router.post(root + '/convert-residential', auth, handle(async (req, res) => {
    if (!editor(req.user)) fail(403, 'Admin access is required to convert a course.');
    if (!objectId(req.body.courseId)) fail(400, 'Choose a saved Residential course.');
    const result = await mongoose.connection.transaction(async session => {
      const source = await Course.findById(req.body.courseId).session(session).lean();
      if (!source || source.deleted || !/residential/i.test(source.type || '')) fail(404, 'Residential course not found.');
      if (source.executiveCohortId) {
        const previous = await Certification.findById(source.executiveCohortId).session(session).lean();
        if (previous?.executiveCohort?.legacyCourseSlug === source.slug) {
          const existing = await Certification.findById(previous.executiveCohort.programId).session(session).lean();
          if (existing) return { program: existing, cohort: previous };
        }
        fail(409, 'This course is already assigned to another cohort.');
      }
      version(source, req.body.__v);
      const title = text(req.body.title, 180) || source.title;
      const slug = slugify(title);
      if (!slug || slug === 'manage') fail(400, 'Enter a distinct program title.');
      const state = getEffectiveStatus(source);
      const status = state === 'Draft' ? 'Draft' : state === 'Archived' ? 'Archived' : 'Published';
      const old = residentialDossier(source);
      const partners = entries(old.collaborators).filter(item => text(item?.name).toLowerCase() !== text(req.body.organiser?.name).toLowerCase());
      const patch = programPatch({
        title, status, kind: req.body.kind === 'executive' ? 'executive' : 'residential',
        organiser: req.body.organiser, partners, description: source.description,
        image: typeof source.image === 'string' && /^(https?:\/\/|\/(?!\/))/i.test(source.image) ? source.image : '',
      });
      const [program] = await Certification.create([{ ...patch, slug, createdBy: req.user._id, updatedBy: req.user._id }], { session });
      const chapters = dossier({ ...old, subPages: courseOverviewPages({ ...old, tagline: old.longDescription || old.tagline }) });
      const external = old.registrationCard?.buttonLink;
      const [cohort] = await Certification.create([{
        slug: 'edp-cohort-' + slug + '-' + String(source._id).slice(-8), title: source.iteration || source.title,
        description: source.description, status, startDate: source.startDate, endDate: source.endDate, fee: old.fee || 0,
        registrationState: source.registrationState || (source.status === 'Enrollment Open' ? 'open' : 'closed'),
        courses: [{ courseId: String(source._id), isOptional: false }], createdBy: req.user._id, updatedBy: req.user._id,
        executiveCohort: { programId: program._id, legacyCourseId: String(source._id), legacyCourseSlug: source.slug,
          location: old.location, deliveryFormat: 'In person', paymentInstructions: old.registrationCard?.paymentMarkdown,
          application: /^https?:\/\//i.test(external || '') ? 'organiser' : 'codin',
          applicationUrl: /^https?:\/\//i.test(external || '') ? external : '', dossier: chapters },
      }], { session });
      const revision = source.__v || 0;
      const updated = await Course.updateOne({ _id: source._id, executiveCohortId: { $exists: false },
        ...(revision === 0 ? { $or: [{ __v: 0 }, { __v: { $exists: false } }] } : { __v: revision }),
      }, { $set: { executiveCohortId: cohort._id }, $inc: { __v: 1 } }, { session });
      if (!updated.modifiedCount) fail(409, 'This course changed. Reload it before converting.');
      return { program, cohort };
    });
    res.json({ program: await programView(result.program, true), cohort: await courseViews(result.cohort, true) });
  }));

  router.get(root, handle(async (_req, res) => {
    const programs = await Certification.find({ executive: { $exists: true }, status: publicStatus }).sort({ 'executive.featured': -1, title: 1 }).lean();
    res.json({ executivePrograms: await Promise.all(programs.map((program: any) => programView(program))) });
  }));
  router.get(root + '/manage', auth, handle(async (req, res) => {
    const programs = await Certification.find({ executive: { $exists: true }, ...(editor(req.user) ? {} : { createdBy: req.user._id }) }).sort({ title: 1 }).lean();
    res.json({ programs: await Promise.all(programs.map((program: any) => programView(program, true))) });
  }));
  router.get(root + '/:program/preview', auth, handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const parent = await findProgram(req.params.program, req.user);
    const selected = typeof req.query.cohort === 'string' ? await findCohort(parent, req.query.cohort, true) : undefined;
    const program = await programView(parent);
    if (selected) {
      const cohort = await courseViews(selected);
      program.cohorts = [...program.cohorts.filter(item => item.slug !== cohort.slug), cohort];
    }
    res.json({ program });
  }));
  let nominationWindowEnds = 0;
  const nominationAttempts = new Map<string, number>();
  const nominationCollection = () => mongoose.connection.collection('executive_group_nominations');
  router.post(root + '/:program/nominations', handle(async (req, res) => {
    const now = Date.now();
    if (now >= nominationWindowEnds) {
      nominationWindowEnds = now + 60_000;
      nominationAttempts.clear();
    }
    const source = req.ip || 'unknown';
    const attempts = nominationAttempts.get(source) || 0;
    if (attempts >= 20) fail(429, 'Too many submissions. Try again in a minute.');
    nominationAttempts.set(source, attempts + 1);
    const program = await findProgram(req.params.program);
    if (program.status !== 'Published' || program.executive.groupNominations !== true) fail(404, 'Group nominations are unavailable.');
    const cohortSlug = text(req.body?.cohort, 180);
    const cohort = cohortSlug ? await findCohort(program, cohortSlug) : undefined;
    if (cohort && cohort.status !== 'Published') fail(404, 'Group nominations are unavailable for this cohort.');
    const organisation = text(req.body?.organisation, 180);
    const contact = text(req.body?.contact, 120);
    const email = text(req.body?.email, 254).toLowerCase();
    const groupSize = Number(req.body?.groupSize);
    if (!organisation || !contact || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
      !Number.isSafeInteger(groupSize) || groupSize < 1) fail(400, 'Enter your organisation, contact name, email and expected group size.');
    const note = text(req.body?.note, 1000);
    const identity = { programId: program._id, cohortSlug, email, organisation, contact, groupSize, note };
    const id = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
    await nominationCollection().updateOne({ _id: id } as any, {
      $setOnInsert: { ...identity, cohortTitle: cohort?.title || '', createdAt: new Date() },
    }, { upsert: true });
    res.status(201).json({ received: true });
  }));
  router.get(root + '/:program/nominations', auth, handle(async (req, res) => {
    const program = await findProgram(req.params.program, req.user);
    res.set('Cache-Control', 'no-store');
    const nominations = await nominationCollection().find({ programId: program._id }).sort({ createdAt: -1 }).limit(200).toArray();
    res.json({ nominations });
  }));
  router.get(root + '/:program', handle(async (req, res) => {
    res.json({ program: await programView(await findProgram(req.params.program)) });
  }));
  router.post(root, auth, handle(async (req, res) => {
    if (!editor(req.user)) fail(403, 'Admin access is required to create programs.');
    const patch = programPatch(req.body);
    const name = slugify(patch.title);
    const slug = name === 'manage' ? 'manage-program' : name;
    if (!slug) fail(400, 'Use a title containing letters or numbers.');
    const program = await Certification.create({ ...patch, slug, createdBy: req.user._id, updatedBy: req.user._id });
    res.status(201).json({ program: await programView(program, true) });
  }));
  router.put(root + '/:program', auth, handle(async (req, res) => {
    const current = await findProgram(req.params.program, req.user);
    const patch = programPatch(req.body);
    const program = await Certification.findOneAndUpdate(version(current, req.body.__v),
      { $set: { ...patch, executive: { ...current.executive, ...patch.executive }, updatedBy: req.user._id }, $inc: { __v: 1 } }, { new: true });
    if (!program) fail(409, 'This program changed in another editor.');
    res.json({ program: await programView(program, true) });
  }));
  const cohortRoute = root + '/:program/cohorts';
  router.get(cohortRoute + '/:cohort', handle(async (req, res) => {
    const parent = await findProgram(req.params.program);
    const cohort = await courseViews(await findCohort(parent, req.params.cohort));
    const program = await programView(parent);
    res.json({ program: { ...program, cohorts: program.cohorts.map(item => item.slug === cohort.slug ? cohort : item) } });
  }));
  router.post(cohortRoute, auth, handle(async (req, res) => {
    const program = await findProgram(req.params.program, req.user);
    const { details, ...patch } = cohortPatch(req.body);
    const suffix = slugify(patch.title);
    if (!suffix) fail(400, 'Use a cohort title containing letters or numbers.');
    const slug = 'edp-cohort-' + program.slug + '-' + suffix;
    const copiedFrom = text(req.body.copiedFrom, 300);
    const source = copiedFrom ? await findCohort(program, copiedFrom, true) : null;
    const alreadySaved = source && await Certification.findOne({ slug, 'executiveCohort.programId': program._id, 'executiveCohort.copiedFrom': copiedFrom });
    if (alreadySaved) { res.json({ cohort: await courseViews(alreadySaved, true) }); return; }
    let saved: any;
    try {
      saved = await mongoose.connection.transaction(async session => {
        const [cohort] = await Certification.create([{
          ...patch, slug, createdBy: req.user._id, updatedBy: req.user._id,
          executiveCohort: { ...details, programId: program._id, copiedFrom },
          ...(source ? { status: 'Draft', registrationState: 'closed', courses: [], requiredCredits: source.requiredCredits, requiredCoursesCount: source.requiredCoursesCount } : {}),
        }], { session });
        if (source) {
          const courses = await Course.find({ _id: { $in: source.courses.map((item: any) => item.courseId) }, deleted: { $ne: true } }).session(session).lean();
          if (courses.length !== source.courses.length) fail(409, 'A source course is missing or has been deleted.');
          const copies = await Course.insertMany(source.courses.map((link: any, index: number) => {
            const original = courses.find((course: any) => String(course._id) === link.courseId);
            return cloneCourse({ ...original, modulesList: residentialDossier(original).modulesList }, cohort, index);
          }), { session });
          cohort.courses = copies.map((course: any, index: number) => ({ courseId: String(course._id), isOptional: source.courses[index].isOptional }));
          await cohort.save({ session });
        } else {
          await linkCourses(cohort, patch.courses, session);
        }
        return cohort;
      });
    } catch (error: any) {
      if (error.code !== 11000 || !source) throw error;
      saved = await Certification.findOne({ slug, 'executiveCohort.programId': program._id, 'executiveCohort.copiedFrom': copiedFrom });
      if (!saved) throw error;
    }
    res.status(201).json({ cohort: await courseViews(saved, true) });
  }));
  router.put(cohortRoute + '/:cohort', auth, handle(async (req, res) => {
    const program = await findProgram(req.params.program, req.user);
    const current = await findCohort(program, req.params.cohort, true);
    const { details, ...patch } = cohortPatch(req.body);
    const filter = version(current, req.body.__v);
    const saved = await mongoose.connection.transaction(async session => {
      const cohort = await Certification.findOneAndUpdate(filter, { $set: {
        ...patch, executiveCohort: { ...current.executiveCohort, ...details }, updatedBy: req.user._id,
      }, $inc: { __v: 1 } }, { new: true, session });
      if (!cohort) fail(409, 'This cohort changed in another editor.');
      await linkCourses(cohort, patch.courses, session);
      return cohort;
    });
    res.json({ cohort: await courseViews(saved, true) });
  }));
  router.post(cohortRoute + '/:cohort/apply', auth, handle((req, res) => registration(req, res, false)));
  router.get(cohortRoute + '/:cohort/me', auth, handle(async (req, res) => {
    const program = await Certification.findOne({ slug: req.params.program, executive: { $exists: true } }).lean();
    if (!program) fail(404, 'Program not found.');
    const cohort = await findCohort(program, req.params.cohort, true);
    const participant = await Registration.findOne({ eventSlug: cohort.executiveCohort.legacyCourseSlug || cohort.slug, email: text(req.user.email).toLowerCase() }).lean();
    res.json({ participant: participantView(participant, cohort) });
  }));
  router.get(cohortRoute + '/:cohort/participants', auth, handle(async (req, res) => {
    const program = await findProgram(req.params.program, req.user);
    const cohort = await findCohort(program, req.params.cohort, true);
    const participants = await Registration.find({ eventSlug: cohort.executiveCohort.legacyCourseSlug || cohort.slug }).sort({ name: 1 }).lean();
    res.json({ participants: participants.map((item: any) => participantView(item, cohort)) });
  }));
  router.post(cohortRoute + '/:cohort/participants', auth, handle((req, res) => registration(req, res, true)));
}

export async function enrolledLearningSlugs(user: any, Registration: any, Course: any) {
  const emails = [user.email, ...(user.emails || [])].filter(Boolean);
  const rows = await Registration.find({
    email: { $in: [...new Set([...emails, ...emails.map((email: string) => email.toLowerCase())])] },
    admissionStatus: 'Confirmed', paymentStatus: 'Confirmed',
  }).select('eventSlug executiveCourses').lean();
  const slugs = new Set<string>(rows.filter((row: any) => !isExecutiveCohortSlug(row.eventSlug)).map((row: any) => row.eventSlug));
  const cohortCourses = rows.flatMap((row: any) => row.executiveCourses || []);
  if (cohortCourses.length) {
    const courses = await Course.find({ _id: { $in: cohortCourses }, executiveCohortId: { $exists: true }, deleted: { $ne: true } }).select('slug').lean();
    courses.forEach((course: any) => slugs.add(course.slug));
  }
  return slugs;
}
