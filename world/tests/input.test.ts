import assert from 'node:assert/strict';
import test from 'node:test';
import { PlayerInput } from '../src/input.ts';

// Minimal event targets exercise input lifecycle without pretending to be a
// browser rendering or physical-device test.
class Surface extends EventTarget {
  style = { touchAction: '', transform: '' };
  captures = new Set<number>();
  classList={add:(_name:string)=>{},remove:(_name:string)=>{}};
  focusCount = 0;
  closest() { return null; }
  focus() { this.focusCount++; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
  setPointerCapture(id: number) { this.captures.add(id); }
  hasPointerCapture(id: number) { return this.captures.has(id); }
  releasePointerCapture(id: number) { this.captures.delete(id); }
}

function pointer(target: Surface, type: string, id: number, x: number, y: number) {
  target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y }));
}

test('simultaneous move/look pointers remain independent and cancellation stops only its pointer', () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const oldElement = Object.getOwnPropertyDescriptor(globalThis, 'Element');
  const windowTarget = new EventTarget();
  const documentTarget = Object.assign(new EventTarget(), { hidden: false });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: windowTarget });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: documentTarget });
  Object.defineProperty(globalThis, 'Element', { configurable: true, value: Surface });
  const canvas = new Surface();
  const joystick = new Surface();
  const stick = new Surface();
  const input = new PlayerInput(canvas as unknown as HTMLCanvasElement, joystick as unknown as HTMLElement, stick as unknown as HTMLElement);
  let interruptions = 0;
  let jumps=0;input.onJump=()=>{jumps++;};
  input.onInterrupt = () => { interruptions++; };
  try {
    input.setEnabled(true);
    const space=(type:string,repeat=false)=>windowTarget.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{code:'Space',repeat}));
    space('keydown');space('keydown',true);space('keydown',true);assert.equal(jumps,1,'held Space auto-repeated jump');
    space('keyup');space('keydown');assert.equal(jumps,2);space('keyup');
    pointer(joystick, 'pointerdown', 1, 50, 10);
    assert.ok(input.getMove().forward > 0.99);
    pointer(canvas, 'pointerdown', 2, 150, 100);
    pointer(canvas, 'pointermove', 2, 210, 100);
    assert.ok(input.yaw < -0.3);
    assert.ok(input.getMove().forward > 0.99, 'looking stopped the walking finger');
    pointer(canvas, 'pointermove', 2, 210, -1000);
    assert.equal(input.pitch, -.75, 'touch drag cannot reach the skyline');
    pointer(canvas, 'pointermove', 2, 210, 1000);
    assert.equal(input.pitch, .85, 'downward drag exceeded its clamp');
    pointer(canvas, 'pointercancel', 2, 210, 100);
    assert.ok(input.getMove().forward > 0.99);
    assert.equal(canvas.captures.size, 0);
    pointer(joystick, 'pointerup', 1, 50, 10);
    assert.equal(input.getMove().forward, 0);
    assert.equal(joystick.captures.size, 0);

    pointer(joystick, 'pointerdown', 3, 80, 50);
    input.setRunning(true);
    windowTarget.dispatchEvent(new Event('blur'));
    assert.equal(interruptions, 1, 'lost focus did not interrupt physical inertia');
    assert.deepEqual(input.getMove(), { x: 0, forward: 0, run: false });
    assert.equal(joystick.captures.size, 0);

    windowTarget.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyW' }));
    assert.equal(input.getMove().forward, 1);
    input.setEnabled(false);
    space('keydown');assert.equal(jumps,2,'menu input queued a jump');
    input.setEnabled(true);
    assert.equal(input.getMove().forward, 0, 'opening a menu left a held key active');
    const up=new Surface(),down=new Surface();
    input.bindAltitude(up as unknown as HTMLElement,down as unknown as HTMLElement);
    pointer(joystick,'pointerdown',6,50,6);pointer(canvas,'pointerdown',7,140,90);
    pointer(down,'pointerdown',8,0,0);pointer(canvas,'pointermove',7,95,100);
    assert.equal(input.getMove().climb,-1);
    assert.equal(input.getMove().forward,1);
    pointer(up,'pointerdown',9,0,0);
    assert.equal(input.getMove().climb,0);
    pointer(down,'pointercancel',8,0,0);
    assert.equal(input.getMove().climb,1);
    windowTarget.dispatchEvent(new Event('blur'));
    assert.equal(up.captures.size+joystick.captures.size+canvas.captures.size,0);
    assert.equal(input.getMove().climb,0);
    space('keydown');assert.equal(input.getMove().climb,1);space('keyup');
    windowTarget.dispatchEvent(Object.assign(new Event('keydown',{cancelable:true}),{code:'KeyQ'}));
    assert.equal(input.getMove().climb,-1);
    input.setEnabled(false);input.setEnabled(true);
    assert.equal(input.getMove().climb,0);
    input.dispose();
    pointer(joystick, 'pointerdown', 5, 50, 10);
    assert.equal(input.getMove().forward, 0, 'disposed input retained event handlers');
  } finally {
    input.dispose();
    for (const [name, old] of [['window', oldWindow], ['document', oldDocument], ['Element', oldElement]] as const) {
      if (old) Object.defineProperty(globalThis, name, old);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
