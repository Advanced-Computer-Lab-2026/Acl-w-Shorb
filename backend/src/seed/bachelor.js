/**
 * Seed for Sprint 3 bachelor topic selection (Bachleor.md). Called by seed.js after the students exist:
 *   - one published cycle for the next Winter / Spring term, with dates counted from now (open for proposals
 *     and ranking when seeded),
 *   - the topics in data.bachelorTopics (open, draft, withdrawn, one with an inactive supervisor),
 *   - the R60 registrations of data.bachelorAdvisingStudents marked bachelorRegistration (eligible advising students).
 * Every document follows the API's rules: the same rule functions check them here.
 */
import * as E from '../constants/index.js';
import {
  BachelorCycle, BachelorProposal, BachelorRanking, BachelorTopic, Instructor, Notification,
} from '../models/index.js';
import personSnapshot from '../utils/personSnapshot.js';
import {
  cycleDateProblems, cycleSettingProblems, proposalFieldProblems, rankableForStudent, rankingProblems, titleKey, topicFieldProblems,
} from '../services/bachelorRules.js';
import { DEFAULT_BACHELOR_RULES, bachelorEligibility, isOnProbation } from '../services/advisingRules.js';
import * as data from './data.js';

const DAY = 24 * 60 * 60 * 1000;
// Deadlines at 23:59 Cairo time (UTC+2 in winter) on the day `days` from now; the opening at 08:00 Cairo.
const cairoDayAt = (now, days, hour, minute) => {
  const d = new Date(now.getTime() + days * DAY);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour - 2, minute));
};

export function buildBachelorSeed({
  now, currentTerm, terms, students, advisors, coordinator, instructors, courses, attemptsByStudent, probationThreshold,
}) {
  const problems = [];
  const fail = (message) => problems.push(message);

  // B1: the cycle is for the next Winter / Spring term after the current one.
  const bachelorTerm = terms
    .filter((t) => [E.SEASONS.WINTER, E.SEASONS.SPRING].includes(t.season) && t.termStart > currentTerm.termStart)
    .sort((a, b) => a.termStart - b.termStart)[0];
  if (!bachelorTerm) {
    fail('no Winter / Spring term after the current term, so no bachelor cycle can be seeded');
    return { cycles: [], topics: [], instructors: [], problems };
  }
  const termName = `${bachelorTerm.season[0].toUpperCase()}${bachelorTerm.season.slice(1)} ${bachelorTerm.academicYear}`;

  const plan = data.bachelorCycle;
  const latestRelease = bachelorTerm.termStart.getTime() - 2 * DAY;
  const releaseAt = new Date(Math.min(cairoDayAt(now, plan.releaseInDays, 23, 59).getTime(), latestRelease));
  const rankingDeadline = new Date(Math.min(cairoDayAt(now, plan.rankingDeadlineInDays, 23, 59).getTime(), releaseAt.getTime() - 3 * DAY));
  const proposalDeadline = new Date(Math.min(cairoDayAt(now, plan.proposalDeadlineInDays, 23, 59).getTime(), rankingDeadline.getTime() - 2 * DAY));
  const opensAt = cairoDayAt(now, plan.opensInDays, 8, 0);
  const coordinatorSnap = personSnapshot(coordinator);
  const cycle = new BachelorCycle({
    term: bachelorTerm._id,
    termName,
    opensAt,
    proposalDeadline,
    rankingDeadline,
    releaseAt,
    rankCount: plan.rankCount,
    maxStudentsPerSupervisor: null,
    publishedAt: new Date(opensAt.getTime() - DAY),
    publishedBy: coordinatorSnap,
    createdBy: coordinatorSnap,
    updatedBy: coordinatorSnap,
    createdAt: new Date(opensAt.getTime() - 3 * DAY),
  });
  cycleDateProblems(cycle, { termStart: bachelorTerm.termStart }).forEach((p) => fail(`cycle: ${p.message}`));
  cycleSettingProblems(cycle).forEach((p) => fail(`cycle: ${p.message}`));
  if (releaseAt <= now || opensAt > now || proposalDeadline <= now) {
    fail(`cycle: ${termName} starts too soon to seed a cycle that is open now; move the term or the cycle dates in data.bachelorCycle`);
  }

  // B9: inactive doctors exist only for the inactive-supervisor case.
  const inactiveDoctors = data.bachelorInactiveDoctors.map((d) => new Instructor({ ...d, kind: E.INSTRUCTOR_KINDS.DOCTOR, isActive: false }));

  /* Topics (B2) */
  const byEmail = new Map([...instructors, ...inactiveDoctors].map((i) => [i.email, i]));
  const courseByCode = new Map(courses.map((c) => [c.code.toUpperCase(), c]));
  const titles = new Set();
  const topics = data.bachelorTopics.map((spec) => {
    const supervisor = byEmail.get(spec.supervisor);
    const coSupervisor = spec.coSupervisor ? byEmail.get(spec.coSupervisor) : null;
    if (!supervisor || supervisor.kind !== E.INSTRUCTOR_KINDS.DOCTOR) fail(`${spec.title}: supervisor ${spec.supervisor} is not a doctor`);
    if (spec.coSupervisor && (!coSupervisor || coSupervisor.kind !== E.INSTRUCTOR_KINDS.TA)) fail(`${spec.title}: co-supervisor ${spec.coSupervisor} is not a TA`);
    if (coSupervisor && !coSupervisor.isActive) fail(`${spec.title}: co-supervisor must be active`);
    const recommended = (spec.recommended || []).map((code) => {
      const course = courseByCode.get(code.toUpperCase());
      if (!course) fail(`${spec.title}: unknown recommended course ${code}`);
      return course?._id;
    }).filter(Boolean);
    const key = spec.title.toLowerCase();
    if (titles.has(key)) fail(`duplicate topic title ${spec.title}`);
    titles.add(key);
    const status = spec.status || E.BACHELOR_TOPIC_STATUS.OPEN;
    const values = {
      title: spec.title,
      description: spec.description,
      majors: [...spec.majors].sort(),
      supervisor: supervisor?._id,
      coSupervisor: coSupervisor?._id ?? null,
      capacity: spec.capacity ?? 1,
      type: spec.type,
      location: spec.location || E.BACHELOR_TOPIC_LOCATIONS.CAIRO,
      partner: spec.partner || '',
      skills: spec.skills || [],
      recommendedCourses: recommended,
    };
    topicFieldProblems(values).forEach((p) => fail(`${spec.title}: ${p.message}`));
    return new BachelorTopic({
      ...values,
      cycle: cycle._id,
      status,
      source: E.BACHELOR_TOPIC_SOURCES.CATALOG,
      publishedAt: status === E.BACHELOR_TOPIC_STATUS.DRAFT ? null : opensAt,
      ...(status === E.BACHELOR_TOPIC_STATUS.WITHDRAWN ? {
        withdrawal: { at: new Date(now.getTime() - DAY), by: coordinatorSnap, note: spec.withdrawNote || '' },
      } : {}),
      createdBy: coordinatorSnap,
      updatedBy: coordinatorSnap,
      createdAt: new Date(opensAt.getTime() - 2 * DAY),
    });
  });

  // R60 registrations: the advisor registered the next term's project, which R59 must allow (B1 eligibility).
  const specs = new Map(data.bachelorAdvisingStudents.map((s) => [s.studentId, s]));
  students.filter((s) => specs.get(s.studentId)?.bachelorRegistration).forEach((student) => {
    const spec = specs.get(student.studentId);
    const advisor = advisors[spec.advisor];
    const attempts = attemptsByStudent.get(String(student._id)) || [];
    const curriculum = courses.filter((c) => !c.isBachelorProject && c.courseType !== E.COURSE_TYPES.ELECTIVE
      && c.placements.some((p) => ['ALL', student.major].includes(p.major)));
    const eligibility = bachelorEligibility({
      student,
      attempts,
      curriculumCourses: curriculum,
      rules: DEFAULT_BACHELOR_RULES,
      isProbation: isOnProbation(student, probationThreshold),
      bachelorProjectCourseIds: courses.filter((c) => c.isBachelorProject).map((c) => c._id),
    });
    if (!eligibility.eligible) fail(`${student.fullName} is registered for the bachelor project but not eligible (R59): ${eligibility.reasons.join('; ')}`);
    student.bachelorProjectRegistration = {
      term: bachelorTerm._id,
      season: bachelorTerm.season,
      registeredBy: personSnapshot(advisor),
      registeredAt: new Date(now.getTime() - 3 * DAY),
    };
  });

  /* Proposals (B5) and rankings (B6): only for students who take part (B1). */
  const HOUR = 60 * 60 * 1000;
  const byStudentId = new Map(students.map((st) => [st.studentId, st]));
  const takesPart = (st) => E.BACHELOR_MAJORS.includes(st.major) && st.accountStatus !== E.ACCOUNT_STATUS.INACTIVE && (
    (st.studentType === E.STUDENT_TYPES.NORMAL && st.currentSemester === 7)
    || String(st.bachelorProjectRegistration?.term) === String(bachelorTerm._id));
  const studentFor = (studentId, what) => {
    const st = byStudentId.get(studentId);
    if (!st) fail(`${what}: no student ${studentId}`);
    else if (!takesPart(st)) fail(`${what}: ${st.fullName} does not take part in the ${termName} cycle`);
    return st;
  };
  const notifications = [];
  const proposals = [];
  const active = new Set();
  (data.bachelorProposals || []).forEach((spec) => {
    const st = studentFor(spec.student, `proposal "${spec.title}"`);
    if (!st) return;
    const supervisor = byEmail.get(spec.supervisor);
    const coSupervisor = spec.coSupervisor ? byEmail.get(spec.coSupervisor) : null;
    if (!supervisor?.isActive || supervisor.kind !== E.INSTRUCTOR_KINDS.DOCTOR) fail(`proposal "${spec.title}": the supervisor must be an active doctor`);
    if (spec.coSupervisor && (!coSupervisor?.isActive || coSupervisor.kind !== E.INSTRUCTOR_KINDS.TA)) fail(`proposal "${spec.title}": the co-supervisor must be an active TA`);
    const values = {
      title: spec.title, description: spec.description, supervisor: supervisor?._id, coSupervisor: coSupervisor?._id ?? null, type: spec.type,
      location: spec.location || E.BACHELOR_TOPIC_LOCATIONS.CAIRO, partner: spec.partner || '', skills: spec.skills || [], motivation: spec.motivation,
    };
    proposalFieldProblems(values).forEach((pr) => fail(`proposal "${spec.title}": ${pr.message}`));
    if (topics.some((t) => t.titleKey === titleKey(spec.title))) fail(`proposal "${spec.title}": a catalogue topic already has this title`);
    if (['pending', 'accepted'].includes(spec.status)) {
      if (active.has(spec.student)) fail(`${st.fullName} has more than one pending / accepted proposal`);
      active.add(spec.student);
    }
    const submittedAt = new Date(opensAt.getTime() + spec.hoursAfterOpen * HOUR);
    const withdrawn = spec.status === 'withdrawn';
    const decidedAt = spec.decidedHoursAfterOpen ? new Date(opensAt.getTime() + spec.decidedHoursAfterOpen * HOUR) : null;
    const withdrawnAt = withdrawn ? new Date(opensAt.getTime() + spec.withdrawnHoursAfterOpen * HOUR) : null;
    if (withdrawn && (!spec.withdrawnHoursAfterOpen || withdrawnAt > now || withdrawnAt > proposalDeadline)) fail(`proposal "${spec.title}": a withdrawn proposal needs withdrawnHoursAfterOpen, before now and the deadline`);
    if (submittedAt > now || submittedAt > proposalDeadline || (decidedAt && (decidedAt <= submittedAt || decidedAt > now))) {
      fail(`proposal "${spec.title}": it must be submitted after the opening, before the deadline, and decided after that and before now`);
    }
    if (!['pending', 'withdrawn'].includes(spec.status) && !decidedAt) fail(`proposal "${spec.title}": a decided proposal needs decidedHoursAfterOpen`);
    if (spec.status === 'rejected' && !spec.note) fail(`proposal "${spec.title}": a rejection needs a note`);
    const studentSnap = personSnapshot({ ...st.toObject(), role: E.ROLES.STUDENT });
    const proposal = new BachelorProposal({
      ...values, cycle: cycle._id, student: st._id, studentSnapshot: studentSnap, major: st.major, status: spec.status,
      ...(decidedAt ? { decision: { by: coordinatorSnap, at: decidedAt, note: spec.note || '' } } : {}),
      history: [
        { to: 'pending', by: studentSnap, at: submittedAt, note: 'Proposal submitted' },
        ...(decidedAt ? [{ from: 'pending', to: spec.status, by: coordinatorSnap, at: decidedAt, note: spec.note || '' }] : []),
        ...(withdrawn ? [{ from: 'pending', to: 'withdrawn', by: studentSnap, at: withdrawnAt, note: 'Withdrawn by the student' }] : []),
      ],
      createdAt: submittedAt,
    });
    if (spec.status === 'accepted') {
      // Accepting creates the reserved topic (as decideProposal does).
      const topic = new BachelorTopic({
        cycle: cycle._id, title: spec.title, description: spec.description, majors: [st.major], supervisor: supervisor?._id, coSupervisor: coSupervisor?._id ?? null,
        capacity: 1, type: spec.type, location: values.location, partner: values.partner, skills: values.skills, recommendedCourses: [],
        status: E.BACHELOR_TOPIC_STATUS.OPEN, source: E.BACHELOR_TOPIC_SOURCES.PROPOSAL, reservedFor: st._id, proposal: proposal._id,
        publishedAt: decidedAt, createdBy: coordinatorSnap, updatedBy: coordinatorSnap, createdAt: decidedAt,
      });
      proposal.topic = topic._id;
      topics.push(topic);
    }
    proposals.push(proposal);
    if (spec.status === 'pending') {
      notifications.push(new Notification({
        recipient: coordinator._id, type: E.NOTIFICATION_TYPES.BACHELOR_PROPOSAL_SUBMITTED, title: 'Bachelor topic proposal needs review',
        message: `${st.fullName} (${st.studentId}, ${st.major}) proposed "${spec.title}".`, link: `/bachelor/proposals/${proposal._id}`,
        entity: { kind: 'BachelorProposal', id: proposal._id }, createdAt: submittedAt,
      }));
    } else if (!withdrawn) {
      notifications.push(new Notification({
        recipient: st._id, type: E.NOTIFICATION_TYPES.BACHELOR_PROPOSAL_DECIDED,
        title: `Your bachelor topic proposal was ${spec.status}`,
        message: spec.status === 'accepted'
          ? `"${spec.title}" is now your reserved bachelor topic, so you don't need to rank. Note: ${spec.note}`
          : `"${spec.title}" was rejected. Note: ${spec.note} You can submit another proposal before the deadline, and you can still rank topics.`,
        link: '/student/bachelor/proposal', entity: { kind: 'BachelorProposal', id: proposal._id }, createdAt: decidedAt,
      }));
    }
  });

  const rankings = (data.bachelorRankings || []).map((spec) => {
    const st = studentFor(spec.student, 'ranking');
    if (!st) return null;
    if (proposals.some((pr) => String(pr.student) === String(st._id) && pr.status === 'accepted')) fail(`${st.fullName} has an accepted proposal, so does not rank`);
    const rankable = topics.filter((t) => rankableForStudent(t, st)).sort((a, b) => a.title.localeCompare(b.title));
    const first = spec.first.map((title) => rankable.find((t) => t.title === title) || fail(`ranking of ${st.fullName}: "${title}" is not rankable for them`)).filter(Boolean);
    const rest = rankable.filter((t) => !first.includes(t)).slice(0, Math.max(0, spec.total - first.length));
    const ids = [...first, ...rest].map((t) => t._id);
    if (ids.length !== spec.total) fail(`ranking of ${st.fullName}: only ${ids.length} topics can be ranked, not ${spec.total}`);
    rankingProblems(ids, { rankableIds: new Set(rankable.map((t) => String(t._id))), rankCount: cycle.rankCount }).forEach((pr) => fail(`ranking of ${st.fullName}: ${pr}`));
    return new BachelorRanking({ cycle: cycle._id, student: st._id, topics: ids, updatedAt: new Date(opensAt.getTime() + 40 * HOUR) });
  }).filter(Boolean);

  return {
    cycles: [cycle], topics, instructors: inactiveDoctors, proposals, rankings, notifications, problems,
  };
}
