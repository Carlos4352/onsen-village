import * as T from 'three/webgpu';
import type {RodSignal} from '../../../domain/springDiscovery/field';
import {Shapes,shift} from './shapes';

const brass=0xe39a49,light=0xffdb83,jade=0x1c7774;
const spread=.179,length=.369;

// Same navy sleeves and clay cuffs as coastAttendant. The wrists stay still
// while the two brass feelers turn in their bearings.
function grip(s:Shapes,p:T.Vector3,side:number){
  const pos=(x:number,y:number,z:number)=>shift(p,x*side,y,z);
  s.bar(pos(.105,-.25,.16),pos(.041,-.14,.054),.076,0x294358,.063);
  s.bar(pos(.05,-.154,.068),pos(.029,-.126,.042),.068,0xce6336,.067);
  s.bar(pos(0,-.168,0),p,.024,0x80422c);
  for(const y of [-.142,-.046,-.013])s.bar(pos(0,y-.01,0),pos(0,y,0),.028,brass);
  s.bar(pos(.019,-.139,.019),pos(.002,-.063,-.004),.051,0xeab078,.049);
  for(let n=0;n<3;n++){
    s.bar(pos(-.03,-.127+n*.022,-.017),pos(-.024,-.118+n*.022,.03),.016,0xe5a168);
  }
  s.bar(pos(.022,-.085,.027),pos(-.02,-.073,.036),.021,0xf2b980);
  s.stack(p,[[-.034,.026,brass],[-.011,.032,jade],[-.003,.035,brass],[.008,.03,light]],12);
}

function feeler(){
  const s=new Shapes();
  const tip=(d:number)=>new T.Vector3(0,.011,-d);
  s.bar(tip(0),tip(length),.011,brass,.008);
  for(const d of [0,.095,.295,.344])s.bar(tip(d),tip(d+.013),.015,light);
  s.bar(tip(.033),tip(.092),.013,jade);
  s.bar(tip(.306),tip(.342),.015,jade);
  s.bar(tip(.354),tip(length+.006),.02,light,.004);
  s.stack(tip(0),[[0,.024,brass],[.013,.02,light],[.024,.011,jade]],8);
  return s;
}

export class Rod {
  readonly hand=new T.Group();
  private readonly arms:T.Mesh[]=[];
  private previous=0;
  constructor(material:T.Material){
    this.hand.visible=false;
    const hands=new Shapes();
    for(const side of [-1,1]){
      const pivot=new T.Vector3(side*spread,-.138,-.481);
      grip(hands,pivot,side);
      const arm=feeler().mesh(material);
      arm.position.copy(pivot);
      this.arms.push(arm);this.hand.add(arm);
    }
    hands.attach(this.hand,material);
  }

  tick(time:number,signal:RodSignal|undefined,reduced:boolean){
    const dt=Math.max(0,time-this.previous);
    const immediate=!this.hand.visible||reduced||signal?.locked;
    this.hand.visible=!!signal;
    this.previous=time;
    if(!signal)return;
    const turn=signal.locked?0:-T.MathUtils.clamp(signal.bearing,-.93,.93);
    const close=signal.locked?Math.asin((spread-.011)/length):-.24+signal.strength*.58;
    this.arms.forEach((arm,i)=>{
      const yaw=turn+(i?close:-close);
      arm.rotation.y=immediate?yaw:T.MathUtils.damp(arm.rotation.y,yaw,17,dt);
    });
  }
}
