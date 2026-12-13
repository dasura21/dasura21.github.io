export interface MoveInput { x: number; forward: number; run: boolean; climb?: number }

/** A unit-length input prevents diagonal or joystick movement from running faster. */
export function normalizeMove(x: number, forward: number): { x: number; forward: number } {
  const length = Math.hypot(x, forward);
  return length > 1 ? { x: x / length, forward: forward / length } : { x, forward };
}

export function movementVector(x: number, forward: number, yaw: number, speed: number) {
  const move = normalizeMove(x, forward);
  return {
    x: (move.x * Math.cos(yaw) - move.forward * Math.sin(yaw)) * speed,
    z: (-move.x * Math.sin(yaw) - move.forward * Math.cos(yaw)) * speed,
  };
}

const heightKeys=new Set(['KeyQ','PageDown','PageUp']);
const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight','Space']);

export class PlayerInput {
  /** Menus, lost focus and hidden tabs stop inertia as well as held input. */
  onInterrupt?: () => void;
  onJump?: () => void;
  yaw = -0.4;
  pitch = 0.12;
  private enabled = false;
  private keys = new Set<string>();
  private airborne=false;
  private readonly heightPointers=new Map<number,{button:HTMLElement;sign:number}>();
  private movement = { x: 0, forward: 0 };
  private run = false;
  private sensitivity = 1;
  private readonly pedals=new Map<number,{button:HTMLElement;sign:number}>();
  get looking(){return this.lookPointer!==null;}
  private movePointer: number | null = null;
  private lookPointer: number | null = null;
  private lastLook = { x: 0, y: 0 };
  private abort = new AbortController();
  private canvas: HTMLCanvasElement;
  private joystick: HTMLElement;
  private stick: HTMLElement;

  constructor(canvas: HTMLCanvasElement, joystick: HTMLElement, stick: HTMLElement) {
    this.canvas = canvas;
    this.joystick = joystick;
    this.stick = stick;
    const options = { signal: this.abort.signal };
    canvas.style.touchAction = 'none';
    joystick.style.touchAction = 'none';
    window.addEventListener('keydown', this.onKeyDown, options);
    window.addEventListener('keyup', this.onKeyUp, options);
    window.addEventListener('blur', this.clear, options);
    document.addEventListener('visibilitychange', this.onVisibility, options);
    joystick.addEventListener('pointerdown', this.startMove, options);
    joystick.addEventListener('pointermove', this.moveStick, options);
    joystick.addEventListener('pointerup', this.endMove, options);
    joystick.addEventListener('pointercancel', this.endMove, options);
    joystick.addEventListener('lostpointercapture', this.endMove, options);
    canvas.addEventListener('pointerdown', this.startLook, options);
    canvas.addEventListener('pointermove', this.moveLook, options);
    canvas.addEventListener('pointerup', this.endLook, options);
    canvas.addEventListener('pointercancel', this.endLook, options);
    canvas.addEventListener('lostpointercapture', this.endLook, options);
    canvas.addEventListener('contextmenu', this.contextMenu, options);
  }

  /** A third, independent touch can control height while steering and looking. */
  bindAltitude(up:HTMLElement,down:HTMLElement){
    this.airborne=true;
    const options={signal:this.abort.signal};
    for(const button of [up,down]){
      button.style.touchAction='none';
      button.addEventListener('pointerdown',event=>{
        if(!this.enabled||event.button!==0)return;
        event.preventDefault();
        this.canvas.focus({preventScroll:true});
        this.heightPointers.set(event.pointerId,{button,sign:button===up?1:-1});
        button.setPointerCapture(event.pointerId);
        button.classList.add('held');
      },options);
      const end=(event:PointerEvent)=>this.releaseAltitude(event.pointerId);
      button.addEventListener('pointerup',end,options);
      button.addEventListener('pointercancel',end,options);
      button.addEventListener('lostpointercapture',end,options);
      button.addEventListener('contextmenu',this.contextMenu,options);
    }
  }
  private releaseAltitude(pointerId:number){
    const capture=this.heightPointers.get(pointerId);
    if(!capture)return;
    this.heightPointers.delete(pointerId);
    const button=capture.button;
    if(button.hasPointerCapture(pointerId))button.releasePointerCapture(pointerId);
    for(const remaining of this.heightPointers.values())if(remaining.button===button)return;
    button.classList.remove('held');
  }

  /** Throttle stays independent of the steering thumb. Keyboard steering
   * also keeps its full range while the accelerator is held. */
  bindPedals(go:HTMLElement,reverse:HTMLElement,brake:HTMLElement){
    const options={signal:this.abort.signal};
    for(const [i,button] of [go,reverse,brake].entries()){
      button.addEventListener('pointerdown',e=>{
        if(!this.enabled||e.button!==0)return;
        e.preventDefault();this.canvas.focus({preventScroll:true});
        this.pedals.set(e.pointerId,{button,sign:[1,-1,0][i]});
        button.setPointerCapture(e.pointerId);button.classList.add('held');
      },options);
      const done=(e:PointerEvent)=>this.liftPedal(e.pointerId);
      for(const event of ['pointercancel','pointerup','lostpointercapture'] as const)button.addEventListener(event,done,options);
      button.addEventListener('contextmenu',this.contextMenu,options);
    }
  }
  private liftPedal(id:number){
    const pedal=this.pedals.get(id);if(!pedal)return;
    this.pedals.delete(id);
    if(pedal.button.hasPointerCapture(id))pedal.button.releasePointerCapture(id);
    for(const p of this.pedals.values())if(p.button===pedal.button)return;
    pedal.button.classList.remove('held');
  }
  getDrive(){
    const k=this.keys;
    const arrow=(a:string,b:string)=>Number(k.has(a)||k.has(b));
    const steer=this.movement.x+arrow('KeyD','ArrowRight')-arrow('KeyA','ArrowLeft');
    let power=arrow('KeyW','ArrowUp')-arrow('KeyS','ArrowDown');
    let brake=k.has('Space');
    for(const p of this.pedals.values()){
      if(!p.sign)brake=true;else power+=p.sign;
    }
    return {steer,power,brake,boost:this.run||k.has('ShiftLeft')||k.has('ShiftRight')};
  }

  private editingTarget(target: EventTarget | null) {
    return target instanceof Element && Boolean(target.closest('input, textarea, select, button, a, [contenteditable="true"], [role="dialog"]'));
  }

  private onKeyDown = (event: KeyboardEvent) => {
    if (!this.enabled || this.editingTarget(event.target) || !(movementKeys.has(event.code)||this.airborne&&heightKeys.has(event.code))) return;
    event.preventDefault();
    if(event.code==='Space'&&!event.repeat&&!this.keys.has('Space'))this.onJump?.();
    this.keys.add(event.code);
  };
  private onKeyUp = (event: KeyboardEvent) => { this.keys.delete(event.code); };
  private onVisibility = () => { if (document.hidden) this.clear(); };
  private contextMenu = (event: Event) => { if (this.enabled) event.preventDefault(); };

  private startMove = (event: PointerEvent) => {
    if (!this.enabled || this.movePointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    event.stopPropagation();
    this.movePointer = event.pointerId;
    this.joystick.setPointerCapture(event.pointerId);
    this.applyStick(event);
  };
  private moveStick = (event: PointerEvent) => {
    if (event.pointerId !== this.movePointer) return;
    event.preventDefault();
    this.applyStick(event);
  };
  private applyStick(event: PointerEvent) {
    const rect = this.joystick.getBoundingClientRect();
    const radius = Math.max(1, Math.min(rect.width, rect.height) * 0.34);
    const dx = event.clientX - rect.left - rect.width / 2;
    const dy = event.clientY - rect.top - rect.height / 2;
    const length = Math.hypot(dx, dy);
    const scale = Math.min(1, radius / Math.max(1, length));
    this.stick.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    // A small dead zone avoids drifting from the centre of a finger pad.
    const amount = Math.max(0, Math.min(1, length / radius) - 0.12) / 0.88;
    this.movement = length > 0 ? { x: dx / length * amount, forward: -dy / length * amount } : { x: 0, forward: 0 };
  }
  private endMove = (event: PointerEvent) => {
    if (event.pointerId !== this.movePointer) return;
    this.movePointer = null;
    this.movement = { x: 0, forward: 0 };
    this.stick.style.transform = 'translate(0px, 0px)';
    if (this.joystick.hasPointerCapture(event.pointerId)) this.joystick.releasePointerCapture(event.pointerId);
  };
  private startLook = (event: PointerEvent) => {
    if (!this.enabled || this.lookPointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    // Focus the world so keyboard walking resumes after a UI button is used.
    this.canvas.focus({ preventScroll: true });
    this.lookPointer = event.pointerId;
    this.lastLook = { x: event.clientX, y: event.clientY };
    this.canvas.setPointerCapture(event.pointerId);
  };
  private moveLook = (event: PointerEvent) => {
    if (event.pointerId !== this.lookPointer) return;
    event.preventDefault();
    const sensitivity = (event.pointerType === 'touch' ? 0.006 : 0.004) * this.sensitivity;
    this.yaw -= (event.clientX - this.lastLook.x) * sensitivity;
    this.pitch = Math.min(this.airborne?1.36:.85, Math.max(this.airborne?-1.36:-.75, this.pitch + (event.clientY - this.lastLook.y) * sensitivity));
    this.lastLook = { x: event.clientX, y: event.clientY };
  };
  private endLook = (event: PointerEvent) => {
    if (event.pointerId !== this.lookPointer) return;
    this.lookPointer = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
  };

  clear = () => {
    this.onInterrupt?.();
    this.keys.clear();
    for(const id of this.pedals.keys())this.liftPedal(id);
    for(const id of this.heightPointers.keys())this.releaseAltitude(id);
    this.movement = { x: 0, forward: 0 };
    this.run = false;
    const move = this.movePointer;
    const look = this.lookPointer;
    this.movePointer = this.lookPointer = null;
    if (move !== null && this.joystick.hasPointerCapture(move)) this.joystick.releasePointerCapture(move);
    if (look !== null && this.canvas.hasPointerCapture(look)) this.canvas.releasePointerCapture(look);
    this.stick.style.transform = 'translate(0px, 0px)';
  };

  setEnabled(enabled: boolean) { this.enabled = enabled; if (!enabled) this.clear(); }
  setRunning(running: boolean) { this.run = this.enabled && running; }
  setSensitivity(value: number) { this.sensitivity = Math.min(2.5, Math.max(0.25, Number.isFinite(value) ? value : 1)); }
  resetView() { this.yaw = -0.4; this.pitch = 0.12; this.clear(); }
  getMove(): MoveInput {
    if (!this.enabled) return { x: 0, forward: 0, run: false };
    const x = this.movement.x + Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
    const forward = this.movement.forward + Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
    const move:MoveInput={ ...normalizeMove(x, forward), run: this.run || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') };
    if(this.airborne){
      let up=this.keys.has('Space')||this.keys.has('PageUp'),down=this.keys.has('KeyQ')||this.keys.has('PageDown');
      for(const {sign} of this.heightPointers.values()){
        if(sign>0)up=true;else down=true;
      }
      move.climb=Number(up)-Number(down);
    }
    return move;
  }
  dispose() { this.clear(); this.abort.abort(); }
}
