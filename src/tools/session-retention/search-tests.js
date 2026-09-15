import React, {useState} from '/react-bridge.js';
import ClientSearch from '/module/app/ui/ClientSearch';
import DashboardNotes from '/module/app/dashboard-notes';
import {RetainedPanel} from '/module/app/ui/ActivePanel';
import {UnsavedChangesProvider} from '/module/app/ui/UnsavedChangesContext';

export async function runSearchTests({test,render,settle,assert,input,h,navigate}) {
 const button=label=>[...document.querySelectorAll('button')].find(node=>node.textContent===label);
 const key=async(node,value)=>{node.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));await settle()};
 const choose=async(label)=>{
  const result=[...document.querySelectorAll('.clientItem')].find(node=>node.querySelector('.clientItemName')?.textContent===label);
  assert(result,`Missing result ${label}`);
  result.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));await settle();
 };

 await test('Shared client search keeps selection separate and matches workspace keyboard behavior',async()=>{
  const clients=[{id:11,full_name:'Alpha Fixture',primary_phone:'555-0111'},{id:12,full_name:'Alpine Fixture',primary_phone:null}];
  let added=null;
  function Search(){const [selected,setSelected]=useState(11);return h(React.Fragment,null,h(ClientSearch,{clients,onSelect:setSelected,onAddClient:name=>{added=name}}),h('output',{id:'search-selected'},String(selected)))}
  const tree=active=>h(RetainedPanel,{active},h(Search));
  await render(tree(true));const search=document.querySelector('input[aria-label="Search client name"]');search.id='shared-client-search';
  assert(button('Search')&&button('Clear')&&button('Add Client'),'Search actions missing');
  await input(search.id,'  AL  ');assert(document.querySelectorAll('.clientItem').length===2,'Name filtering or trimming changed');
  assert(document.querySelector('.clientSearchResults').textContent.includes('555-0111')&&document.querySelector('.clientSearchResults').textContent.includes('No phone'),'Name/phone results missing');
  button('Search').click();await settle();assert(search.value==='AL','Search did not trim query');assert(document.getElementById('search-selected').textContent==='11','Typing or Search changed selected client');
  await key(search,'ArrowDown');await key(search,'ArrowDown');await key(search,'Enter');
  assert(document.getElementById('search-selected').textContent==='12','Keyboard selection ignored active result');assert(search.value===''&&!document.querySelector('.clientSearchResults'),'Selection did not clear query/results');
  await input(search.id,'Alpha');button('Clear').click();await settle();assert(search.value===''&&document.getElementById('search-selected').textContent==='12','Clear discarded selected client');
  await input(search.id,'Missing Fixture');await key(search,'Enter');assert(document.querySelector('.clientSearchResults').textContent==='No clients found.','Empty result message missing');assert(document.getElementById('search-selected').textContent==='12','No-match Enter selected a client');
  await input(search.id,'Alpha');await choose('Alpha Fixture');assert(document.getElementById('search-selected').textContent==='11','Mouse selection failed');
  await input(search.id,'  New Fixture  ');button('Add Client').click();await settle();assert(added==='New Fixture'&&search.value==='','Add Client did not receive the trimmed name');
  await input(search.id,'Alpine');await render(tree(false));await render(tree(true));assert(document.querySelector('input[aria-label="Search client name"]')===search&&search.value==='Alpine','Retained panel lost search state');
 });

 await test('Client Notes Clear unloads clients while preserving guarded drafts and client switching',async()=>{
  const nativeFetch=window.fetch;
  const clients=[{id:11,full_name:'First Fixture',primary_phone:'555-0111'},{id:12,full_name:'Second Fixture',primary_phone:'555-0112'}];
  let savedNote={id:71,client_id:11,date_seen:'09/01/2026',created_at:'2026-09-01T12:00:00Z',notes:'Existing first-client note',done_at:null,follow_up_date:null};
  let saves=0;
  window.fetch=async(url,options={})=>{
   if(String(url).startsWith('/api/clients?'))return {ok:true,json:async()=>({clients})};
   if(String(url).startsWith('/api/notes?'))return {ok:true,json:async()=>({notes:new URL(String(url),window.location.origin).searchParams.get('client_id')==='11'?[savedNote]:[]})};
   if(String(url).startsWith('/api/quick-notes?'))return {ok:true,json:async()=>({quickNotes:[]})};
   if(String(url)==='/api/notes/71'&&options.method==='PATCH'){savedNote={...savedNote,...JSON.parse(options.body)};saves++;return {ok:true,json:async()=>({note:savedNote})};}
   throw Error('Unexpected search fixture request '+url);
  };
  const tree=active=>h(UnsavedChangesProvider,null,h(RetainedPanel,{active},h(DashboardNotes,{rootTabs:'Client Notes fixture'})));
  const assertUnloaded=()=>{
   assert(!document.querySelector('h2')&&!document.querySelector('[data-note-key]')&&!document.querySelector('textarea'),'Clear retained client heading, cards, or editor');
   assert(!document.querySelector('a[href*="clientId="]')&&!button('Add Client Note'),'Clear retained client profile link or note actions');
   assert(document.body.textContent.includes('Select a client to see their notes and follow-ups.'),'Clear did not restore the empty selection message');
  };
  try {
   navigate('/?tab=notes');await render(tree(true));const search=document.querySelector('input[aria-label="Search client name"]');search.id='notes-client-search';
   assert(button('Search')&&button('Clear')&&!button('Add Client'),'Client Notes search actions differ');
   await input(search.id,'First');await key(search,'Enter');assert(document.querySelector('h2').textContent==='First Fixture'&&search.value==='','Selected client context missing');
   assert(document.querySelector('[data-note-key]').textContent.includes(savedNote.notes)&&document.querySelector('a[href*="clientId=11"]'),'Loaded client note or profile link missing');
   button('Clear').click();await settle();assertUnloaded();assert(search.value===''&&!document.querySelector('[role=dialog]'),'Clean Clear retained search or requested confirmation');
   await input(search.id,'First');await key(search,'Enter');
   button('Add Client Note').click();await settle();const draft=document.querySelector('textarea[aria-label="Note text"]');draft.id='search-note-draft';await input(draft.id,'Preserve this unfinished note');
   await input(search.id,'Second');assert(document.querySelector('textarea')===draft&&draft.value==='Preserve this unfinished note','Typing replaced the selected-client draft');assert(!document.querySelector('[role=dialog]'),'Typing requested a client switch');
   button('Clear').click();await settle();assert(document.querySelector('[role=dialog]')&&search.value==='','Dirty Clear did not prompt or clear search');assert(document.querySelector('h2').textContent==='First Fixture'&&document.querySelector('textarea')===draft,'Clear discarded selection or draft before a guard decision');
   button('Keep Editing').click();await settle();assert(!document.querySelector('[role=dialog]')&&document.querySelector('textarea')===draft&&draft.value==='Preserve this unfinished note','Keep Editing after Clear lost draft');
   await input(search.id,'First');await key(search,'Enter');assert(!document.querySelector('[role=dialog]')&&document.querySelector('textarea')===draft,'Selecting current client prompted or reset editor');
   await input(search.id,'Second');await render(tree(false));await render(tree(true));assert(search.value==='Second'&&document.querySelector('textarea')===draft&&draft.value==='Preserve this unfinished note','Tab return reset search/editor');
   await key(search,'Enter');assert(document.querySelector('[role=dialog]'),'Actual client switch bypassed dirty guard');assert(document.querySelector('h2').textContent==='First Fixture'&&document.querySelector('textarea')===draft,'Client changed before guard decision');
   button('Keep Editing').click();await settle();assert(!document.querySelector('[role=dialog]')&&document.querySelector('textarea')===draft,'Keep Editing lost original draft');
   await input(search.id,'Second');await choose('Second Fixture');button('Exit without Saving').click();await settle();assert(document.querySelector('h2').textContent==='Second Fixture'&&!document.querySelector('textarea'),'Confirmed switch did not select the other client');
   await input(search.id,'First');await choose('First Fixture');button('Add Client Note').click();await settle();const discarded=document.querySelector('textarea[aria-label="Note text"]');discarded.id='clear-discard-draft';await input(discarded.id,'Discard this unfinished note');
   button('Clear').click();await settle();assert(document.querySelector('[role=dialog]'),'Dirty Clear bypassed discard confirmation');button('Exit without Saving').click();await settle();assertUnloaded();assert(saves===0,'Discard unexpectedly saved a note');
   await input(search.id,'First');await choose('First Fixture');button('Edit').click();await settle();const edited=document.querySelector('textarea[aria-label="Note text"]');edited.id='clear-save-draft';await input(edited.id,'Saved before clearing the selected client');
   button('Clear').click();await settle();assert(document.querySelector('[role=dialog]'),'Dirty Clear bypassed save confirmation');button('Save and Exit').click();await settle();assertUnloaded();assert(saves===1&&savedNote.notes==='Saved before clearing the selected client','Save and Exit cleared the client before saving its draft');
   await input(search.id,'First');await choose('First Fixture');assert(document.querySelector('[data-note-key]').textContent.includes(savedNote.notes),'Reloaded client did not retain the note saved while clearing');
  } finally {window.fetch=nativeFetch;}
 });
}
