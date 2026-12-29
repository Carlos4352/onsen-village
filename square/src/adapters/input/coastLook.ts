/** Native pointer lock belongs to the game canvas only. A browser escape or
 * loss of focus requires a fresh gesture. A deliberate UI release may resume. */
export type LookState='ready'|'locking'|'locked'|'free'|'bounded';
export class CoastLook {
  private field=false;
  private panel=false;
  private active=false;
  private requesting=false;
  private owned=false;
  private releasing=false;
  private bounded=false;
  private modifiers=new Set<string>();

  constructor(private canvas:HTMLCanvasElement,signal:AbortSignal,
    private report:(state:LookState)=>void,rotate:(dx:number,dy:number)=>void){
    const modifier=(code:string)=>/^(Alt|Meta|OS)(Left|Right)$/.test(code);
    window.addEventListener('keydown',event=>{
      if(!modifier(event.code)||event.repeat)return;
      this.modifiers.add(event.code);this.sync();
    },{signal,capture:true});
    window.addEventListener('keyup',event=>{
      if(this.modifiers.delete(event.code))this.sync();
    },{signal,capture:true});
    document.addEventListener('pointerlockchange',()=>{
      if(!this.locked){
        // Native state can change twice in a single frame. Both queued events
        // then see an unlocked document. Consume the release exactly once.
        if(!this.owned)return;
        if(!this.releasing)this.active=false;
        this.owned=false;this.releasing=false;
      }
      this.sync();
    },{signal});
    document.addEventListener('pointerlockerror',()=>this.failed(),{signal});
    document.addEventListener('mousemove',event=>{
      if(!this.looking||event.altKey||event.metaKey)return;
      if(!this.locked&&event.target!==this.canvas)return;
      if(event.movementX||event.movementY)rotate(event.movementX,event.movementY);
    },{signal});
    const suspend=()=>{
      this.modifiers.clear();this.active=false;this.bounded=false;this.sync();
    };
    window.addEventListener('blur',suspend,{signal});
    window.addEventListener('pagehide',suspend,{signal});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();},{signal});
    signal.addEventListener('abort',suspend,{once:true});
  }
  private get locked(){return document.pointerLockElement===this.canvas;}
  private get free(){return !this.field||this.panel||this.modifiers.size>0;}
  get looking(){return this.active&&!this.free&&!this.releasing&&(this.locked||this.bounded);}
  setField(field:boolean){
    this.field=field;
    if(!field)this.active=false;
    this.sync();
  }
  setPanel(open:boolean){this.panel=open;this.sync();}
  // Call from a trusted click or key. The first click must never use the tool.
  enter(){
    if(!this.field||this.panel||(this.active&&(this.locked||this.requesting)))return;
    this.canvas.focus({preventScroll:true});
    this.active=true;this.bounded=false;this.sync();
  }
  private failed(){
    if(!this.requesting||this.locked)return;
    this.requesting=false;
    // Sandboxed webviews may not grant native lock. Relative motion on the
    // canvas still works up to the window boundary, without holding a button.
    this.bounded=true;this.sync();
  }
  private sync(){
    // A modifier may be pressed before the lock notification is delivered.
    // Seeing the canvas here already confirms the outstanding request.
    if(this.locked){
      this.owned=true;this.requesting=false;this.bounded=false;
    }
    if(this.free||!this.active){
      if(this.locked&&!this.releasing){
        this.releasing=true;document.exitPointerLock();
      }
      this.report(this.free?'free':'ready');
      return;
    }
    if(this.releasing){this.report('locking');return;}
    if(this.locked){this.report('locked');return;}
    if(this.bounded||typeof this.canvas.requestPointerLock!=='function'){
      this.bounded=true;this.report('bounded');return;
    }
    this.report('locking');
    if(this.requesting)return;
    this.requesting=true;
    try{
      // Legacy implementations signal completion exclusively through DOM events.
      const pending=this.canvas.requestPointerLock();
      pending?.then(()=>{if(this.locked&&this.requesting)this.sync();},()=>this.failed());
    }catch{this.failed();}
  }
}
