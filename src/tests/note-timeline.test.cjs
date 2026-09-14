require('./register-ts.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {timeline,calendarDay}=require('../app/notes/note-model.ts');
test('timeline labels use remaining, due today, and overdue with correct plural',()=>{
 const today=new Date(2026,8,14,12);
 for(const [date,label] of [['09/16/2026','2 days remaining'],['09/15/2026','1 day remaining'],['09/14/2026','Due today'],['09/13/2026','1 day overdue'],['09/12/2026','2 days overdue']]) assert.equal(timeline(date,today),label);
 assert.equal(timeline(null,today),'No follow-up date');
 assert.equal(timeline('02/30/2026',today),'Invalid date');
});
test('calendar day countdown survives DST, year boundaries and local midnight',()=>{
 assert.equal(timeline('03/09/2026',new Date(2026,2,8,12)),'1 day remaining');
 assert.equal(timeline('11/02/2026',new Date(2026,10,1,12)),'1 day remaining');
 assert.equal(timeline('01/01/2027',new Date(2026,11,31,23,59)),'1 day remaining');
 assert.equal(timeline('01/01/2027',new Date(2027,0,1,0,0)),'Due today');
 assert.equal(calendarDay('03/01/2024')-calendarDay('02/28/2024'),2);
});
