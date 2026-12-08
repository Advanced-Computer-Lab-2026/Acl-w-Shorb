import { AcademicTerm, Schedule, Student } from '../models/index.js';
import { SCHEDULE_STATES, TERM_DEADLINES } from '../constants/index.js';
import { activeTermFor } from './scheduleService.js';
import { studentScheduleVisibility } from './studentScheduleVisibility.js';
import { buildEvents, ymdIn, zonedToUtc } from './calendarService.js';
import { effectiveDeadline } from '../utils/devDeadlines.js';
import { getStudentAcademicHistory } from './courseHistoryService.js';
import { getMyAcceptedPlan } from './graduationPlanReviewService.js';

const DAY = 86400000;
const shift = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
export const localDate = (date, zone = 'Africa/Cairo') => new Intl.DateTimeFormat('en-GB', {
  timeZone: zone, dateStyle: 'medium', timeStyle: 'short',
}).format(date);

export function replyDate(date, zone, now) {
  const day = ymdIn(date, zone);
  const today = ymdIn(now, zone);
  const calendarDate = new Intl.DateTimeFormat('en-GB', {
    timeZone:zone, day:'numeric', month:'long', ...(day.slice(0,4)!==today.slice(0,4) ? {year:'numeric'} : {}),
  }).format(date);
  const time = new Intl.DateTimeFormat('en-US', {timeZone:zone,hour:'numeric',minute:'2-digit',hour12:true}).format(date);
  return {day:day===today?'today':day===shift(today,1)?'tomorrow':calendarDate,calendarDate,time};
}

export async function deadlines(user, a, now, facts) {
  const kind = user.role === 'administrator' ? null : user.studentType === 'normal' ? 'swap' : 'advising';
  if (!kind || (a.kind && a.kind !== kind)) return [];
  const scope = user.workflow?.term ? { _id: user.workflow.term } : { isCurrent: true };
  const terms = await AcademicTerm.find(a.kind && !a.from && !a.to && !a.period ? scope :
    { $or: [scope, { termStart: { $gt: now } }, ...(a.from || a.to ? [{ termEnd: { $gte: new Date(a.from || a.to) } }] : [])] })
    .select('name timezone termEnd advisingDeadline swapDeadline').lean();
  if (!terms.length && !a.from && !a.to) throw new Error('No term configured');
  return terms.flatMap(term => {
    const zone = term.timezone || 'Africa/Cairo';
    const due = effectiveDeadline(term, TERM_DEADLINES[kind.toUpperCase()]);
    if (!due) throw new Error('Missing cutoff');
    const today = ymdIn(now, zone), date = ymdIn(due, zone);
    if (a.period === 'month' && date.slice(0, 7) !== today.slice(0, 7)) return [];
    if (a.from && date < a.from || a.to && date > a.to) return [];
    if (!a.from && !a.to && !a.period && !a.kind && (due < now || date > shift(today, 30))) return [];
    const activity = kind === 'swap' ? 'Schedule swap' : 'Advising';
    const display = replyDate(due,zone,now);
    facts?.push({name:activity,term:term.name,date:display.calendarDate,time:display.time,
      status:due<now?'closed':'closes',timezone:zone});
    return [`${activity} (${term.name}) ${due < now ? 'closed' : 'closes'} on ${localDate(due, zone)} (${zone}).`];
  });
}

export async function scheduleRead(user, a, now, registrations, facts) {
  const term = await AcademicTerm.findById(await activeTermFor(user)).lean();
  if (!term) throw new Error('Missing active term');
  const schedule = await Schedule.findOne({ student: user._id, term: term._id,
    ...studentScheduleVisibility(user), state: SCHEDULE_STATES.PROCESSED })
    .sort({ processedAt: -1, updatedAt: -1 }).populate('items.course', 'name')
    .populate('items.sections.lecture items.sections.tutorial items.sections.lab', 'type label meetings groupNumber instructor.fullName').lean();
  if (!schedule) return [];
  const items = schedule.items.filter(i => i.state !== 'revoked');
  if (registrations) {
    const total = items.reduce((n, i) => n + i.creditHours, 0);
    if (a.view === 'credits') return [`Registered credit hours: ${total}.`];
    return items.map(i => {
      const groups = Object.entries(i.sections || {}).filter(([,s]) => s).map(([kind,s]) =>
        [kind, s.label || s.groupNumber, s.instructor?.fullName].filter(Boolean).join(' '));
      return [i.courseCode, i.course?.name, `${i.creditHours} credits`, ...groups].filter(Boolean).join(' · ');
    });
  }
  const zone = term.timezone || 'Africa/Cairo', today = ymdIn(now, zone);
  const target = a.date || (a.view === 'tomorrow' ? shift(today, 1) : today);
  const last = ymdIn(term.teachingEnd, zone);
  const rows = [];
  for (const item of items) {
    for (const [kind, section] of Object.entries(item.sections || {})) {
      if (!section || a.kind && a.kind !== 'all' && a.kind !== kind) continue;
      for (const {body} of buildEvents({items:[{...item, sections:{[kind]:section}}]}, term)) {
        const [first, time] = body.start.dateTime.split('T');
        const days = (Date.parse(target) - Date.parse(first)) / DAY;
        let date = shift(first, 7 * Math.max(0, Math.ceil(days / 7)));
        const next = !a.date && (!a.view || a.view === 'next');
        if (next && zonedToUtc(date,time,zone) < now) date = shift(date, 7);
        if (date > last || !next && a.view !== 'week' && date !== target ||
          a.view === 'week' && date >= shift(target,7)) continue;
        const display = replyDate(zonedToUtc(date,time,zone),zone,now);
        const end = replyDate(zonedToUtc(date,body.end.dateTime.split('T')[1],zone),zone,now);
        rows.push({ at: date+'T'+time, fact:{course:item.course?.name || item.courseCode,code:item.courseCode,
          kind,day:display.day,date:display.calendarDate,start:display.time,end:end.time,timezone:zone,
          room:body.location || '',section:section.label || (section.groupNumber != null ? 'group '+section.groupNumber : '')},
          line: [body.summary, date, time.slice(0,5)+'–'+body.end.dateTime.split('T')[1].slice(0,5),
          zone, body.location, section.label || (section.groupNumber != null && 'group '+section.groupNumber)].filter(Boolean).join(' · ') });
      }
    }
  }
  rows.sort((x,y)=>x.at.localeCompare(y.at));
  const selected = (!a.view || a.view === 'next') && !a.date ? rows.filter(x=>x.at===rows[0]?.at) : rows;
  facts?.push(...selected.map(x=>x.fact));
  return selected.map(x=>x.line);
}

export async function advisor(user, facts) {
  const row = await Student.findOne({_id:user._id, studentType:'advising'}).select('assignedAdvisor')
    .populate('assignedAdvisor','fullName email').lean();
  if (!row?.assignedAdvisor) return [];
  facts?.push({name:row.assignedAdvisor.fullName || '',email:row.assignedAdvisor.email || ''});
  return [[row.assignedAdvisor.fullName,row.assignedAdvisor.email].join(' · ')];
}

export async function plan(user) {
  const {plan} = await getMyAcceptedPlan(user);
  return plan?.terms.flatMap(t => t.courses.map(c => [t.season,t.academicYear,c.code,c.name,`${c.creditHours} credits`].filter(Boolean).join(' · '))) || [];
}

export async function history(user, a) {
  const h = await getStudentAcademicHistory(user._id);
  if (a.view === 'credits') return h.student.completedHours == null ? [] : ['Completed credits: '+h.student.completedHours];
  if (a.view === 'gpa') {
    const terms = h.semesterSummaries.filter(t=>t.gpa != null).map(t=>`${t.season} ${t.academicYear} GPA: ${t.gpa}`);
    return [...(h.student.gpa == null ? [] : ['Cumulative GPA: '+h.student.gpa]), ...terms];
  }
  const rows = a.view === 'failed' ? h.failed : h.completed;
  return rows.filter(r=>a.view !== 'repeated' || rows.filter(s=>s.code===r.code).length > 1)
    .map(r=>[r.code,r.name,r.term,a.view==='grades'?r.grade:null].filter(Boolean).join(' · '));
}
