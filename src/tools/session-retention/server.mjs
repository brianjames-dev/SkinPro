import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const fixtures=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(fixtures,'../..');
const allowedModules=new Set([
  'app/application-session.tsx',
  'app/dashboard-clients.tsx',
  'app/dashboard-notes.tsx',
  'app/notes/ClientNotesPanel.tsx',
  'app/notes/ClientPicker.tsx',
  'app/notes/NoteEditor.tsx',
  'app/notes/HighlightedNote.tsx',
  'app/notes/note-model.ts',
  'app/notes/useClients.ts',
  'app/ui/DateInput.tsx',
  'app/ui/LockableCheckbox.tsx',
  'app/ui/ClientSearch.tsx',
  'app/ui/SearchMenu.tsx',
  'app/ui/ListRowButton.tsx',
  'app/ui/HighlightTextarea.tsx',
  'app/ui/UnsavedChangesPrompt.tsx',
  'app/ui/ConfirmDialog.tsx',
  'app/ui/ButtonRow.tsx',
  'lib/highlightText.ts',
  'lib/parse.ts',
  'lib/hooks/useKeyboardListNavigation.ts',
  'app/ui/Button.tsx',
  'app/ui/ButtonLink.tsx',
  'app/ui/Field.tsx',
  'lib/format.ts',
  'lib/calendarDates.ts',
  'lib/clientEvents.ts',
  'app/ui/ActivePanel.tsx',
  'app/ui/Modal.tsx',
  'app/ui/CloseButton.tsx',
  'app/ui/IconButton.tsx',
  'app/ui/Notice.tsx',
  'app/ui/UnsavedChangesContext.tsx',
  'app/ui/useUnsavedChangesGuard.ts',
  'lib/hooks/useQueryTabSync.ts',
  'lib/session/unsavedChangesStore.ts'
]);
const stubs={
  '/module/app/home.tsx': `import {useState,useEffect} from '/react-bridge.js'; export default function Home(){const [value,setValue]=useState('');useEffect(()=>{window.mounts.home++;},[]);return React.createElement('input',{id:'home-draft',value,onInput:e=>setValue(e.target.value)})}`,
  '/module/app/clients/clients-dashboard.tsx': `import {useState,useEffect} from '/react-bridge.js'; export default function Clients(){const [value,setValue]=useState('');useEffect(()=>{window.mounts.clients++;},[]);return React.createElement('input',{id:'workspace-draft',value,onInput:e=>setValue(e.target.value)})}`,
};
const server=http.createServer((req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost'); let content; let type='text/javascript';
  if(url.pathname==='/'){type='text/html';content=fs.readFileSync(path.join(fixtures,'index.html'));}
  else if(url.pathname==='/tests.js'){content=fs.readFileSync(path.join(fixtures,'tests.js'));}
  else if(url.pathname==='/search-tests.js'){content=fs.readFileSync(path.join(fixtures,'search-tests.js'));}
  else if(url.pathname==='/directory.css'){type='text/css';content=fs.readFileSync(path.join(root,'app/clients/clients.module.css'));}
  else if(url.pathname==='/react-bridge.js'){content=`const R=window.React;export default R;export const {useState,useEffect,useLayoutEffect,useRef,useMemo,useCallback,useId,useContext,createContext,useSyncExternalStore,forwardRef}=R;`;}
  else if(url.pathname==='/react-dom-bridge.js'){content=`export const {createPortal,createRoot,flushSync}=window.ReactDOM;`;}
  else if(url.pathname==='/navigation.js'){content=`import {useSyncExternalStore} from '/react-bridge.js';const listeners=new Set();const snapshot=()=>({pathname:window.location.pathname,query:new URLSearchParams(window.location.search)});let route=snapshot();function publish(){route=snapshot();listeners.forEach(fn=>fn())}const push=window.history.pushState.bind(window.history);const replace=window.history.replaceState.bind(window.history);window.history.pushState=(data,title,url)=>{push(data,title,url);publish()};window.history.replaceState=(data,title,url)=>{replace(data,title,url);publish()};window.addEventListener('popstate',publish);const router={push:url=>navigate(url),replace:url=>window.history.replaceState(null,'',url)};export function navigate(url){window.history.pushState(null,'',url)}export function current(){return route}function useRoute(){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn)},()=>route,()=>route)}export function usePathname(){return useRoute().pathname}export function useSearchParams(){return useRoute().query}export function useRouter(){return router}`;}
  else if(url.pathname==='/link.js'){content=`import {navigate} from '/navigation.js';export default function Link({href,children}){return React.createElement('a',{href,onClick:e=>{e.preventDefault();navigate(href)}},children)}`;}
  else if(url.pathname==='/vendor/react.js'){content=fs.readFileSync(path.join(root,'node_modules/react/umd/react.development.js'));}
  else if(url.pathname==='/vendor/react-dom.js'){content=fs.readFileSync(path.join(root,'node_modules/react-dom/umd/react-dom.development.js'));}
  else if(stubs[url.pathname]){content=stubs[url.pathname];}
  else if(url.pathname.endsWith('.css')){content='export default new Proxy({}, {get:(_,key)=>String(key)});';}
  else if(url.pathname.startsWith('/module/')){
   const relative=url.pathname.slice('/module/'.length);let filename=path.resolve(root,relative);
   if(!filename.startsWith(root+'/'))throw Error('invalid path');
   if(!fs.existsSync(filename)){filename=['.tsx','.ts'].map(ext=>filename+ext).find(file=>fs.existsSync(file));}
   if(!filename || !allowedModules.has(path.relative(root,filename)))throw Error('module not allowed: '+relative);
   content=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022,jsx:ts.JsxEmit.React}}).outputText;
   content=content.replace(/from\s+["']([^"']+)["']/g,(_,specifier)=>{
    let target;
    if(specifier==='react')target='/react-bridge.js';
    else if(specifier==='react-dom')target='/react-dom-bridge.js';
    else if(specifier==='next/navigation')target='/navigation.js';
    else if(specifier==='next/link')target='/link.js';
    else if(specifier.startsWith('@/'))target='/module/'+specifier.slice(2);
    else if(specifier.startsWith('.'))target='/module/'+path.relative(root,path.resolve(path.dirname(filename),specifier));
    else throw Error('unmapped '+specifier);
    if(stubs[target+'.tsx'])target+='.tsx';
    return `from ${JSON.stringify(target)}`;
   });
  } else {res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});res.end(content);
 }catch(error){res.writeHead(500);res.end(String(error));}
});
server.listen(3107,'127.0.0.1',()=>process.stdout.write('Synthetic session tests at http://127.0.0.1:3107\n'));
