import { ACTIONS, ACTION_BY_ID } from './actions.js';
export { ACTIONS, ACTION_BY_ID } from './actions.js';
const STORAGE_KEY='corduroy.bindings.v1';
const clone = b => b ? b.type==='key'?{type:'key',codes:[...b.codes]}:{...b}:null;
function normalize(b) {
    if(typeof b==='string') b={type:'key',codes:[b]};
    if(b===null) return null;
    if(!b || typeof b!=='object') throw Error('Invalid binding');
    if(b.type==='key' && Array.isArray(b.codes) && b.codes.length>0 && b.codes.length<=3 && b.codes.every(c=>typeof c==='string'&&/^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|F([1-9]|1[0-2])|Space|Escape|Backquote|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Tab|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Numpad[A-Za-z0-9]+)$/.test(c))) return {type:'key',codes:[...new Set(b.codes)].sort()};
    if(b.type==='mouse'&&Number.isInteger(b.button)&&b.button>=0&&b.button<=4) return {type:'mouse',button:b.button};
    if(b.type==='wheel'&&(b.direction===1||b.direction===-1)) return {type:'wheel',direction:b.direction};
    throw Error('Invalid binding');
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const overlaps=(a,b)=>a.contexts.includes('global')||b.contexts.includes('global')||a.contexts.some(c=>b.contexts.includes(c));
function collides(a,b) { if(!a||!b||a.type!==b.type)return false; if(a.type==='key')return a.codes.every(c=>b.codes.includes(c))||b.codes.every(c=>a.codes.includes(c));return equal(a,b); }
export class BindingStore {
    constructor(storage) {this.storage=storage;this.listeners=new Set();this.reset(false);try {const data=JSON.parse(storage?.getItem(STORAGE_KEY));if(data?.version===1 && data.bindings && typeof data.bindings==='object')for(const a of ACTIONS){const slots=data.bindings[a.id];if(Array.isArray(slots)&&slots.length===2){try{this.bindings[a.id]=slots.map(normalize);}catch{/* invalid action stays default */}}}}catch{/* unavailable or corrupt storage */}}
    emit(){for(const fn of this.listeners)fn();}
    save(){try{this.storage?.setItem(STORAGE_KEY,JSON.stringify({version:1,bindings:this.bindings}));}catch{}this.emit();}
    reset(save=true){this.bindings=Object.fromEntries(ACTIONS.map(a=>[a.id,a.defaultKeys.map(normalize)]));if(save)this.save();}
    get(id){return (this.bindings[id]??[null,null]).map(clone);}
    conflicts(id,binding,slot=0){const a=ACTION_BY_ID[id];if(!a)return [];const b=normalize(binding);const found=[];for(const other of ACTIONS){if(!overlaps(a,other)||(a.family&&a.family===other.family))continue;this.bindings[other.id].forEach((v,i)=>{if(other.id===id&&i===slot)return;if(collides(b,v))found.push({actionId:other.id,slot:i,binding:clone(v)});});}return found;}
    set(id,slot,binding,{resolve='cancel'}={}){if(!ACTION_BY_ID[id]||![0,1].includes(slot))return {ok:false,conflicts:[],error:'Unknown action or slot'};let b;try{b=normalize(binding);}catch{return {ok:false,conflicts:[],error:'Invalid binding'};}const conflicts=this.conflicts(id,b,slot);if(conflicts.length&&resolve==='cancel')return {ok:false,conflicts};if(conflicts.length&&resolve==='swap'){if(conflicts.length!==1)return {ok:false,conflicts,error:'Swap requires one conflict'};const c=conflicts[0],old=this.bindings[id][slot];const blockers=this.conflicts(c.actionId,old,c.slot).filter(v=>!(v.actionId===id&&v.slot===slot));if(blockers.length)return {ok:false,conflicts:blockers,error:'Swap would create another conflict'};this.bindings[c.actionId][c.slot]=old;}else if(conflicts.length&&resolve==='replace'){for(const c of conflicts)this.bindings[c.actionId][c.slot]=null;}else if(conflicts.length)return {ok:false,conflicts,error:'Unknown conflict choice'};this.bindings[id][slot]=b;this.save();return {ok:true,conflicts};}
}
let storage;try{storage=globalThis.localStorage;}catch{}
const store=new BindingStore(storage);
let undoSnapshot=null;
export const snapshotBindings=()=>Object.fromEntries(ACTIONS.map(a=>[a.id,store.get(a.id)]));
export function restoreBindings(snapshot){try{const next=Object.fromEntries(ACTIONS.map(a=>{if(!Array.isArray(snapshot?.[a.id])||snapshot[a.id].length!==2)throw Error('Invalid snapshot');return [a.id,snapshot[a.id].map(normalize)];}));undoSnapshot=snapshotBindings();store.bindings=next;store.save();return true;}catch{return false;}}
export function undoBindings(){if(!undoSnapshot)return false;return restoreBindings(undoSnapshot);}
const listeners=new Set(), actionListeners=new Map(), flushListeners=new Set();
let lastDevice='keyboard', baseContext='ground', explicitContext=false;
let capture={active:false,phase:'idle',actionId:null,slot:null,binding:null};
const physical=new Set(), held=new Set(), blocked=new Set();
let captureCallback=null, initialized=false;
export function onChange(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
export function notifyBindings(){for(const fn of listeners)fn();}
store.listeners.add(()=>{flushHeld();notifyBindings();});
export function getBindings(id,device='keyboard',scheme='advanced'){return device==='gamepad'?[{type:'pad',label:ACTION_BY_ID[id]?.pad[scheme]??'—'},null]:store.get(id);}
export const findConflicts=(id,b,slot)=>store.conflicts(id,b,slot);
export function setBinding(id,slot,b,options){const before=snapshotBindings();const result=store.set(id,slot,b,options);if(result.ok)undoSnapshot=before;return result;}
export const clearBinding=(id,slot)=>setBinding(id,slot,null);
export function resetAction(id){if(!ACTION_BY_ID[id])return;undoSnapshot=snapshotBindings();store.bindings[id]=ACTION_BY_ID[id].defaultKeys.map(normalize);store.save();}
export function resetBindings(){undoSnapshot=snapshotBindings();store.reset();}
export const isCustomized=()=>ACTIONS.some(a=>!equal(store.bindings[a.id],a.defaultKeys.map(normalize)));
export const getPresetState=(scheme='advanced')=>({name:isCustomized()?'custom':scheme,base:scheme,custom:isCustomized()});
export function formatBinding(b){if(!b)return 'Unbound';if(typeof b==='string')b=normalize(b);if(b.type==='pad')return b.label;if(b.type==='mouse')return ['Left mouse','Middle mouse','Right mouse','Mouse 4','Mouse 5'][b.button];if(b.type==='wheel')return b.direction<0?'Wheel up':'Wheel down';return b.codes.map(c=>c.replace(/^Key|^Digit/,'').replace('Arrow','').replace('ShiftLeft','Left Shift').replace('ShiftRight','Right Shift').replace('Backquote','`')).join(' + ');}
export function bindingLabel(id,{device='auto',scheme='advanced'}={}){if(device==='auto')device=lastDevice;return getBindings(id,device,scheme).filter(Boolean).map(b=>formatBinding(b)).join(' / ')||'Unbound';}
export const getLastDevice=()=>lastDevice;
export function noteDevice(device){if(device!==lastDevice){lastDevice=device;notifyBindings();}}
export function setInputContext(context){if(context==='ground'||context==='air'){baseContext=context;explicitContext=true;}}
export function getInputContext(){if(capture.active||capture.phase==='release')return 'capture';if(globalThis.document?.querySelector?.('dialog[open]'))return 'menu';if(!explicitContext){const c=globalThis.SNOWFLOW?.character;if(c&&typeof c.grounded==='boolean')return c.grounded?'ground':'air';}return baseContext;}
export function onFlush(fn){flushListeners.add(fn);return ()=>flushListeners.delete(fn);}
export function flushHeld(){for(const c of physical)blocked.add(c);held.clear();for(const fn of flushListeners)fn();}
export const rawDown=code=>held.has(code);
export function actionHeld(id){const a=ACTION_BY_ID[id],context=getInputContext();if(!a||context==='capture'||context==='menu'||(!a.contexts.includes('global')&&!a.contexts.includes(context)))return false;return store.bindings[id].some(b=>b&&b.type==='key'&&b.codes.every(c=>held.has(c)));}
export function onAction(id,fn){let set=actionListeners.get(id);if(!set)actionListeners.set(id,set=new Set());set.add(fn);return ()=>set.delete(fn);}
function emitAction(id,event){for(const fn of actionListeners.get(id)??[])fn(event);}
export function getCapture(){return {...capture,binding:clone(capture.binding)};}
export function startCapture(id,slot,{onCaptured}={}){initBindings();if(!ACTION_BY_ID[id]||![0,1].includes(slot))return false;flushHeld();capture={active:true,phase:physical.size?'armed':'listening',actionId:id,slot,binding:null};captureCallback=onCaptured??null;notifyBindings();return true;}
export function cancelCapture(){flushHeld();capture={...capture,active:false,phase:physical.size?'release':'idle'};captureCallback=null;notifyBindings();}
function editable(target){return !!target?.closest?.('input,textarea,select,[contenteditable="true"]');}
function finishCapture(){const b=clone(capture.binding),callback=captureCallback;capture.active=false;capture.phase=physical.size?'release':'idle';flushHeld();notifyBindings();callback?.(b);}
function release(code){physical.delete(code);blocked.delete(code);held.delete(code);if(capture.phase==='armed'&&!physical.size){capture.phase='listening';notifyBindings();}if(capture.phase==='release'&&!physical.size){capture.phase='idle';notifyBindings();}}
export function initBindings(){if(initialized)return;initialized=true;window.addEventListener('keydown',e=>{
    physical.add(e.code);
    if(capture.active){e.preventDefault();e.stopImmediatePropagation();if(e.repeat||capture.phase==='armed')return;if(e.code==='Escape'){cancelCapture();return;}const codes=[...physical].filter(c=>!blocked.has(c));if(codes.length<=3){capture.binding=normalize({type:'key',codes});capture.phase='collecting';notifyBindings();}return;}
    if(capture.phase==='release'||blocked.has(e.code)||editable(e.target)||e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
    const context=getInputContext();if(context==='menu') {if(e.code==='Escape')return;}
    const before=new Set(ACTIONS.filter(a=>actionHeld(a.id)).map(a=>a.id));held.add(e.code);
    let matched=false;for(const a of ACTIONS){if(context==='menu'&&!a.contexts.includes('global'))continue;if(a.contexts.includes('global')||a.contexts.includes(context)){const yes=store.bindings[a.id].some(b=>b?.type==='key'&&b.codes.every(c=>held.has(c)));if(yes){matched=true;if(!before.has(a.id))emitAction(a.id,e);}}}
    if(matched){noteDevice('keyboard');e.preventDefault();}
},true);
window.addEventListener('keyup',e=>{const collecting=capture.active&&capture.phase==='collecting';release(e.code);if(collecting)finishCapture(); },true);
window.addEventListener('mousedown',e=>{physical.add('Mouse'+e.button);if(capture.active){e.preventDefault();e.stopImmediatePropagation();if(capture.phase==='armed')return;capture.binding={type:'mouse',button:e.button};capture.phase='collecting';notifyBindings();}},true);
window.addEventListener('mouseup',e=>{const collecting=capture.active&&capture.phase==='collecting'&&capture.binding?.type==='mouse';release('Mouse'+e.button);if(collecting)finishCapture();},true);
window.addEventListener('wheel',e=>{if(!capture.active||capture.phase==='armed')return;e.preventDefault();e.stopImmediatePropagation();capture.binding={type:'wheel',direction:e.deltaY<0?-1:1};finishCapture();},{capture:true,passive:false});
window.addEventListener('blur',()=>{physical.clear();blocked.clear();flushHeld();if(capture.active)cancelCapture();});
}
export function mouseBindingMatches(id,button){return store.bindings[id]?.some(b=>b?.type==='mouse'&&b.button===button);}
export function wheelBindingMatches(id,direction){return store.bindings[id]?.some(b=>b?.type==='wheel'&&b.direction===direction);}
