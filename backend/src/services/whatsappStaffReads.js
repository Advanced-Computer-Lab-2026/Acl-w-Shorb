import { AcademicTerm, Course, CourseOffering, Section, ScheduleGroup, Student, User, ExtraHoursRequest,
  ExitExamRequest, MandatoryCourseRemovalRequest, SlotChangeRequest, GraduationPlan } from '../models/index.js';
import { buildStudentFilter, escapeRegex } from './studentDirectory.js';
import { buildPlanReviewFilter } from './graduationPlanReviewService.js';
import { slotChangeStudentScope } from './slotChangeRequestReviewService.js';
import { extraHoursScope } from './extraHoursQueryService.js';
import { getScheduleActivityHistory } from './scheduleActivityService.js';
import { buildWorkflowDashboard } from './workflowDashboardService.js';
import { localDate } from './whatsappStudentReads.js';

const limit = 10;
const pattern = s => new RegExp(escapeRegex(s), 'i');
const line = (...parts) => parts.filter(x=>x != null && x !== '').join(' · ');
export const ambiguous = () => Object.assign(new Error('Please narrow the search.'), { chatStatus:'clarify' });

async function selectedTerm(name, now) {
  const filter = !name || name === 'current' ? {isCurrent:true} : name === 'next' ? {termStart:{$gt:now}} : {name:pattern(name)};
  const rows = await AcademicTerm.find(filter).select('name termStart').sort({termStart:1}).limit(name==='next'?1:2).lean();
  if (rows.length > 1) throw ambiguous();
  return rows[0];
}

export async function staffRead(op, u, a, now) {
  if (op === 'requests') return queues(u,a);
  if (op === 'terms') {
    const rows = await AcademicTerm.find(a.term === 'current' ? {isCurrent:true} : a.term === 'next' ? {termStart:{$gt:now}} :
      {$or:[{isCurrent:true},{termStart:{$gt:now}}]}).sort({termStart:1}).limit(a.term==='next'?1:limit).lean();
    return rows.map(t=>line(t.name,t.isCurrent?'current':'upcoming',localDate(t.termStart,t.timezone),localDate(t.termEnd,t.timezone)));
  }
  if (op === 'catalogue') {
    const rows = await Course.find({isArchived:{$ne:true}, ...(a.search && {$or:[{code:pattern(a.search)},{name:pattern(a.search)}]})})
      .select('code name creditHours prerequisites').populate('prerequisites','code name').sort({code:1}).limit(a.search?2:limit).lean();
    if (a.search && rows.length>1) throw ambiguous();
    return rows.map(c=>line(c.code,c.name,c.creditHours+' credits','Prerequisites: '+(c.prerequisites.map(p=>line(p.code,p.name)).join(', ') || 'none listed')));
  }
  let term;
  if (a.term || ['templates','offerings'].includes(op)) {
    term = await selectedTerm(a.term,now);
    if (!term) return [];
  }
  if (op === 'templates' || op === 'offerings') {
    const filter = {term:term._id,...(a.status && {status:a.status})};
    if (op==='templates') {
      const rows = await ScheduleGroup.find(filter).select('label groupNumber status').sort({groupNumber:1}).limit(limit).lean();
      return rows.map(t=>line(t.label || 'Group '+t.groupNumber,term.name,t.status));
    }
    if (a.search) filter.courseCode = pattern(a.search);
    const rows = await CourseOffering.find(filter).select('courseCode status').sort({courseCode:1}).limit(a.search?2:limit).lean();
    if (a.search && rows.length>1) throw ambiguous();
    const sections = await Section.find({term:term._id,offering:{$in:rows.map(r=>r._id)}}).select('offering type label groupNumber').lean();
    return rows.map(r=>line(r.courseCode,term.name,r.status,...sections.filter(s=>String(s.offering)===String(r._id)).map(s=>line(s.type,s.label||s.groupNumber))));
  }
  if (op === 'activity') {
    if (!a.view || a.view==='recent') return (await getScheduleActivityHistory()).slice(0,limit).map(r=>line(r.action,localDate(r.occurredAt),'revision '+r.scheduleVersion));
    if (a.view==='publishing') {
      const t = await selectedTerm('current',now);
      if (!t) return [];
      return Promise.all(['draft','published'].map(async status=>line(t.name,status,await ScheduleGroup.countDocuments({term:t._id,status}),'templates')));
    }
    return (await buildWorkflowDashboard()).data.flatMap(r=>r.processingReadiness?.problems || []).slice(0,limit);
  }
  if (op === 'accounts') {
    const filter = {...(a.status && {accountStatus:a.status}), ...(a.accountRole && {role:a.accountRole})};
    if (!a.search) return ['Accounts: '+await User.countDocuments(filter)];
    filter.$or = ['email','fullName','studentId'].map(k=>({[k]:pattern(a.search)}));
    const rows = await User.find(filter).select('role accountStatus').limit(2).lean();
    if (rows.length>1) throw ambiguous();
    return rows.map(r=>line(r.role,r.accountStatus));
  }
  const filter = buildStudentFilter({search:a.search},u);
  if (op === 'students') {
    if (term) filter['workflow.term'] = term._id;
    if (a.status) filter.enrollmentStatus=a.status;
    if (!a.search) return ['Students: '+await Student.countDocuments(filter)];
    const rows = await Student.find(filter).select('major enrollmentStatus').limit(2).lean();
    if (rows.length>1) throw ambiguous();
    return rows.map(s=>line(s.major,s.enrollmentStatus));
  }
  if (op === 'assignments') {
    const assigned = await Student.distinct('assignedAdvisor',{studentType:'advising',assignedAdvisor:{$ne:null}});
    const rows = await User.find({role:'advisor',$or:[{'advising.isMember':true},{_id:{$in:assigned}}],...(a.search&&{fullName:pattern(a.search)})})
      .select('fullName').sort({fullName:1}).limit(a.search?2:limit).lean();
    if (a.search && rows.length>1) throw ambiguous();
    return Promise.all(rows.map(async r=>line(r.fullName,await Student.countDocuments({studentType:'advising',assignedAdvisor:r._id})+' assigned students')));
  }
  if (op !== 'attention') throw new Error('Unknown staff operation');
  if (a.view==='unassigned') Object.assign(filter,{studentType:'advising',assignedAdvisor:null});
  if (a.search || a.view==='unassigned') {
    const rows = await Student.find(filter).select('fullName studentType advisingReasons assignedAdvisor').populate('assignedAdvisor','fullName').limit(a.search?2:limit).lean();
    if (a.search && rows.length>1) throw ambiguous();
    return rows.map(r=>line(r.fullName,...(r.advisingReasons || []),r.assignedAdvisor?.fullName || (r.studentType==='advising'?'No advisor assigned':null)));
  }
  return (await buildWorkflowDashboard()).data.flatMap(r=>{
    const reasons = r.requestsAwaitingAction.filter(q=>['coordinator','advisor_or_coordinator'].includes(q.awaitingRole)).map(q=>q.type);
    return reasons.length ? [line(r.fullName,...new Set(reasons),r.assignedAdvisor?.fullName)] : [];
  }).slice(0,limit);
}

async function queues(user,a) {
  const models = {exit_exam:ExitExamRequest,extra_hours:ExtraHoursRequest,mandatory_removal:MandatoryCourseRemovalRequest,
    graduation_plan:GraduationPlan,slot_change:SlotChangeRequest};
  const output = [];
  for (const [kind,Model] of Object.entries(models)) {
    if (a.kind && a.kind!==kind) continue;
    const scope = kind==='graduation_plan' ? buildPlanReviewFilter({}) : kind==='extra_hours' ? extraHoursScope(user) : {};
    if (kind==='slot_change') scope.student = {$in:await Student.distinct('_id',slotChangeStudentScope(user))};
    const key = ['slot_change','graduation_plan'].includes(kind)?'status':'decision.status';
    const status = kind==='graduation_plan' ? ({pending:'submitted',approved:'accepted'}[a.status] || a.status) : a.status;
    const filter = {$and:[scope, ...(status?[{[key]:status}]:[]), ...(a.reference?[{_id:a.reference}]:[])]};
    if (!a.reference && a.view!=='list') {
      output.push(line(kind, status || 'all statuses',await Model.countDocuments(filter)));
      continue;
    }
    const rows = await Model.find(filter).select('courseCode courses.courseCode requestedHours status decision.status createdAt submittedAt').sort({createdAt:-1}).limit(limit).lean();
    for (const r of rows) output.push(line(kind,String(r._id),r.status || r.decision?.status,r.courseCode,
      r.courses?.map(c=>c.courseCode).join(', '),r.requestedHours==null?null:r.requestedHours+' requested hours',
      (r.submittedAt || r.createdAt) && localDate(r.submittedAt || r.createdAt)));
  }
  if (a.reference && output.length>1) throw ambiguous();
  return output;
}
