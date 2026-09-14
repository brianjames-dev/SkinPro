import React, {useEffect,useState,useRef} from '/react-bridge.js';
import {createRoot,flushSync} from '/react-dom-bridge.js';
import {RetainedPanel,ActivePanelProvider} from '/module/app/ui/ActivePanel';
import Modal from '/module/app/ui/Modal';
import useQueryTabSync from '/module/lib/hooks/useQueryTabSync';
import {UnsavedChangesProvider,useUnsavedChangesRegistry,useUnsavedChangesSummary} from '/module/app/ui/UnsavedChangesContext';
import useUnsavedChangesGuard from '/module/app/ui/useUnsavedChangesGuard';
import ApplicationSession from '/module/app/application-session';
import {usePathname,navigate,current} from '/navigation.js';
import DashboardClients from '/module/app/dashboard-clients';
import {notifyDataChanged} from '/module/lib/clientEvents';
import NoteEditor from '/module/app/notes/NoteEditor';
import ClientNotesPanel from '/module/app/notes/ClientNotesPanel';
import {runSearchTests} from '/search-tests.js';
const h=React.createElement;
const root=createRoot(document.getElementById('test-root'));
const results=[];
const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,20))));
const render=async node=>{flushSync(()=>root.render(node));await settle()};
const assert=(ok,message)=>{if(!ok)throw Error(message)};
const input=async(id,value)=>{const node=document.getElementById(id);Object.getOwnPropertyDescriptor(node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}));await settle()};
async function test(name,fn){try{await render(null);await fn();results.push({name,pass:true})}catch(error){results.push({name,pass:false,error:String(error)})}document.getElementById('results').innerHTML=results.map(r=>`<div class="${r.pass?'pass':'fail'}">${r.pass?'PASS':'FAIL'} ${r.name}${r.error?': '+r.error:''}</div>`).join('')}
window.mounts={home:0,clients:0};

await test('Visited panels retain the same form instance and draft',async()=>{
 let mounts=0;function Form(){const[value,setValue]=useState('');useEffect(()=>{mounts++},[]);return h('input',{id:'draft',value,onInput:e=>setValue(e.target.value)})}
 const tree=active=>h(RetainedPanel,{active},h(Form));
 await render(tree(false));assert(mounts===0,'Hidden unvisited panel mounted');
 await render(tree(true));await input('draft','unfinished note');const node=document.getElementById('draft');
 await render(tree(false));assert(node.closest('[hidden]'),'Inactive panel was not hidden');
 await render(tree(true));assert(mounts===1,'Returning remounted the form');assert(document.getElementById('draft')===node,'Input DOM replaced');assert(node.value==='unfinished note','Draft lost');
});

await test('Nested inactivity suppresses body portals without discarding editors',async()=>{
 function Content(){return h(Modal,{open:true,title:'Retained dialog'},'Fixture only')}
 const tree=active=>h(ActivePanelProvider,{active},h(RetainedPanel,{active:true},h(Content)));
 await render(tree(true));assert(document.querySelector('[role=dialog]'),'Visible dialog missing');
 await render(tree(false));assert(!document.querySelector('[role=dialog]'),'Hidden panel leaked its portal');
 await render(tree(true));assert(document.querySelector('[role=dialog]'),'Resumed dialog missing');
});

await test('Window scroll restores after an inactive short panel clamps the page',async()=>{
 const tree=active=>h(React.Fragment,null,h(RetainedPanel,{active},h('div',{style:{height:2400}},'Tall fixture')),h(RetainedPanel,{active:!active},h('p',null,'Short fixture')));
 await render(tree(true));window.scrollTo(0,700);await settle();assert(window.scrollY===700,'Fixture did not scroll');
 await render(tree(false));assert(window.scrollY<700,'Short fixture did not clamp scroll');
 await render(tree(true));assert(window.scrollY===700,`Restored to ${window.scrollY}, expected 700`);
});

await test('Retained routes isolate URL tabs and normalize retired links',async()=>{
 const homeTabs=['quick-notes','notes','clients'];const workTabs=['appointments','products','notes'];
 function Query({kind}){const state=useQueryTabSync({key:'tab',defaultValue:kind==='home'?'quick-notes':'appointments',values:kind==='home'?homeTabs:workTabs});return h('div',{id:kind},h('span',null,state.value),h('button',{onClick:()=>state.onChange('notes')},'Notes'))}
 function Routes(){const path=usePathname();return h(React.Fragment,null,h(RetainedPanel,{active:path==='/'},h(Query,{kind:'home'})),h(RetainedPanel,{active:path==='/clients'},h(Query,{kind:'workspace'})))}
 navigate('/');await render(h(Routes));assert(current().query.get('tab')==='quick-notes','Initial default URL not canonicalized');document.querySelector('#home button').click();await settle();assert(current().query.get('tab')==='notes','Home did not navigate');window.history.back();await settle();assert(document.querySelector('#home span').textContent==='quick-notes','Back did not restore default tab');window.history.forward();await settle();assert(document.querySelector('#home span').textContent==='notes','Forward did not restore selected tab');
 navigate('/clients?clientId=123&tab=products');await settle();assert(document.querySelector('#home span').textContent==='notes','Hidden Home consumed workspace tab');assert(document.querySelector('#workspace span').textContent==='products','Workspace ignored its tab');
 navigate('/');await settle();assert(document.querySelector('#home span').textContent==='notes','No-tab link reset Home selection');assert(document.querySelector('#workspace span').textContent==='products','Hidden workspace consumed Home URL');
 navigate('/?tab=news');await settle();assert(current().query.get('tab')==='quick-notes','Retired URL was not normalized');
 navigate('/?tab=maintenance');await settle();assert(current().query.get('tab')==='quick-notes','Maintenance alias was not normalized');
 navigate('/?tab=alerts');await settle();assert(current().query.get('tab')==='quick-notes','Alerts alias was not normalized');
});

await test('Application shell retains both route instances and clears on auth',async()=>{
 window.mounts={home:0,clients:0};navigate('/?tab=notes');await render(h(ApplicationSession,null,h('div',{id:'auth-fixture'},'Auth')));await input('home-draft','home draft');
 navigate('/clients?clientId=7');await settle();await input('workspace-draft','workspace draft');assert(window.mounts.home===1&&window.mounts.clients===1,'Unexpected initial mount counts');
 document.querySelector('a').click();await settle();assert(current().pathname==='/'&&current().query.get('tab')==='notes','Back link did not preserve dashboard URL');assert(document.getElementById('home-draft').value==='home draft','Home draft lost across routes');
 navigate('/clients?clientId=7');await settle();assert(document.getElementById('workspace-draft').value==='workspace draft','Workspace draft lost across routes');assert(window.mounts.home===1&&window.mounts.clients===1,'Routes remounted');
 navigate('/auth');await settle();assert(!document.getElementById('home-draft')&&!document.getElementById('workspace-draft'),'Auth retained hidden client fields');assert(document.getElementById('auth-fixture'),'Auth children missing');
 navigate('/');await settle();assert(document.getElementById('home-draft').value==='','Auth return restored discarded session');
});

await test('Refresh protection and unsaved summary include inactive editors',async()=>{
 function Editor({dirty}){useUnsavedChangesRegistry('notes',{isDirty:()=>dirty,requestExit:fn=>fn()});return h('p',null,'Editor')}
 function Summary(){const keys=useUnsavedChangesSummary();return h('p',{id:'dirty-summary'},keys.join(','))}
 const tree=(active,dirty)=>h(UnsavedChangesProvider,null,h(Summary),h(RetainedPanel,{active},h(Editor,{dirty})));
 await render(tree(true,false));await render(tree(false,true));assert(document.getElementById('dirty-summary').textContent==='notes','Hidden dirty editor missing from summary');
 let event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);assert(event.defaultPrevented,'Hidden unsaved draft did not protect refresh');
 await render(tree(false,false));assert(document.getElementById('dirty-summary').textContent==='','Saved editor stayed dirty');event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);assert(!event.defaultPrevented,'Saved session still blocks refresh');
});

await test('Failed-save retry preserves the requested action',async()=>{
 let api;let attempts=0;let exits=0;
 function Editor(){const [value,setValue]=useState('');const guard=useUnsavedChangesGuard({isEnabled:true,getSnapshot:()=>value,onSave:()=>++attempts>1});useEffect(()=>{guard.markSnapshot()},[]);api={guard,setValue};return h('p',null,guard.prompt.open?'prompt':'closed')}
 await render(h(Editor));flushSync(()=>api.setValue('dirty'));await settle();api.guard.requestExit(()=>exits++);await settle();assert(api.guard.prompt.open,'Empty initial snapshot was not treated as dirty');
 await api.guard.prompt.onSave();await settle();assert(exits===0&&api.guard.prompt.open,'Failed save did not preserve editor');
 await api.guard.prompt.onSave();await settle();assert(exits===1&&!api.guard.prompt.open,'Successful retry lost pending action');
});

await test('Every directory column stays one line and reveals full text on focus or hover',async()=>{
 const nativeFetch=window.fetch;
 const long={id:1,full_name:'Long client name '.repeat(18),gender:'Long gender value '.repeat(12),birthdate:'Long birthdate '.repeat(12),primary_phone:'Long phone value '.repeat(12),start_date:'Long start date '.repeat(12),email:'very.long.email.'.repeat(16)+'@example.test',address1:'Long street address '.repeat(18),city:'Fixture city',state:'CA',zip:'90000'};
 const short={id:2,full_name:'A',gender:'F',birthdate:'-',primary_phone:'-',start_date:'-',email:'-',address1:'-'};
 window.fetch=async()=>({ok:true,json:async()=>({clients:[long,short]})});
 const css=document.createElement('link');css.rel='stylesheet';css.href='/directory.css';
 const loaded=new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=reject});document.head.appendChild(css);await loaded;
 const tree=active=>h('div',{id:'directory-width-fixture',style:{width:980}},h(RetainedPanel,{active},h(DashboardClients,{rootTabs:'Directory layout fixture'})));
 try{
  navigate('/?tab=clients');await render(tree(true));
  const row=document.getElementById('client-row-1');const shortRow=document.getElementById('client-row-2');const height=row.getBoundingClientRect().height;
  assert(height===shortRow.getBoundingClientRect().height&&height<50,'Long fields increased row height');
  const cells=[...row.querySelectorAll('td span')];assert(cells.length===7,'Not every column uses the single-line value');
  for(const cell of cells){
   assert(getComputedStyle(cell).whiteSpace==='nowrap'&&getComputedStyle(cell).textOverflow==='ellipsis','Cell did not truncate');assert(cell.scrollWidth>cell.clientWidth,'Long fixture was not truncated');
   cell.focus();await settle();const tooltip=document.querySelector('[role=tooltip]');assert(tooltip?.textContent===cell.textContent,'Focused cell did not reveal full value');assert(tooltip.parentElement===document.body,'Tooltip can be clipped by the table scroll container');assert(cell.getAttribute('aria-describedby')===tooltip.id,'Focused cell lacks accessible tooltip relationship');assert(row.getAttribute('aria-selected')==='true','Focused cell did not select its client');assert(row.getBoundingClientRect().height===height,'Focused reveal expanded row');
   cell.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await settle();assert(!document.querySelector('[role=tooltip]'),'Escape did not dismiss full value');
  }
  document.querySelector('input[aria-label="Search client name"]').focus();await settle();
  cells[0].dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));await settle();const hover=document.querySelector('[role=tooltip]');assert(hover?.textContent===long.full_name,'Hover did not reveal full value');assert(row.getBoundingClientRect().height===height,'Hover expanded row');
  cells[0].dispatchEvent(new MouseEvent('mouseout',{bubbles:true,relatedTarget:hover}));await settle();assert(document.querySelector('[role=tooltip]'),'Tooltip disappeared when moving pointer onto full text');
  hover.dispatchEvent(new MouseEvent('mouseout',{bubbles:true,relatedTarget:document.body}));await settle();assert(!document.querySelector('[role=tooltip]'),'Hover tooltip persisted after leaving');
  const container=document.querySelector('.tableWrap');container.style.width='520px';container.style.maxWidth='520px';await settle();assert(container.scrollWidth>container.clientWidth,'Narrow directory did not preserve scrollable columns');assert(row.getBoundingClientRect().height===height,'Narrow directory wrapped rows');
  cells[0].focus();await settle();await render(tree(false));assert(!document.querySelector('[role=tooltip]'),'Hidden directory leaked tooltip');await render(tree(true));assert(row.getBoundingClientRect().height===height,'Resumed directory changed row height');
 }finally{await render(null);css.remove();window.fetch=nativeFetch;}
});

await test('Client directory refresh keeps search, selection and visible rows',async()=>{
 const nativeFetch=window.fetch;let requests=[];
 window.fetch=async()=>new Promise(resolve=>requests.push(resolve));
 const respond=async(index,clients,ok=true)=>{requests[index]({ok,json:async()=>ok?{clients}:{error:'Fixture refresh failed'}});await settle()};
 const alpha={id:1,full_name:'Alpha Fixture',primary_phone:'555-0101'};
 const beta={id:2,full_name:'Beta Fixture',primary_phone:'555-0102'};
 const tree=active=>h(RetainedPanel,{active},h(DashboardClients,{rootTabs:'Directory fixture'}));
 try {
  navigate('/?tab=clients');await render(tree(true));await respond(0,[alpha,beta]);
  const search=document.querySelector('input[aria-label="Search client name"]');search.id='directory-search';await input('directory-search','Alpha');document.getElementById('client-row-1').click();await settle();
  assert(document.getElementById('client-row-1').getAttribute('aria-selected')==='true','Row not selected');
  await render(tree(false));notifyDataChanged({scope:'clients',clientId:1});await settle();assert(requests.length===1,'Hidden directory made a request');
  await render(tree(true));assert(requests.length===2,'Returning directory did not revalidate');assert(document.getElementById('client-row-1'),'Return blanked cached rows');assert(!document.querySelector('tbody').textContent.includes('Loading'),'Return flashed loading row');
  await respond(1,[{...alpha,primary_phone:'555-0199'},beta]);assert(search.value==='Alpha','Refresh reset search');assert(document.getElementById('client-row-1').getAttribute('aria-selected')==='true','Refresh reset selection');assert(document.getElementById('client-row-1').textContent.includes('555-0199'),'Profile correction missing');
  notifyDataChanged({scope:'clients'});await settle();const older=requests.length-1;
  notifyDataChanged({scope:'clients'});await settle();const newer=requests.length-1;
  await respond(newer,[{...alpha,primary_phone:'555-0188'},beta]);await respond(older,[alpha,beta]);assert(document.getElementById('client-row-1').textContent.includes('555-0188'),'Late response replaced newer data');
  notifyDataChanged({scope:'clients'});await settle();await respond(requests.length-1,[],false);assert(document.getElementById('client-row-1'),'Refresh error removed cached rows');
  [...document.querySelectorAll('button')].find(button=>button.textContent==='Open Workspace').click();await settle();assert(current().pathname==='/clients'&&current().query.get('clientId')==='1','Workspace navigation lost selected client');
 } finally {window.fetch=nativeFetch;}
});


await test('Quick Note editor preserves text and replaces autofilled client details',async()=>{
 const nativeFetch=window.fetch;const saved=[];
 const clients=[{id:11,full_name:'First Fixture',primary_phone:'555-0111',email:'fixture@example.test'},{id:12,full_name:'Second Fixture',primary_phone:null,email:null}];
 window.fetch=async(url,options={})=>{if(String(url).startsWith('/api/clients'))return {ok:true,json:async()=>({clients})};saved.push(JSON.parse(options.body));return {ok:true,json:async()=>({quickNote:{id:99}})}};
 const tree=active=>h(UnsavedChangesProvider,null,h(RetainedPanel,{active},h(NoteEditor,{kind:'quick',guardKey:'quick-note-editor',onClose:()=>{},onSaved:()=>{}})));
 try {
  await render(tree(true));const picker=document.querySelector('[role=combobox]');picker.id='picker-fixture';await input('picker-fixture','First');[...document.querySelectorAll('[role=option]')].find(node=>node.textContent==='First Fixture').click();await settle();
  assert(document.querySelector('input[placeholder="No phone on file"]').value==='555-0111','Selected client phone not filled');assert(document.querySelector('input[placeholder="No email on file"]').value==='fixture@example.test','Selected client email not filled');
  const area=document.querySelector('textarea[aria-label="Note text"]');area.id='note-fixture';await input('note-fixture','Keep this draft');
  await render(tree(false));await render(tree(true));assert(area.value==='Keep this draft','Tab switch cleared actual note editor');
  await input('picker-fixture','Second');[...document.querySelectorAll('[role=option]')].find(node=>node.textContent==='Second Fixture').click();await settle();
  assert(document.querySelector('input[placeholder="No phone on file"]').value==='','Previous client phone leaked');assert(document.querySelector('input[placeholder="No email on file"]').value==='','Previous client email leaked');assert(area.value==='Keep this draft','Changing client overwrote note text');
  document.querySelector('form').requestSubmit();await settle();assert(saved.length===1&&saved[0].client_id===12,'Quick Note saved to wrong client');assert(saved[0].initial_date===null&&saved[0].follow_up_date===null,'Optional dates did not stay blank');
 }finally{window.fetch=nativeFetch;}
});

await test('Completion-date correction allows clear and replace without reopening',async()=>{
 const nativeFetch=window.fetch;const saves=[];
 window.fetch=async(url,options={})=>{if(String(url).startsWith('/api/clients'))return {ok:true,json:async()=>({clients:[{id:11,full_name:'Fixture'}]})};saves.push(JSON.parse(options.body));return {ok:true,json:async()=>({})}};
 const record={id:7,kind:'quick',client_id:11,notes:'Completed fixture',initial_date:null,follow_up_date:null,done_at:'09/10/2026',created_at:null};
 try{
  await render(h(UnsavedChangesProvider,null,h(NoteEditor,{kind:'quick',record,guardKey:'quick-note-editor',onClose:()=>{},onSaved:()=>{}})));
  document.querySelector('button[aria-label="Unlock done date"]').click();await settle();
  const done=document.querySelector('input[aria-label="Done date"]');done.id='done-fixture';await input('done-fixture','');assert(!done.disabled,'Clearing completion date disabled replacement');assert(document.querySelector('input[type=checkbox]').checked,'Clearing date reopened completed note');
  await input('done-fixture','09/09/2026');document.querySelector('form').requestSubmit();await settle();assert(saves[0]?.done_at==='09/09/2026','Corrected date not saved');assert(!Object.hasOwn(saves[0],'client_id'),'Unchanged client was unnecessarily revalidated');
 }finally{window.fetch=nativeFetch;}
});

await test('Shared note mutations refresh the other view without replacing its draft',async()=>{
 const nativeFetch=window.fetch;
 let quick={id:41,client_id:11,initial_date:null,follow_up_date:null,notes:'Shared fixture',done_at:null,created_at:'2026-09-14T02:00:00.000Z'};
 window.fetch=async(url,options={})=>{
  if(String(url).startsWith('/api/clients'))return {ok:true,json:async()=>({clients:[{id:11,full_name:'Fixture'}]})};
  if(String(url).startsWith('/api/quick-notes/')&&options.method==='PATCH'){const body=JSON.parse(options.body);quick={...quick,...body,done_at:body.done===true?'09/14/2026':body.done===false?null:body.done_at??quick.done_at};return {ok:true,json:async()=>({quickNote:quick})};}
  if(String(url).startsWith('/api/quick-notes?'))return {ok:true,json:async()=>({quickNotes:[{...quick}]})};
  if(String(url).startsWith('/api/notes?'))return {ok:true,json:async()=>({notes:[]})};
  throw Error('Unexpected fixture request '+url);
 };
 function Views(){return h(UnsavedChangesProvider,null,h('div',{id:'notes-first'},h(ClientNotesPanel,{clientId:11,guardKey:'first-note-editor'})),h('div',{id:'notes-second'},h(ClientNotesPanel,{clientId:11,guardKey:'second-note-editor'})))}
 try{
  await render(h(Views));const first=document.getElementById('notes-first');const second=document.getElementById('notes-second');
  [...second.querySelectorAll('button')].find(node=>node.textContent==='Add Client Note').click();await settle();const draft=second.querySelector('textarea');draft.id='shared-draft';await input('shared-draft','Unrelated unfinished draft');
  [...first.querySelectorAll('button')].find(node=>node.textContent==='Mark done').click();await settle();await settle();
  assert(first.querySelector('[data-note-key="quick-41"]').textContent.includes('Done date'),'First view did not show completion');assert(second.querySelector('[data-note-key="quick-41"]').textContent.includes('Done date'),'Other view did not refresh completion');assert(second.querySelector('textarea')===draft&&draft.value==='Unrelated unfinished draft','Mutation reset another editor');
  [...first.querySelectorAll('button')].find(node=>node.textContent==='Reopen').click();await settle();await settle();assert(!second.querySelector('[data-note-key="quick-41"]').textContent.includes('Done date'),'Other view did not show reopened note');
 }finally{window.fetch=nativeFetch;}
});

await test('Editing replaces its existing note card and failed saves preserve that editor',async()=>{
 const nativeFetch=window.fetch;let failSave=true;
 let notes=[{id:51,client_id:11,date_seen:'09/14/2026',notes:'First note',created_at:'2026-09-14T04:00:00Z'}, {id:52,client_id:11,date_seen:'09/13/2026',notes:'Second note',created_at:'2026-09-13T04:00:00Z'}];
 window.fetch=async(url,options={})=>{
  if(String(url).startsWith('/api/clients'))return {ok:true,json:async()=>({clients:[{id:11,full_name:'Fixture'}]})};
  if(String(url).startsWith('/api/quick-notes?'))return {ok:true,json:async()=>({quickNotes:[]})};
  if(String(url).startsWith('/api/notes?'))return {ok:true,json:async()=>({notes:notes.map(note=>({...note}))})};
  if(String(url)==='/api/notes/52'&&options.method==='PATCH'){
   if(failSave)return {ok:false,json:async()=>({error:'Synthetic save failure'})};
   notes=notes.map(note=>note.id===52?{...note,...JSON.parse(options.body)}:note);
   return {ok:true,json:async()=>({note:notes[1]})};
  }
  throw Error('Unexpected request '+url);
 };
 try{
  await render(h(UnsavedChangesProvider,null,h(ClientNotesPanel,{clientId:11,guardKey:'inline-note-editor'})));
  const first=document.querySelector('[data-note-key="client-51"]');const second=document.querySelector('[data-note-key="client-52"]');
  [...second.querySelectorAll('button')].find(button=>button.textContent==='Edit').click();await settle();
  assert(document.querySelectorAll('article').length===2,'Edit added a duplicate card');
  assert(document.querySelector('form').closest('article')===second,'Editor is outside the selected card');
  assert(document.querySelector('[data-note-key="client-51"]')===first&&!first.querySelector('form'),'Editing changed a different card');
  const area=second.querySelector('textarea');area.id='inline-note-text';await input('inline-note-text','Updated second note');
  second.querySelector('form').requestSubmit();await settle();
  assert(second.querySelector('textarea')===area&&area.value==='Updated second note','Failed save lost the in-place draft');
  assert(second.textContent.includes('Synthetic save failure'),'Save error was not displayed inside the card');
  failSave=false;second.querySelector('form').requestSubmit();await settle();await settle();
  assert(!second.querySelector('form')&&second.textContent.includes('Updated second note'),'Saved card did not return to its reading version');
  assert(document.querySelectorAll('article').length===2,'Saving changed card count');
 }finally{window.fetch=nativeFetch;}
});

await test('A note being edited survives background deletion until the user closes its draft',async()=>{
 const nativeFetch=window.fetch;let present=true;
 const note={id:61,client_id:11,date_seen:'09/14/2026',notes:'Original',created_at:'2026-09-14T04:00:00Z'};
 window.fetch=async url=>{
  if(String(url).startsWith('/api/clients'))return {ok:true,json:async()=>({clients:[{id:11,full_name:'Fixture'}]})};
  if(String(url).startsWith('/api/quick-notes?'))return {ok:true,json:async()=>({quickNotes:[]})};
  return {ok:true,json:async()=>({notes:present?[note]:[]})};
 };
 try{
  await render(h(UnsavedChangesProvider,null,h(ClientNotesPanel,{clientId:11,guardKey:'deleted-note-editor'})));
  const card=document.querySelector('[data-note-key="client-61"]');[...card.querySelectorAll('button')].find(button=>button.textContent==='Edit').click();await settle();
  const area=card.querySelector('textarea');area.id='deleted-note-text';await input('deleted-note-text','Keep my unsaved draft');
  present=false;notifyDataChanged({scope:'notes',clientId:11});await settle();await settle();
  assert(card.isConnected&&card.querySelector('textarea')===area&&area.value==='Keep my unsaved draft','Revalidation discarded the active edit');
  [...card.querySelectorAll('button')].find(button=>button.textContent==='Cancel').click();await settle();
  [...document.querySelectorAll('button')].find(button=>button.textContent==='Exit without Saving').click();await settle();
  assert(!document.querySelector('article'),'Closing the draft resurrected a deleted note');
 }finally{window.fetch=nativeFetch;}
});

await runSearchTests({test,render,settle,assert,input,h,navigate});

await render(null);
navigate("/");
window.sessionTestResults=results;
document.title=`${results.filter(r=>r.pass).length}/${results.length} session tests passed`;
document.getElementById('results').insertAdjacentHTML('afterbegin',`<strong>${document.title}</strong><br>`);
