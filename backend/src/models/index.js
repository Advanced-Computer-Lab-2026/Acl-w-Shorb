/**
 * Import every model from here:
 *   import { Student, Course, Schedule, syncAllIndexes } from './models/index.js';
 * Keep this list alphabetical and only ADD lines (fewer merge conflicts).
 */
import { CourseAttempt, TermStanding } from './AcademicRecord.js';
import AcademicTerm from './AcademicTerm.js';
import { Appointment, OfficeHourSlot, QueueEntry } from './Appointment.js';
import BachelorAssignment from './BachelorAssignment.js';
import BachelorCycle from './BachelorCycle.js';
import BachelorProposal from './BachelorProposal.js';
import BachelorRanking from './BachelorRanking.js';
import BachelorTopic from './BachelorTopic.js';
import CalendarConnection from './CalendarConnection.js';
import Course from './Course.js';
import CourseOffering from './CourseOffering.js';
import ExitExamRequest from './ExitExamRequest.js';
import ExtraHoursRequest from './ExtraHoursRequest.js';
import FinancialRecord from './FinancialRecord.js';
import GraduationPlan from './GraduationPlan.js';
import Instructor from './Instructor.js';
import MandatoryCourseRemovalRequest from './MandatoryCourseRemovalRequest.js';
import Notification from './Notification.js';
import OtpToken from './OtpToken.js';
import Program from './Program.js';
import Schedule from './Schedule.js';
import ScheduleActivity from './ScheduleActivity.js';
import ScheduleGroup from './ScheduleGroup.js';
import SchedulingPreference from './SchedulingPreference.js';
import Section from './Section.js';
import { Setting, DEFAULT_SETTINGS } from './Setting.js';
import SlotChangeRequest from './SlotChangeRequest.js';
import SwapRequest from './SwapRequest.js';
import SummerOffering from './SummerOffering.js';
import SummerRegistration from './SummerRegistration.js';
import { User, Student, Staff } from './User.js';
import WalletTransaction from './WalletTransaction.js';
import WhatsAppConnection from './WhatsAppConnection.js';
import WhatsAppInboundMessage from './WhatsAppInboundMessage.js';
import WhatsAppReminder from './WhatsAppReminder.js';

const models = {
  AcademicTerm,
  Appointment,
  BachelorAssignment,
  BachelorCycle,
  BachelorProposal,
  BachelorRanking,
  BachelorTopic,
  CalendarConnection,
  Course,
  CourseAttempt,
  CourseOffering,
  ExitExamRequest,
  ExtraHoursRequest,
  FinancialRecord,
  GraduationPlan,
  Instructor,
  MandatoryCourseRemovalRequest,
  Notification,
  OfficeHourSlot,
  OtpToken,
  Program,
  QueueEntry,
  Schedule,
  ScheduleActivity,
  ScheduleGroup,
  SchedulingPreference,
  Section,
  Setting,
  SlotChangeRequest,
  Staff,
  Student,
  SummerOffering,
  SummerRegistration,
  SwapRequest,
  TermStanding,
  User,
  WalletTransaction,
  WhatsAppConnection,
  WhatsAppInboundMessage,
  WhatsAppReminder,
};

/**
 * Run once on startup / in CI after schema changes. Creates the unique and
 * partial indexes the business rules depend on. Discriminators (Student,
 * Staff) share the `users` collection, so only the base User is synced.
 */
async function syncAllIndexes() {
  const bases = [...new Set(Object.values(models).map((m) => m.baseModelName || m.modelName))];
  // eslint-disable-next-line no-restricted-syntax
  for (const name of bases) {
    // eslint-disable-next-line no-await-in-loop
    await models[name].syncIndexes();
  }
}

export {
  AcademicTerm,
  Appointment,
  BachelorAssignment,
  BachelorCycle,
  BachelorProposal,
  BachelorRanking,
  BachelorTopic,
  CalendarConnection,
  Course,
  CourseAttempt,
  CourseOffering,
  ExitExamRequest,
  ExtraHoursRequest,
  FinancialRecord,
  GraduationPlan,
  Instructor,
  MandatoryCourseRemovalRequest,
  Notification,
  OfficeHourSlot,
  OtpToken,
  Program,
  QueueEntry,
  Schedule,
  ScheduleActivity,
  ScheduleGroup,
  SchedulingPreference,
  Section,
  Setting,
  SlotChangeRequest,
  Staff,
  Student,
  SummerOffering,
  SummerRegistration,
  SwapRequest,
  TermStanding,
  User,
  WalletTransaction,
  WhatsAppConnection,
  WhatsAppInboundMessage,
  WhatsAppReminder,
  DEFAULT_SETTINGS,
  syncAllIndexes,
};
export default models;
