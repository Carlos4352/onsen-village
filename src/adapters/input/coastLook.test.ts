import {afterEach,expect,it,vi} from 'vitest';
import {CoastLook} from './coastLook';

afterEach(()=>vi.unstubAllGlobals());

// Separate browser state from notification delivery. In Chromium, two changes
// can be visible to synchronous input before either DOM event is delivered.
function setup(){
  const win=new EventTarget(),controller=new AbortController();
  const canvas={focus:vi.fn(),requestPointerLock:vi.fn()};
  const doc=Object.assign(new EventTarget(),{
    pointerLockElement:null as typeof canvas|null,
    exitPointerLock:vi.fn(()=>{doc.pointerLockElement=null;}),
  });
  vi.stubGlobal('window',win);vi.stubGlobal('document',doc);
  const state=vi.fn(),turn=vi.fn();
  const look=new CoastLook(canvas as unknown as HTMLCanvasElement,controller.signal,state,turn);
  look.setField(true);
  const notify=()=>doc.dispatchEvent(new Event('pointerlockchange'));
  const lock=()=>{doc.pointerLockElement=canvas;notify();};
  const key=(type:'keydown'|'keyup',code:string)=>win.dispatchEvent(Object.assign(new Event(type),{code}));
  const move=()=>doc.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:20,movementY:-30}));
  return {canvas,controller,doc,win,look,state,turn,notify,lock,key,move};
}

it('resumes once after rapid modifier toggles even when both native events arrive after release',()=>{
  const {look,canvas,doc,notify,key,lock,move,turn}=setup();
  expect(canvas.requestPointerLock).not.toHaveBeenCalled();
  look.enter();doc.pointerLockElement=canvas;
  key('keydown','AltLeft');key('keydown','MetaRight');
  expect(doc.exitPointerLock).toHaveBeenCalledTimes(1);
  notify();notify();
  key('keyup','AltLeft');move();
  expect(turn).not.toHaveBeenCalled();
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  key('keyup','MetaRight');
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
  lock();move();
  expect(turn).toHaveBeenCalledWith(20,-30);
});

it('leaves browser escape and focus loss in control of the player',()=>{
  const {look,canvas,doc,notify,win,state,key,lock,move,turn}=setup();
  look.enter();lock();
  doc.pointerLockElement=null;notify();move();
  key('keydown','AltRight');key('keyup','AltRight');
  expect(state).toHaveBeenLastCalledWith('ready');
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  look.enter();lock();
  win.dispatchEvent(new Event('blur'));notify();move();
  expect(turn).not.toHaveBeenCalled();
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
  expect(state).toHaveBeenLastCalledWith('ready');
});

it('does not capture behind a panel, on the map or after teardown',()=>{
  const {look,canvas,doc,notify,key,lock,controller}=setup();
  look.enter();lock();look.setPanel(true);notify();
  key('keydown','MetaLeft');key('keyup','MetaLeft');
  look.setField(false);look.setPanel(false);look.enter();
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  key('keydown','AltLeft');look.setField(true);look.enter();
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  key('keyup','AltLeft');lock();
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
  controller.abort();
  expect(doc.pointerLockElement).toBeNull();
  key('keydown','AltLeft');key('keyup','AltLeft');
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
});

it('allows bounded look when a webview blocks pointer lock',()=>{
  const {look,canvas,state,key}=setup();
  canvas.requestPointerLock.mockImplementation(()=>{throw new Error('denied');});
  look.enter();
  expect(state).toHaveBeenLastCalledWith('bounded');
  expect(look.looking).toBe(true);
  key('keydown','AltRight');
  expect(look.looking).toBe(false);
  key('keyup','AltRight');
  expect(look.looking).toBe(true);
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
});
