import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AcademicTerm, CourseOffering, ExitExamRequest, ExtraHoursRequest, GraduationPlan,
  MandatoryCourseRemovalRequest, Schedule, SlotChangeRequest, Student, User, WhatsAppConnection, WhatsAppReminder,
} from '../models/index.js';
import { deliverWhatsAppReminders } from './whatsappReminders.js';

const now = new Date('2026-12-06T07:00:00Z');
const tomorrow = new Date('2026-12-07T07:00:00Z');
const yesterday = new Date('2026-12-05T07:00:00Z');
function query(value) {
  return {
    select() { return this; },
    sort() { return this; },
    lean() { return this; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
    async *cursor() { yield* value; },
  };
}

test('saved role switches send only the role’s due events with portal scopes and no duplicate sends', async t => {
  const users = new Map([
    ['normal', {role:'student', studentType:'normal', reminders:{closingDeadlines:true}}],
    ['advising', {role:'student', studentType:'advising', reminders:{closingDeadlines:true}}],
    ['advisor', {role:'advisor', reminders:{pendingSlotChanges:true, unfinishedSchedules:true, draftOfferings:true}}],
    ['coordinator', {role:'coordinator', reminders:{pendingReviews:true}}],
    ['admin', {role:'administrator', reminders:{draftOfferings:true}}],
    ['inactive', null],
  ].map(([id, who]) => [id, who && {_id:id, ...who, whatsappSettings:{reminders:who.reminders}}]));
  const connections = [...users.keys()].map((id,i) => ({
    _id:id, senderId:`phone:123${i}`, linkedAt:yesterday, lastInboundAt:new Date(now - 1000),
  }));
  t.mock.method(WhatsAppConnection,'find',()=>query(connections));
  t.mock.method(WhatsAppConnection,'findOne',scope=>query(connections.find(row=>row._id===scope._id && row.linkedAt===scope.linkedAt)));
  t.mock.method(User,'findOne',scope=>{assert.equal(scope.accountStatus,'active'); return query(users.get(scope._id));});
  t.mock.method(User,'exists',async scope=>{
    const user=users.get(scope._id);
    assert.equal(user.role,scope.role);
    return user.reminders[Object.keys(scope).find(key=>key.startsWith('whatsappSettings.')).split('.').at(-1)];
  });
  t.mock.method(AcademicTerm,'findOne',filter=>query(filter.isCurrent ? {
    _id:'current',name:'Winter Demo',advisingDeadline:tomorrow,swapDeadline:tomorrow,timezone:'Africa/Cairo',
  } : {_id:'next',name:'Spring Demo',termStart:tomorrow,timezone:'Africa/Cairo'}));
  t.mock.method(Student,'distinct',async (_key,scope)=>{
    if (scope.$and) {
      assert.deepEqual(scope.$and,[{assignedAdvisor:'advisor'}]);
      assert.equal(scope.studentType,'advising');
      return ['assigned'];
    }
    if (scope.assignedAdvisor) return ['assigned'];
    assert.deepEqual(scope,{studentType:'advising'});
    return ['assigned','other-advising'];
  });
  t.mock.method(Student,'exists',async scope=>{
    assert.equal(scope._id,'assigned');
    assert.deepEqual(scope.$and,[{assignedAdvisor:'advisor'}]);
    return true;
  });
  t.mock.method(Schedule,'aggregate',async ([{$match:match}])=>{
    assert.deepEqual(match.student,{$in:['assigned']});
    return [{count:1}];
  });
  const slotFilter=filter=>{
    assert.deepEqual(filter.student,{$in:['assigned']});
    assert.equal(filter.status,'pending');
    assert.deepEqual(filter.createdAt,{$lte:yesterday});
  };
  t.mock.method(SlotChangeRequest,'find',filter=>{slotFilter(filter); return query([{
    _id:'slot-1', student:'assigned', courseCode:'TEST 101', createdAt:yesterday,
  }]);});
  t.mock.method(SlotChangeRequest,'exists',async filter=>filter.student==='assigned' && filter._id==='slot-1');
  for (const Model of [ExitExamRequest,ExtraHoursRequest,MandatoryCourseRemovalRequest,GraduationPlan,SlotChangeRequest]) {
    t.mock.method(Model,'aggregate',async ([{$match:match},{$sort:sort}])=>{
      if (Model===GraduationPlan) assert.deepEqual(match,{status:'submitted'});
      else if (Model===SlotChangeRequest) assert.deepEqual(match,{status:'pending',student:{$in:['assigned','other-advising']}});
      else assert.deepEqual(match,{'decision.status':'pending'});
      assert.equal(sort[Model===GraduationPlan?'submittedAt':'createdAt'],1);
      return [{count:2,oldest:'oldest-'+Model.modelName,since:yesterday}];
    });
  }
  const drafts=t.mock.method(CourseOffering,'countDocuments',async filter=>{
    assert.deepEqual(filter,{term:'next',status:'draft'});return 3;
  });
  const receipts=new Set();
  t.mock.method(WhatsAppReminder,'create',async ({_id,expiresAt})=>{
    if (receipts.has(_id)) throw Object.assign(new Error('duplicate'),{code:11000});
    receipts.add(_id);
    if (_id.includes('pendingSlotChanges')) assert.equal(expiresAt,undefined);
  });
  const send=t.mock.fn(async ()=>200);
  const run=()=>deliverWhatsAppReminders(()=>[],{clock:()=>now,send,template:null});
  await Promise.all([run(),run()]);

  const forPhone=phone=>send.mock.calls.filter(({arguments:[address]})=>address.to===phone).map(({arguments:[,body]})=>body);
  assert.match(forPhone('1230')[0],/Schedule swap closes on 7 Dec 2026/);
  assert.match(forPhone('1231')[0],/Advising closes on 7 Dec 2026/);
  assert.equal(forPhone('1232').length,2);
  assert.match(forPhone('1232').join(' '),/TEST 101.*1 of your assigned students/);
  for(const label of ['Exit exams','Extra hours','Mandatory course removals','Graduation plans','Slot changes']){
    assert.ok(forPhone('1233')[0].includes(label+': 2 · oldest'));
  }
  assert.match(forPhone('1234')[0],/3 course offerings are still in draft/);
  assert.equal(forPhone('1235').length,0);
  assert.equal(send.mock.callCount(),6);
  assert.equal(drafts.mock.callCount(),2);
});

