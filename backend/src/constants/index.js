/**
 * Single source of truth for every enum / status string in the project.
 * ALWAYS import from here (server) or from GET /api/meta/enums (React).
 * Never type a status string by hand.
 *
 * Adding a value = safe (additive). Renaming/removing a value = data migration:
 * announce it to the team and update the seed in the same PR.
 */

const ROLES = Object.freeze({
  STUDENT: 'student',
  ADVISOR: 'advisor',
  COORDINATOR: 'coordinator',
  ADMINISTRATOR: 'administrator',
});

const USER_KINDS = Object.freeze({ STUDENT: 'Student', STAFF: 'Staff' });

const ACCOUNT_STATUS = Object.freeze({ ACTIVE: 'active', INACTIVE: 'inactive' });
const ENROLLMENT_STATUS = Object.freeze({ ACTIVE: 'active', INACTIVE: 'inactive' });

const STUDENT_TYPES = Object.freeze({ NORMAL: 'normal', ADVISING: 'advising' });

// Evaluation DB sheet uses "CS" / "DMET"; the curriculum sheet says "CSEN Major".
const MAJORS = Object.freeze({ CS: 'CS', DMET: 'DMET', UNDECLARED: 'UNDECLARED' });
const PLACEMENT_MAJORS = Object.freeze([...Object.values(MAJORS), 'ALL']); // ALL = common course

const FACULTIES = Object.freeze({ MET: 'MET' });

const ACADEMIC_STANDING = Object.freeze({ GOOD: 'good', PROBATION: 'probation' });

// Req 59
const ADVISING_REASONS = Object.freeze({
  PROBATION: 'probation',
  MORE_THAN_TWO_FAILED: 'more_than_two_failed_in_season',
  UNATTENDED_COURSES: 'unattended_courses',
  UNDECLARED_MAJOR: 'undeclared_major',
  TRANSFER: 'transfer',
});

const SEASONS = Object.freeze({ WINTER: 'winter', SPRING: 'spring', SUMMER: 'summer' });

// GUC teaching week is Sat–Thu; FRI kept so the enum never needs editing.
const WEEK_DAYS = Object.freeze(['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI']);
// Days a course-offering slot may meet on: no Friday slots.
const TEACHING_DAYS = Object.freeze(WEEK_DAYS.filter((d) => d !== 'FRI'));
// The teaching day (minutes since midnight): 1st period starts 08:15, 5th period ends 17:15.
// Every class must fit inside it; it is also what the weekly timetable grid draws.
const TEACHING_HOURS = Object.freeze({ START: 495, END: 1035 });

// Req 18
const COURSE_TYPES = Object.freeze({ CORE: 'core', ELECTIVE: 'elective', HUMA: 'huma' });

// Drives business rules: English completion incl. RPW (Req 59), humanities with
// the bachelor project (Req 60), restricted CS/Math/Physics pairs (Req 64).
const DISCIPLINES = Object.freeze({
  CS: 'cs',
  MEDIA: 'media',
  MATH: 'math',
  PHYSICS: 'physics',
  CHEMISTRY: 'chemistry',
  ELECTRONICS: 'electronics',
  COMMUNICATION: 'communication',
  ENGINEERING: 'engineering',
  ENGLISH: 'english',
  GERMAN: 'german',
  MANAGEMENT: 'management',
  SEMINAR: 'seminar',
  PROJECT: 'project',
  OTHER: 'other',
});

const COMPONENT_TYPES = Object.freeze({ LECTURE: 'lecture', TUTORIAL: 'tutorial', LAB: 'lab' });

// Req 22, 25: who can teach a slot. Doctors and TAs are not users and cannot log in;
// they exist only to be assigned to slots. Doctors teach lectures, TAs tutorials and labs.
const INSTRUCTOR_KINDS = Object.freeze({ DOCTOR: 'doctor', TA: 'ta' });
const INSTRUCTOR_KIND_FOR_SLOT = Object.freeze({ lecture: 'doctor', tutorial: 'ta', lab: 'ta' });

// Discipline is not entered by the admin (not part of Req 18); it is derived from the code prefix.
const DISCIPLINE_BY_PREFIX = Object.freeze({
  CSEN: 'cs', CSIS: 'cs', DMET: 'media', MATH: 'math',
  PHYS: 'physics', PHYSP: 'physics', PHYST: 'physics', CHEMP: 'chemistry', CHEMT: 'chemistry',
  ELCT: 'electronics', COMM: 'communication', EDPT: 'engineering', ENGD: 'engineering',
  MNGT: 'management', HUMA: 'management',
  AS: 'english', SM: 'english', RPW: 'english', CPS: 'english', DE: 'german',
});
const disciplineForCode = (code) => DISCIPLINE_BY_PREFIX[String(code ?? '').trim().split(/\s+/)[0].toUpperCase()]
  || DISCIPLINES.OTHER;

// English and German courses are taught in tutorials only (no lectures or labs).
const TUTORIAL_ONLY_DISCIPLINES = Object.freeze(['english', 'german']);

const PUBLICATION_STATUS = Object.freeze({ DRAFT: 'draft', PUBLISHED: 'published' });

const SCHEDULE_KINDS = Object.freeze({ STANDARD: 'standard', ADVISING: 'advising' });

// Life-cycle of the Schedule document (what actions are allowed).
// Reopen (Req 82) returns the schedule to DRAFT; "Reopened" is a WORKFLOW status, not a state.
const SCHEDULE_STATES = Object.freeze({
  DRAFT: 'draft',
  READY_FOR_REVIEW: 'ready_for_review',
  PROCESSED: 'processed',
});

// Req 6 / 8 / 122 — system-derived, cached on Student.workflow, never set by an Advisor.
const WORKFLOW_STATUS = Object.freeze({
  // Normal students
  SCHEDULE_ASSIGNED: 'schedule_assigned',
  SWAP_REQUEST_OPEN: 'swap_request_open',
  SWAP_COMPLETED: 'swap_completed',
  SWAP_WITHDRAWN: 'swap_withdrawn',
  SWAP_EXPIRED: 'swap_expired',
  // Advising students
  NOT_STARTED: 'not_started',
  DRAFT: 'draft',
  READY_FOR_STUDENT_REVIEW: 'ready_for_student_review',
  CHANGE_REQUEST_PENDING: 'change_request_pending',
  PENDING_APPROVAL: 'pending_approval',
  AWAITING_PAYMENT_CHOICE: 'awaiting_payment_choice',
  DEFERRED_TO_NEXT_INSTALLMENT: 'deferred_to_next_installment',
  READY_TO_PROCESS: 'ready_to_process',
  PROCESSED: 'processed',
  REOPENED: 'reopened',
});

// Display labels for the UI (Req 6 wording).
const WORKFLOW_STATUS_LABELS = Object.freeze({
  schedule_assigned: 'Schedule Assigned',
  swap_request_open: 'Swap Request Open',
  swap_completed: 'Swap Completed',
  swap_withdrawn: 'Swap Withdrawn',
  swap_expired: 'Swap Expired',
  not_started: 'Not Started',
  draft: 'Draft',
  ready_for_student_review: 'Ready for Student Review',
  change_request_pending: 'Change Request Pending',
  pending_approval: 'Pending Approval',
  awaiting_payment_choice: 'Awaiting Payment Choice',
  deferred_to_next_installment: 'Deferred to Next Installment',
  ready_to_process: 'Ready to Process',
  processed: 'Processed',
  reopened: 'Reopened',
});

// Req 6 / 8 / 122 "blocking step" — who/what the workflow is waiting on.
// An enum (not free text) so it can be filtered on.
const BLOCKING_STEPS = Object.freeze({
  BUILD_DRAFT: 'advisor_build_draft',
  STUDENT_REVIEW: 'student_review',
  SLOT_CHANGE_DECISION: 'slot_change_decision',
  MANDATORY_REMOVAL_DECISION: 'mandatory_removal_decision',
  EXTRA_HOURS_DECISION: 'extra_hours_decision',
  STUDENT_PAYMENT_CHOICE: 'student_payment_choice',
  PAYMENT_COMPLETION: 'payment_completion',
  PROCESSING: 'processing',
  SWAP_PARTNER: 'swap_partner',
});

// Req 52 filter "pending-request type", Req 122 dashboard grouping.
const PENDING_REQUEST_TYPES = Object.freeze({
  SLOT_CHANGE: 'slot_change',
  MANDATORY_REMOVAL: 'mandatory_removal',
  EXTRA_HOURS: 'extra_hours',
  EXIT_EXAM: 'exit_exam',
  GRADUATION_PLAN: 'graduation_plan',
  SWAP: 'swap',
  FINANCIAL_REVERSAL: 'financial_reversal',
});

// Why a course is in a schedule.
const SCHEDULE_ITEM_SOURCES = Object.freeze({
  TEMPLATE: 'template',            // normal student, copied from ScheduleGroup
  MANDATORY: 'mandatory',          // failed / unattended (Req 61, 63)
  ELIGIBLE: 'eligible',            // added non-mandatory course (Req 71)
  EXTRA_HOURS: 'extra_hours',      // added through an ExtraHoursRequest
  BACHELOR_PROJECT: 'bachelor_project', // Req 60
});

// Extra-hours courses are not usable until paid / deferred (Req 87, 91, 92).
const SCHEDULE_ITEM_STATES = Object.freeze({
  ACTIVE: 'active',
  PENDING_SETTLEMENT: 'pending_settlement',
  REVOKED: 'revoked',
});

// Req 79
const VALIDATION_ISSUE_CODES = Object.freeze({
  MISSING_MANDATORY_COURSE: 'missing_mandatory_course',
  EMPTY_SCHEDULE: 'empty_schedule', // Req 79: a draft with no courses is never ready
  MISSING_REQUIRED_SLOT: 'missing_required_slot',
  PREREQUISITE_NOT_MET: 'prerequisite_not_met',
  UNPUBLISHED_OFFERING: 'unpublished_offering',
  TIMETABLE_CLASH: 'timetable_clash',
  CAPACITY_EXCEEDED: 'capacity_exceeded',
  CREDIT_HOURS_EXCEEDED: 'credit_hours_exceeded',
  PENDING_SLOT_CHANGE: 'pending_slot_change',
  UNRESOLVED_APPROVAL: 'unresolved_approval',
  UNRESOLVED_PAYMENT_CHOICE: 'unresolved_payment_choice',
  INVALID_SECTION: 'invalid_section', // Req 28/29: section is not a valid choice for that course/slot
  SECTION_TAKEN: 'section_taken',     // Req 28/29: tutorial/lab already belongs to another template
  OTHER: 'other',
});

// Req 38
const SWAP_STATUS = Object.freeze({
  OPEN: 'open', COMPLETED: 'completed', WITHDRAWN: 'withdrawn', EXPIRED: 'expired', REVOKED: 'revoked',
});

// Req 41
const SLOT_CHANGE_STATUS = Object.freeze({
  PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected', WITHDRAWN: 'withdrawn',
});
const SLOT_CHANGE_LIMITS = Object.freeze({ PREFERENCE_NOTE: 500, RESPONSE_NOTE: 2000, SEARCH: 200, PAGE_SIZE: 25, MAX_PAGE_SIZE: 100 });

// Coordinator decision on approval-style requests.
const DECISION_STATUS = Object.freeze({
  PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected', WITHDRAWN: 'withdrawn',
});

// Req 64
const MANDATORY_REMOVAL_REASONS = Object.freeze({
  FIRST_MAKEUP_ELIGIBLE: 'first_makeup_eligible',
  SECOND_MAKEUP_ELIGIBLE: 'second_makeup_eligible',
  DEFERRAL_OVER_157_HOURS: 'deferral_over_157_hours',
  DEFERRAL_RESTRICTED_PAIR: 'deferral_restricted_pair',
  OTHER: 'other',
});

const SETTLEMENT_OPTIONS = Object.freeze({ PAY_NOW: 'pay_now', DEFER: 'defer_to_installment' });

// Req 95
const SETTLEMENT_STATUS = Object.freeze({
  NOT_APPLICABLE: 'not_applicable', // not approved yet / rejected / withdrawn
  AWAITING_PAYMENT_CHOICE: 'awaiting_payment_choice',
  PAYMENT_IN_PROGRESS: 'payment_in_progress',
  PAID: 'paid',
  DEFERRED: 'deferred_to_next_installment',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
});

const PAYMENT_METHODS = Object.freeze({ WALLET: 'wallet', GATEWAY: 'gateway' });

const FINANCIAL_RECORD_KINDS = Object.freeze({ PAYMENT: 'payment', DEFERRED_CHARGE: 'deferred_charge' });

const FINANCIAL_RECORD_STATUS = Object.freeze({
  // payment
  INITIATED: 'initiated',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
  // deferred charge
  OUTSTANDING: 'outstanding',
  SETTLED: 'settled',  // paid later with the installment
  VOIDED: 'voided',    // unpaid deferred charge cancelled (Req 102)
});

const REVERSAL_TYPES = Object.freeze({ REFUND: 'refund_to_wallet', CANCEL_DEFERRED: 'cancel_deferred_charge' });

const WALLET_TX_TYPES = Object.freeze({ CREDIT: 'credit', DEBIT: 'debit' });
const WALLET_TX_REASONS = Object.freeze({
  REFUND: 'refund', PAYMENT: 'payment',
});

// Req 103–113
const GRADUATION_PLAN_STATUS = Object.freeze({
  DRAFT: 'draft', SUBMITTED: 'submitted', ACCEPTED: 'accepted', REJECTED: 'rejected',
});

const EXIT_EXAM_JUSTIFICATIONS = Object.freeze({
  NOT_OFFERED: 'not_offered', NO_VALID_PLACEMENT: 'no_valid_placement', OTHER: 'other',
});

// Req 55 transcript
const ATTEMPT_TYPES = Object.freeze({
  REGULAR: 'regular', FIRST_MAKEUP: 'first_makeup', SECOND_MAKEUP: 'second_makeup', EXIT_EXAM: 'exit_exam',
});

const ATTEMPT_RESULTS = Object.freeze({
  IN_PROGRESS: 'in_progress',   // "current courses" (Req 54)
  PASSED: 'passed',
  FAILED: 'failed',
  UNATTENDED: 'unattended',
});

const NOTIFICATION_TYPES = Object.freeze({
  ADVISOR_ADDED: 'advisor_added',
  ADVISOR_REMOVED: 'advisor_removed',
  ADVISOR_ASSIGNED_STUDENT: 'advisor_assigned_student',
  SWAP_OPENED: 'swap_opened',
  SWAP_COMPLETED: 'swap_completed',
  SWAP_EXPIRED: 'swap_expired',
  SCHEDULE_READY_FOR_REVIEW: 'schedule_ready_for_review',
  SCHEDULE_PROCESSED: 'schedule_processed',
  SCHEDULE_REOPENED: 'schedule_reopened',
  SLOT_CHANGE_SUBMITTED: 'slot_change_submitted',
  SLOT_CHANGE_WITHDRAWN: 'slot_change_withdrawn',
  SLOT_CHANGE_DECIDED: 'slot_change_decided',
  MANDATORY_REMOVAL_REQUESTED: 'mandatory_removal_requested',
  MANDATORY_REMOVAL_DECIDED: 'mandatory_removal_decided',
  EXTRA_HOURS_REQUESTED: 'extra_hours_requested',
  EXTRA_HOURS_DECIDED: 'extra_hours_decided',
  PAYMENT_SUCCEEDED: 'payment_succeeded',
  PAYMENT_FAILED: 'payment_failed',
  DEFERRED_CHARGE_CREATED: 'deferred_charge_created',
  DEFERRED_CHARGE_CANCELLED: 'deferred_charge_cancelled',
  REFUND_ISSUED: 'refund_issued',
  FINANCIAL_REVERSAL_REQUESTED: 'financial_reversal_requested',
  GRADUATION_PLAN_SUBMITTED: 'graduation_plan_submitted',
  GRADUATION_PLAN_DECIDED: 'graduation_plan_decided',
  EXIT_EXAM_REQUESTED: 'exit_exam_requested',
  EXIT_EXAM_DECIDED: 'exit_exam_decided',
  ADVISING_DEADLINE_REMINDER: 'advising_deadline_reminder',
  PROBATION_WARNING: 'probation_warning',
  PASSWORD_RESET: 'password_reset',
  SYSTEM: 'system',
  // Summer course registration (Sprint 3 extra feature)
  SUMMER_REGISTERED: 'summer_registered',
  SUMMER_COURSE_FULL: 'summer_course_full',
  SUMMER_COURSE_CONFIRMED: 'summer_course_confirmed',
  SUMMER_COURSE_CANCELLED: 'summer_course_cancelled',
  SUMMER_BALANCE_REMINDER: 'summer_balance_reminder',
  SUMMER_CLASSES_ASSIGNED: 'summer_classes_assigned',
  SUMMER_RESULT: 'summer_result',
  // Appointment notifications
  APPOINTMENT_BOOKED: 'appointment_booked',
  APPOINTMENT_REMINDER: 'appointment_reminder',
  NOW_SERVING: 'now_serving',
  APPOINTMENT_NO_SHOW: 'appointment_no_show',
  APPOINTMENT_CANCELLED: 'appointment_cancelled',
  // Sprint 3 bachelor topics (Bachleor.md B8): in-app only.
  BACHELOR_PROPOSAL_SUBMITTED: 'bachelor_proposal_submitted',
  BACHELOR_PROPOSAL_DECIDED: 'bachelor_proposal_decided',
  BACHELOR_TOPIC_CHANGED: 'bachelor_topic_changed',
  BACHELOR_RELEASE_DELAYED: 'bachelor_release_delayed',
  BACHELOR_TOPIC_ASSIGNED: 'bachelor_topic_assigned',
  BACHELOR_NOT_ASSIGNED: 'bachelor_not_assigned',
  BACHELOR_ASSIGNMENT_SUMMARY: 'bachelor_assignment_summary',
  BACHELOR_ASSIGNMENT_CHANGED: 'bachelor_assignment_changed',
  BACHELOR_ELIGIBILITY_LOST: 'bachelor_eligibility_lost',
  BACHELOR_CYCLE_OPENED: 'bachelor_cycle_opened',
  BACHELOR_CYCLE_DATES_CHANGED: 'bachelor_cycle_dates_changed',
  BACHELOR_RANKING_REMINDER: 'bachelor_ranking_reminder',
});

// Req 123
const SCHEDULE_ACTIVITY_ACTIONS = Object.freeze({
  CREATED: 'created',
  READY_FOR_REVIEW: 'ready_for_review',
  PROCESSED: 'processed',
  REOPENED: 'reopened',
  SWAP_COMPLETED: 'swap_completed',
  SLOT_CHANGE_APPLIED: 'slot_change_applied',
  EXTRA_HOURS_APPLIED: 'extra_hours_applied',
  EXTRA_HOURS_REVOKED: 'extra_hours_revoked',
  GROUP_ASSIGNED: 'group_assigned',     // Req 30: normal student placed in a standard schedule group
  GROUP_REASSIGNED: 'group_reassigned', // Req 30: moved to another group of the same cohort
  GROUP_TEMPLATE_UPDATED: 'group_template_updated', // Req 29: the student's group template was edited
  MANDATORY_COURSE_REMOVED: 'mandatory_course_removed', // Req 69: approved removal took the course off the draft
});

const CALENDAR_PROVIDERS = Object.freeze({ GOOGLE: 'google', MICROSOFT: 'microsoft' });

const OTP_PURPOSES = Object.freeze({ PASSWORD_RESET: 'password_reset' });

// Advising Desk — Office hours, appointments, QR check-in, live queue
const APPOINTMENT_STATUS = Object.freeze({
  BOOKED: 'booked',
  CHECKED_IN: 'checked_in',
  SERVING: 'serving',
  COMPLETED: 'completed',
  NO_SHOW: 'no_show',
  CANCELLED: 'cancelled',
});

const APPOINTMENT_SLOT_STATUS = Object.freeze({
  DRAFT: 'draft',
  PUBLISHED: 'published',
  CANCELLED: 'cancelled',
});

// Req 16/17: each value is the AcademicTerm date field that closes that group of actions.
// Use with termService.assertBeforeDeadline(term, E.TERM_DEADLINES.SWAP).
const TERM_DEADLINES = Object.freeze({ ADVISING: 'advisingDeadline', SWAP: 'swapDeadline' });

const EMAIL_DOMAINS = Object.freeze({
  STAFF: '@guc.edu.eg',
  STUDENT: '@student.guc.edu.eg',
});

/* ------------------------------------------------------------------ */
/* Summer course registration (Sprint 3 extra feature)                 */
/* ------------------------------------------------------------------ */
// The Administrator opens a summer course for registration, students register by paying a deposit (half the
// price), and the Administrator then confirms the course (the other half is due) or cancels it (deposits refunded).
const SUMMER_OFFERING_STATUS = Object.freeze({ OPEN: 'open', CONFIRMED: 'confirmed', CANCELLED: 'cancelled' });
const SUMMER_ROUNDS = Object.freeze([1, 2]);
const SUMMER_REGISTRATION_STATUS = Object.freeze({
  PAYING: 'paying',            // deposit card checkout in progress; no seat yet
  REGISTERED: 'registered',    // deposit paid, seat taken
  BALANCE_DUE: 'balance_due',  // course confirmed; the second half is still to pay
  PAID: 'paid',                // course confirmed and fully paid
  WITHDRAWN: 'withdrawn',      // the student cancelled; the deposit is kept
  REFUNDED: 'refunded',        // the Administrator cancelled the course; the deposit went back to the wallet
  FAILED: 'failed',            // the deposit payment did not go through
});
// Registrations that hold (or are about to hold) a place: one per student and summer course.
const SUMMER_LIVE_REGISTRATIONS = Object.freeze([
  SUMMER_REGISTRATION_STATUS.PAYING, SUMMER_REGISTRATION_STATUS.REGISTERED,
  SUMMER_REGISTRATION_STATUS.BALANCE_DUE, SUMMER_REGISTRATION_STATUS.PAID,
]);
// Registrations that count toward seats and the per-round hour cap.
const SUMMER_SEATED_REGISTRATIONS = Object.freeze([
  SUMMER_REGISTRATION_STATUS.REGISTERED, SUMMER_REGISTRATION_STATUS.BALANCE_DUE, SUMMER_REGISTRATION_STATUS.PAID,
]);
// How a fully paid student did, recorded by the Administrator once the summer has ended (then on the transcript).
const SUMMER_RESULTS = Object.freeze([ATTEMPT_RESULTS.PASSED, ATTEMPT_RESULTS.FAILED]);
const SUMMER_PAYMENT_KINDS = Object.freeze({ DEPOSIT: 'deposit', BALANCE: 'balance' });
const SUMMER_PAYMENT_STATUS = Object.freeze({
  INITIATED: 'initiated', SUCCEEDED: 'succeeded', FAILED: 'failed', CANCELLED: 'cancelled',
});

// ---- Sprint 3: bachelor topic selection and assignment (spec: Bachleor.md, parts B1-B9) ----
// B1: a cycle's stage is COMPUTED from its dates and actions (bachelorRules.cycleStage), never stored.
const BACHELOR_CYCLE_STAGES = Object.freeze({
  DRAFT: 'draft',               // not published yet: only staff see it
  UPCOMING: 'upcoming',         // published, before opensAt
  OPEN: 'open',                 // proposals and ranking
  RANKING_ONLY: 'ranking_only', // after proposalDeadline
  CLOSED: 'closed',             // after rankingDeadline, waiting for release
  RELEASED: 'released',
});
const BACHELOR_TOPIC_STATUS = Object.freeze({ DRAFT: 'draft', OPEN: 'open', WITHDRAWN: 'withdrawn' });
const BACHELOR_TOPIC_SOURCES = Object.freeze({ CATALOG: 'catalog', PROPOSAL: 'proposal' });
const BACHELOR_TOPIC_TYPES = Object.freeze({ RESEARCH: 'research', DEVELOPMENT: 'development', INDUSTRY: 'industry' });
const BACHELOR_TOPIC_LOCATIONS = Object.freeze({ CAIRO: 'guc_cairo', BERLIN: 'guc_berlin', COMPANY: 'company' });
// Only these majors take the bachelor project (an undeclared student is never eligible).
const BACHELOR_MAJORS = Object.freeze([MAJORS.CS, MAJORS.DMET]);
const BACHELOR_PROPOSAL_STATUS = Object.freeze({
  PENDING: 'pending', ACCEPTED: 'accepted', REJECTED: 'rejected', WITHDRAWN: 'withdrawn', REVOKED: 'revoked',
});
const BACHELOR_MATCH_TYPES = Object.freeze({
  PROPOSAL: 'proposal', RANKED: 'ranked', NO_PREFERENCE: 'no_preference', MANUAL: 'manual',
});
const BACHELOR_LIMITS = Object.freeze({
  RANK_COUNT: 10, MAX_RANK_COUNT: 20, MAX_CAPACITY: 5, MAX_SUPERVISOR_LOAD: 30,
  TITLE_MIN: 5, TITLE_MAX: 150, DESCRIPTION_MIN: 50, DESCRIPTION_MAX: 3000,
  MAX_SKILLS: 10, SKILL_MAX: 40, MAX_RECOMMENDED_COURSES: 5, PARTNER_MAX: 150,
  MOTIVATION_MIN: 100, MOTIVATION_MAX: 1500, NOTE_MAX: 2000,
});

const values = (obj) => Object.values(obj);

export {
  ROLES, USER_KINDS, ACCOUNT_STATUS, ENROLLMENT_STATUS, STUDENT_TYPES, MAJORS, PLACEMENT_MAJORS,
  FACULTIES, ACADEMIC_STANDING, ADVISING_REASONS, SEASONS, WEEK_DAYS, TEACHING_DAYS, TEACHING_HOURS, COURSE_TYPES, DISCIPLINES,
  COMPONENT_TYPES, INSTRUCTOR_KINDS, INSTRUCTOR_KIND_FOR_SLOT, TUTORIAL_ONLY_DISCIPLINES, PUBLICATION_STATUS, SCHEDULE_KINDS, SCHEDULE_STATES, WORKFLOW_STATUS,
  WORKFLOW_STATUS_LABELS, BLOCKING_STEPS, PENDING_REQUEST_TYPES, SCHEDULE_ITEM_SOURCES,
  SCHEDULE_ITEM_STATES, VALIDATION_ISSUE_CODES, SWAP_STATUS, SLOT_CHANGE_STATUS, DECISION_STATUS,
  MANDATORY_REMOVAL_REASONS, SETTLEMENT_OPTIONS, SETTLEMENT_STATUS, PAYMENT_METHODS,
  FINANCIAL_RECORD_KINDS, FINANCIAL_RECORD_STATUS, REVERSAL_TYPES, WALLET_TX_TYPES,
  WALLET_TX_REASONS, GRADUATION_PLAN_STATUS, EXIT_EXAM_JUSTIFICATIONS, ATTEMPT_TYPES,
  ATTEMPT_RESULTS, NOTIFICATION_TYPES, SCHEDULE_ACTIVITY_ACTIONS, CALENDAR_PROVIDERS,
  OTP_PURPOSES, EMAIL_DOMAINS, TERM_DEADLINES,
  APPOINTMENT_STATUS, APPOINTMENT_SLOT_STATUS,
  values, disciplineForCode, SLOT_CHANGE_LIMITS,
  SUMMER_OFFERING_STATUS, SUMMER_ROUNDS, SUMMER_REGISTRATION_STATUS, SUMMER_LIVE_REGISTRATIONS,
  SUMMER_SEATED_REGISTRATIONS, SUMMER_RESULTS, SUMMER_PAYMENT_KINDS, SUMMER_PAYMENT_STATUS,
  BACHELOR_CYCLE_STAGES, BACHELOR_TOPIC_STATUS, BACHELOR_TOPIC_SOURCES, BACHELOR_TOPIC_TYPES, BACHELOR_TOPIC_LOCATIONS,
  BACHELOR_MAJORS, BACHELOR_PROPOSAL_STATUS, BACHELOR_MATCH_TYPES, BACHELOR_LIMITS,
};
