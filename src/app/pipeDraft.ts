import type {CoastView} from '../domain/coast';
import {pipeQuote,tracePipe,type Pipe} from '../domain/supplyRoute';

/** Local preview. No money, work or water changes before confirming the quote. */
export class PipeDraft {
  path:number[]=[];
  private saved?:number[];
  message='';
  constructor(view:CoastView,readonly source:number,readonly pool:string){this.reset(view);}
  get plan():Pipe{return {source:this.source,pool:this.pool,path:this.path.slice()};}
  get drawing(){return !!this.saved;}
  quote(view:CoastView){return pipeQuote(view,view.supply!,this.plan);}
  reset(view:CoastView){
    this.saved=undefined;this.message='';
    const route=tracePipe(view,this.source,this.pool);
    this.path=route.length?route:[this.source];
    if(!route.length)this.message='没有通路，先架桥或回填路上的坑。';
  }
  start(view:CoastView,id:number){
    this.saved=this.path.slice();
    this.path=[this.source];
    this.drag(view,id);
  }
  drag(view:CoastView,id:number){
    if(!this.saved)return;
    const back=this.path.indexOf(id);
    if(back>=0){this.path.length=back+1;this.message='';return;}
    const last=this.path.at(-1)!;
    if(view.pools.find(p=>p.id===this.pool)?.shape.cells.some(t=>t.i===last))return;
    const path=tracePipe(view,this.source,this.pool,last,id,this.path);
    if(path.length>1){
      this.path.push(...path.slice(1));this.message='';
    }else this.message='这段不通，请避开坑地和崖壁。';
  }
  end(view:CoastView){
    this.saved=undefined;
    const rest=tracePipe(view,this.source,this.pool,this.path.at(-1),undefined,this.path);
    if(rest.length)this.path.push(...rest.slice(1));
    this.message=rest.length?'':'路线未接到池边，请重画。';
  }
  cancel(){
    if(this.saved)this.path=this.saved;
    this.saved=undefined;this.message='';
  }
}
