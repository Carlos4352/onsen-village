import type { GameCommand, GameCommandBus, HudViewModel } from '../../ports/types';

export type InputMode = HudViewModel['mode'];
export type WorldPoint = Readonly<{ x: number; z: number; i: number; j: number; target?: 'spring' | 'pool' | 'terrain' | 'guest' | 'prop'; poolId?: string; springId?: string }>;
export interface InputAdapter { attach(canvas: HTMLCanvasElement, bus: GameCommandBus): () => void; setMode(mode: InputMode): void; }
export type InputAdapterOptions = Readonly<{
  /** Renderer can provide a ground hit in world metres; without it the adapter emits normalized screen coordinates. */
  worldFromScreen?: (clientX: number, clientY: number, canvas: HTMLCanvasElement) => WorldPoint | undefined;
  getContext?: () => Readonly<{ poolId?: string; springId?: string; bucketId?: string }>;
}>;

/** Keyboard, pointer lock, tool actions and polygon drawing adapter. */
export function createInputAdapter(options: InputAdapterOptions = {}): InputAdapter {
  let mode: InputMode = 'firstPerson';
  let canvasRef: HTMLCanvasElement | undefined;
  let busRef: GameCommandBus | undefined;
  let tool = 'dig';
  let held = new Set<string>();
  let drawing: { x: number; z: number }[] = [];
  let lastPoint: WorldPoint | undefined;
  let lastActionAt = -1000;
  let actionTimer = 0;
  let actionStartedAt = 0;
  let lookDragging = false;
  const context = () => options.getContext?.() ?? {};
  const dispatch = (command: GameCommand) => { void busRef?.dispatch(command).then(r => { if (!r.ok) canvasRef?.dispatchEvent(new CustomEvent('onsen:inputerror', { detail: r.error })); }).catch(() => canvasRef?.dispatchEvent(new CustomEvent('onsen:inputerror', { detail: '操作失败' }))); };
  const emit = (type: string, detail: Record<string, unknown> = {}) => canvasRef?.dispatchEvent(new CustomEvent(`onsen:${type}`, { detail }));
  const setMode = (next: InputMode) => { mode = next; drawing = []; if(next!=='firstPerson'&&document.pointerLockElement===canvasRef)void document.exitPointerLock(); emit('preview',{vertices:[]}); emit('mode', { mode }); };
  const pointAt = (e: MouseEvent): WorldPoint => options.worldFromScreen?.(e.clientX, e.clientY, canvasRef!) ?? { x: e.offsetX / Math.max(1, canvasRef!.clientWidth), z: e.offsetY / Math.max(1, canvasRef!.clientHeight), i: Math.floor(e.offsetX / 48), j: Math.floor(e.offsetY / 48) };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat && ['v','tab','escape','f','e'].includes(e.key.toLowerCase())) return;
    const key = e.key.toLowerCase();
    if (key === 'v') { e.preventDefault(); setMode(mode === 'build' ? 'firstPerson' : 'build'); dispatch({ type: 'SetMode', mode }); return; }
    if (key === 'tab') { e.preventDefault(); setMode(mode === 'ledger' ? 'firstPerson' : 'ledger'); dispatch({ type: 'SetMode', mode }); return; }
    if (key === 'escape') { if (drawing.length) { drawing=[]; emit('preview', { vertices: [] }); } if (mode === 'ledger') { setMode('firstPerson'); dispatch({ type:'SetMode', mode:'firstPerson' }); window.dispatchEvent(new CustomEvent('onsen:mode',{detail:{mode:'firstPerson'}})); } if (document.pointerLockElement) void document.exitPointerLock(); return; }
    if (key === 'z' && e.ctrlKey) { if(mode==='build'&&drawing.length){drawing.pop();emit('preview',{vertices:[...drawing]});}else emit('undo'); return; }
    if (/^[1-4]$/.test(key)) { tool = ({'1':'dig','2':'bucket','3':'brush','4':'interact'} as Record<string,string>)[key]; emit('tool', { tool }); return; }
    if (key === 'f' || key === 'e') { emit('interact', { point: lastPoint }); return; }
    if (['w','a','s','d','shift',' '].includes(key)) { held.add(key); emit('movement', { keys: [...held] }); if (key === ' ' && !e.repeat) emit('pause'); }
  };
  const onKeyUp = (e: KeyboardEvent) => { held.delete(e.key.toLowerCase()); emit('movement', { keys: [...held] }); };
  const onMouseMove = (e: MouseEvent) => { const rightHeld=Boolean(e.buttons&2); if(lookDragging&&!rightHeld&&document.pointerLockElement!==canvasRef)lookDragging=false; if (document.pointerLockElement === canvasRef || (mode==='firstPerson'&&(rightHeld||lookDragging))) emit('look', { dx: e.movementX, dy: e.movementY }); lastPoint = pointAt(e); emit('hover', { point: lastPoint }); };
  const performAction = () => {
    if (mode !== 'firstPerson' || !lastPoint) return;
    const now = performance.now(); if (now - lastActionAt < 300) return; lastActionAt = now;
    const c = context();
    if (tool === 'dig') dispatch({ type:'Dig', tile:{i:lastPoint.i,j:lastPoint.j}, depthM:0.25 });
    else if (tool === 'bucket' && c.bucketId && c.springId && (lastPoint.springId || lastPoint.target==='spring')) dispatch({ type:'FillBucket', sourceId:lastPoint.springId??c.springId, bucketId:c.bucketId, maxL:20 });
    else if (tool === 'bucket' && c.bucketId && (lastPoint.poolId || (lastPoint.target==='pool' && c.poolId))) dispatch({ type:'Pour', bucketId:c.bucketId, poolId:lastPoint.poolId??c.poolId!, amountL:20 });
    else if (tool === 'brush' && (lastPoint.poolId || c.poolId)) dispatch({ type:'Clean', poolId:lastPoint.poolId??c.poolId!, load:3 });
    emit('action', { tool, point:lastPoint });
  };
  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 2) { if(mode==='build'){if(drawing.length){drawing=[];emit('preview',{vertices:[]});}return;} if(mode==='firstPerson'){lookDragging=true;if(document.pointerLockElement===canvasRef)void document.exitPointerLock();} return; }
    if (e.button !== 0) return;
    if (mode === 'build') { const p = pointAt(e); drawing.push({ x:p.x, z:p.z }); emit('preview', { vertices: [...drawing], point:p }); return; }
    if (mode !== 'firstPerson') return;
    if (!document.pointerLockElement && e.detail === 1) { void canvasRef?.requestPointerLock(); }
    lastPoint = pointAt(e); actionStartedAt=performance.now(); emit('actionstart', { tool, point:lastPoint });
    performAction(); actionTimer=window.setInterval(performAction, 380);
  };
  const onMouseUp = (e: MouseEvent) => {
    if(e.button===2){lookDragging=false;return;}
    if (actionTimer) clearInterval(actionTimer); actionTimer=0;
    if (mode !== 'firstPerson' || !lastPoint) return;
    if (performance.now()-actionStartedAt<300) performAction();
    emit('actionend', { tool, point:lastPoint });
  };
  const onDoubleClick = () => {
    if (mode !== 'build' || drawing.length < 3) return;
    // Browsers emit two click pairs for a double-click; the last sampled corner is often duplicated.
    const clean = [...drawing];
    if (clean.length > 3) { const a=clean[clean.length-1], b=clean[clean.length-2]; if(Math.hypot(a.x-b.x,a.z-b.z)<0.25) clean.pop(); }
    if (clean.length < 3) { emit('inputerror',{error:'至少需要三个不同的池岸点。'}); drawing=[]; emit('preview',{vertices:[]}); return; }
    dispatch({ type:'CreatePool', vertices:clean }); drawing=[]; emit('preview', { vertices:[] });
  };
  const onContext = (e: MouseEvent) => e.preventDefault();
  const onClick = (e: MouseEvent) => { if (mode === 'build' && e.detail >= 2) onDoubleClick(); };
  const onExternalMode = (e: Event) => { const next=(e as CustomEvent<{mode?:InputMode}>).detail?.mode; if(next==='firstPerson'||next==='build'||next==='ledger')setMode(next); };
  const onExternalTool = (e: Event) => { const next=(e as CustomEvent<{tool?:string}>).detail?.tool; if(next==='dig'||next==='bucket'||next==='brush'||next==='interact'){tool=next;emit('tool',{tool});} };
  const onBlur = () => { held.clear();lookDragging=false;emit('movement',{keys:[]});if(document.pointerLockElement===canvasRef)void document.exitPointerLock(); };
  const onPointerLockError = () => emit('inputerror',{error:'鼠标锁不可用，可按住右键拖动视角。'});
  return { setMode, attach(canvas, bus) {
    canvasRef=canvas; busRef=bus; canvas.tabIndex=0; canvas.addEventListener('mousedown',onMouseDown); canvas.addEventListener('mouseup',onMouseUp); canvas.addEventListener('mousemove',onMouseMove); canvas.addEventListener('click',onClick); canvas.addEventListener('contextmenu',onContext); canvas.addEventListener('pointerlockerror',onPointerLockError); window.addEventListener('keydown',onKeyDown); window.addEventListener('keyup',onKeyUp); window.addEventListener('blur',onBlur); window.addEventListener('onsen:mode',onExternalMode); window.addEventListener('onsen:tool',onExternalTool);
    return () => { canvas.removeEventListener('mousedown',onMouseDown); canvas.removeEventListener('mouseup',onMouseUp); canvas.removeEventListener('mousemove',onMouseMove); canvas.removeEventListener('click',onClick); canvas.removeEventListener('contextmenu',onContext); canvas.removeEventListener('pointerlockerror',onPointerLockError); window.removeEventListener('keydown',onKeyDown); window.removeEventListener('keyup',onKeyUp); window.removeEventListener('blur',onBlur); window.removeEventListener('onsen:mode',onExternalMode); window.removeEventListener('onsen:tool',onExternalTool); held.clear(); if(actionTimer)clearInterval(actionTimer); actionTimer=0; if(document.pointerLockElement===canvas)void document.exitPointerLock(); if(canvasRef===canvas){canvasRef=undefined;busRef=undefined;} };
  } };
}
