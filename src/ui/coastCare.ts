import type {BrushContact} from '../application/coastBrush';
import type {CoastTool,CoastView} from '../domain/coast';
import type {CareOp,MaintenanceRules,MaintenanceView} from '../domain/coastMaintenance';

type Pool=CoastView['pools'][number];
export const careVerbs:Record<CareOp,string>={
  close:'谢客关水',drain:'开栓排水',pause:'暂停排水',enter:'沿梯下池',scrub:'辅助刷一笔',
  exit:'沿梯上岸',seal:'关栓开进水',open:'翻牌迎客',walkIn:'走进温泉'
};
export const dirtText=(d:number)=>String(Math.round(d*10)/10);
export function signText(m:MaintenanceView){
  if(m.plate==='red'&&m.stage==='closed')return '红牌 · 谢客';
  if(m.stage==='draining')return '排水中';
  if(m.stage==='paused')return '排水暂停';
  if(m.stage==='dry')return m.remaining?'待刷 '+m.remaining+' 片':'已刷净';
  if(m.stage==='filling')return '待翻牌';
  return {yellow:'黄牌 · 营业',red:'红牌 · 谢客',closed:'谢客',open:'营业中'}[m.plate];
}
export function careHelp(v:CoastView,p:Pool,paused:boolean):[string,string,string]{
  const m=p.maintenance!,rules=v.maintenance!;
  if(m.inside&&m.stage!=='dry'){
    const depth=Math.round(100*(p.surfaceY-p.baseY+.5));
    return ['04',p.volume?'泡汤中 · '+Number(m.temperature?.toFixed(1))+' ℃':'站在池底',
      (p.volume?'水深 '+depth+' 厘米。':'')+'沿平岸走出去，或按 E 回到梯旁，F 上岸。上岸后再调整水位。'];
  }
  switch(m.stage){
    case 'serving':{
      if(!v.open)return ['04','暂停迎客','菜单里恢复全岛迎客。单独换水可用 8 在梯前给本池谢客。'];
      if(m.full)return ['04','本批泡完再清池','预计积垢已达上限。等灵客泡完、沿路回站。'];
      if(m.plate==='yellow')return ['04','水线开始泛黄','本池还能接客。想提前换水，用 8 到梯前谢客。'];
      return ['04',m.round?'重新开张':'迎接灵客','每位出浴结一次账。想换水时，按 8 到梯口给本池谢客。'];
    }
    case 'closed':
      if(p.busy)return ['01','等灵客回站',paused?'空格恢复时间。灵客回站后才能排水。':'已入水的客人可以泡完，途中客人沿原路返回。'];
      return ['01',m.plate==='red'?'红牌池换水':'排掉旧水','可用 WASD 直接走进池里。换水时在梯前按 8、F 开栓，排空后再下池。'];
    case 'draining':
      return ['01',paused?'排水已暂停':'排水中 · '+p.volume+' 升',paused?'按空格继续排水。':
        '每步排 '+rules.drainLPerTick+' 升，约剩 '+Math.ceil(p.volume/rules.drainLPerTick)+' 步。排到 0 升才能走进池里。'];
    case 'paused':return ['01','排栓暂关','按 F 继续排水。'+(m.alternative?'只换部分水可按 Shift + F 重新开进水。':'红牌池需要彻底排空。')];
    case 'dry':{
      if(!m.inside)return m.remaining?['02','水已排空','直接走下池底，或按 F 从'+(p.entry==='steps'?'折叠检修梯':'木梯')+'下池。还有 '+m.remaining+' 片污迹。']:
        ['03','关上排栓','在梯前按 F 关栓、开进水，再按 3 拿木桶。'];
      if(!m.remaining)return ['03','池底已刷净','沿平岸走出去，或按 E 回梯旁再按 F 上岸。关上排栓才能补水。'];
      const last=m.patches.find(s=>s.layers)!;
      return ['02',m.remaining===1?'最后一片 · '+last.label:'刷净 '+m.remaining+' 片污迹',
        'R 对准，E 走近。按住左键横刷后松开，或按 F 辅助刷一笔。'+(m.doubleBrush?'双面刷每片一笔。':'每片要刷 '+rules.strokesPerPatch+' 笔。')];
    }
    case 'filling':{
      const line=v.supply?.lines.find(l=>l.pool===p.id);
      if(line?.running)return ['03',paused?'暂停送水':'管道补水 · '+Math.round(line.delivered)+' 升',
        (paused?'空格继续。':'')+'到 '+line.target+' 升会自动停泵。按 P 查看进水和配比，开门仍要亲手翻牌。'];
      if(!p.route)return ['03','接通车站','用 4 沿金点从站台铺到梯口。坡道可顺坡铺路。'];
      if(p.volume<p.minimum){
        if(v.supply?.active&&v.tech.reopened)return ['03',line?'开阀补水':'从泉眼引水',
          '按 P '+(line?'选择迎客线并开阀':'选泉拉管，查看报价并确认')+'。也可按 3 亲手送水，还差 '+Math.ceil(p.minimum-p.volume)+' 升。'];
        const trips=Math.ceil(Math.max(0,p.minimum-p.volume-v.bucket)/v.bucketCapacity);
        return ['03',m.round?'补水 · 还差 '+(p.minimum-p.volume)+' 升':'给新池注水',
          (v.bucket?'桶里有水，按 E 回池边，F 倒入。':'用 3 拿桶，E 走到泉眼，F 取水。')+
          (trips?'还要取 '+trips+' 桶。':'倒完就能翻牌。')];
      }
      return ['04',m.reason?'暂不能开门':'翻牌迎客',m.reason??'水量已到迎客线。用 8 走到梯前，按 F 翻牌开门。'];
    }
  }
}

export function careTip(p:Pool,rules:MaintenanceRules,tool:CoastTool,contact:BrushContact|undefined,error?:string){
  const m=p.maintenance!;
  if(tool!=='brush')return;
  if(m.inside&&!m.remaining)
    return {hint:'WASD 沿平岸走出　·　E 到梯旁　·　F 上岸',action:error?'':'F 沿梯上岸'};
  if(m.inside&&m.remaining){
    const s=m.patches.find(a=>a.id===contact?.id);
    return {hint:s&&!error?s.label+' · 剩 '+(m.doubleBrush?1:s.layers)+' 笔　/　左键拖刷 '+Math.round(rules.minStrokeM*100)+' 厘米，保持 '+rules.minStrokeS+' 秒':
      (contact?.error??(s?error:undefined)??'按 R 看下一片污迹，E 走到刷洗位置')+'　·　Shift + E 回梯旁',
      action:s&&!error?'F 辅助一笔':'Shift + F 提前上岸'};
  }
  const verb=m.stage==='paused'?'继续排水':careVerbs[m.next];
  const second=m.alternative?'　·　Shift + F '+careVerbs[m.alternative]:'';
  return {hint:(error??m.reason??'8 号清池刷　·　F '+verb)+second,
    action:error||m.reason?'':'F '+verb};
}
