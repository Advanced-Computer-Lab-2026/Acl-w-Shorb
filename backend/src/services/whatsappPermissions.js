import { WhatsAppConnection, User, Notification } from '../models/index.js';
import { ROLES } from '../constants/index.js';
import { deadlines, scheduleRead, advisor, plan, history, localDate } from './whatsappStudentReads.js';
import { staffRead } from './whatsappStaffReads.js';

const every = Object.values(ROLES);
const statuses = ['active','inactive'];
const publication = ['published','draft'];
const dictionary = {
  profile:[every,{view:['name','email','role','id','basic']}],
  notes:[every,{view:['all','relevant']}],
  notifications:[every,{view:['count','messages'],status:['unread','read','all']}],
  deadlines:[every,{kind:['swap','advising'],period:['month'],from:'date',to:'date'}],
  timetable:[['normal','advising'],{view:['next','week','today','tomorrow'],kind:['all','lab','lecture','tutorial'],date:'date',
    details:['standard','full','end','timezone','code','section']}],
  registrations:[['normal','advising'],{view:['courses','credits']}],
  history:[['advising'],{view:['grades','gpa','failed','repeated','credits']}],
  advisor:[['advising'],{view:['name','email','all']}], plan:[['advising'],{}],
  requests:[['coordinator'],{view:['count','list'],kind:['exit_exam','extra_hours','mandatory_removal','graduation_plan','slot_change'],
    status:['pending','approved','rejected','withdrawn','submitted','accepted'],reference:'reference'}],
  attention:[['coordinator'],{view:['pending','unassigned'],search:'text'}],
  assignments:[['coordinator'],{search:'text'}],
  templates:[['coordinator'],{term:'text',status:publication}],
  activity:[['coordinator','administrator'],{view:['recent','issues','publishing']}],
  catalogue:[['administrator'],{search:'text'}], terms:[['administrator'],{term:['current','next']}],
  offerings:[['administrator'],{term:'text',search:'text',status:publication}],
  students:[['administrator'],{search:'text',status:statuses,term:'text'}],
  accounts:[['administrator'],{search:'text',status:statuses,accountRole:every}],
};

export async function resolveChatAccount(sender, receivedAt) {
  const connection = await WhatsAppConnection.findOne({senderId:sender,linkedAt:{$lte:receivedAt}}).lean();
  if (!connection?.linkedAt) return null;
  const user = await User.findById(connection._id).select('role accountStatus studentType workflow.term');
  if (!user?.isActive || !every.includes(user.role)) return null;
  return {user, key:JSON.stringify([sender,String(connection._id),connection.linkedAt,connection.linkMessageId,user.role,user.studentType])};
}

export function operationsFor(user) {
  const roles = user.role==='student' ? [user.role,user.studentType] : [user.role];
  return Object.fromEntries(Object.entries(dictionary).filter(([, [allowed]])=>roles.some(r=>allowed.includes(r)))
    .map(([name,[,args]])=>[name,args]));
}

function valid(rule,value) {
  if (Array.isArray(rule)) return rule.includes(value);
  if (typeof value!=='string' || !value.trim() || value.length>100 || /[\u0000-\u001f]/.test(value)) return false;
  if (rule==='text') return true;
  if (rule==='reference') return /^[\da-f]{24}$/i.test(value);
  return rule==='date' && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10)===value;
}

export async function readSavedNotes(accountId) {
  const row = await User.findById(accountId).select('whatsappSettings.notes').lean();
  if (!row) throw new Error('Account missing');
  return row.whatsappSettings?.notes ?? '';
}

async function read(op,user,a,now,facts) {
  if (op==='notes') {
    const notes = await readSavedNotes(user._id);
    return notes.trim() ? [notes] : [];
  }
  if (op==='profile') {
    const fields = {name:'fullName',email:'email',id:'studentId',role:'role'};
    const keys = a.view && a.view!=='basic' ? [a.view] : ['name','email','role'];
    const row = await User.findById(user._id).select(keys.map(k=>fields[k]).join(' ')).lean();
    if (!row) throw new Error('Account missing');
    return keys.filter(k=>row[fields[k]]!=null).map(k=>k+': '+row[fields[k]]);
  }
  if (op==='notifications') {
    const filter = {recipient:user._id};
    const status = a.status || 'unread';
    if (status!=='all') filter.readAt = status==='read'?{$ne:null}:null;
    if (a.view==='count') {
      const count = await Notification.countDocuments(filter);
      facts.push({count,status});
      return [status+' notifications: '+count];
    }
    const rows = await Notification.find(filter).select('title message createdAt readAt').sort({createdAt:-1,_id:-1}).limit(10).lean();
    facts.push(...rows.map(r=>({title:r.title || '',message:r.message || '',status:r.readAt?'read':'unread',date:localDate(r.createdAt)})));
    return rows.map(r=>[r.readAt?'Read':'Unread',localDate(r.createdAt),r.title,r.message,'Sender not recorded'].join(' · '));
  }
  if (op==='deadlines') return deadlines(user,a,now,facts);
  if (op==='timetable' || op==='registrations') return scheduleRead(user,a,now,op==='registrations',facts);
  if (op==='history') return history(user,a);
  if (op==='advisor') return advisor(user,facts);
  if (op==='plan') return plan(user);
  return staffRead(op,user,a,now);
}

// sender, receipt time and question come only from the verified inbound envelope.
// A plan can select a named operation and scalar filters; it cannot supply an actor.
export async function runChatRead(sender, receivedAt, question, call, expectedKey, now=new Date()) {
  try {
    const actor = await resolveChatAccount(sender,receivedAt);
    if (!actor || expectedKey && actor.key!==expectedKey) return {status:'denied'};
    if (!call || typeof call!=='object' || Object.keys(call).some(k=>!['operation','args'].includes(k))) return {status:'denied'};
    const {operation, args:a={}} = call;
    const menu = operationsFor(actor.user);
    if (typeof operation!=='string' || !Object.hasOwn(menu,operation) || !a || Array.isArray(a) || typeof a!=='object' ||
      !Object.entries(a).every(([k,v])=>Object.hasOwn(menu[operation],k) && valid(menu[operation][k],v))) return {status:'denied'};
    if (a.from && a.to && a.from>a.to || operation==='history' && !a.view) return {status:'clarify'};
    if (operation==='profile' && a.view==='id' && !/\b(id|identifier|identification|matriculation|student number|university number)\b/i.test(question)) return {status:'denied'};
    if (operation==='history' && (a.view==='grades' && !/\b(grades?|marks?|transcript|results?)\b/i.test(question) ||
      a.view==='gpa' && !/\b(gpas?|grade point average)\b/i.test(question))) return {status:'denied'};
    const facts = [];
    const rows = await read(operation,actor.user,a,now,facts);
    if ((await resolveChatAccount(sender,receivedAt))?.key !== actor.key) return {status:'denied'};
    const result = rows.length ? {status:'ok',rows} : {status:'empty'};
    if (['timetable','advisor','notifications','deadlines'].includes(operation)) result.facts = facts;
    return result;
  } catch (error) {
    return {status:error.chatStatus==='clarify'?'clarify':'unavailable'};
  }
}
