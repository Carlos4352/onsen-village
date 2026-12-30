import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
const vite=await createServer({root:fileURLToPath(new URL('../../',import.meta.url)),configFile:false,appType:'custom',logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}});
try{
  const {QuadGrid}=await vite.ssrLoadModule('/src/domain/quadGrid.ts');
  const {DualGrid}=await vite.ssrLoadModule('/src/domain/dualGrid.ts');
  const {quadQuality,dualQuality}=await vite.ssrLoadModule('/src/domain/quadQuality.ts');
  const {coastConfig}=await vite.ssrLoadModule('/src/content/load.ts');
  const total=Number(process.argv[2]??32);
  if(!Number.isSafeInteger(total)||total<1)throw Error('请输入要对比的地图数量，例如 100');
  const spread=process.argv[3]==='--spread';
  for(const stage of spread?['dual-v1']:['legacy','before-dual','dual-v1']){
    const quality=stage==='legacy'?undefined:'pole-aware-v1';
    let angles=0,cells=0,diamonds=0,six=0,five=0,poleAngles=0,poleCorners=0,maxAspect=0;
    let parcels=0,sides=0,bends=0,overDegree=0,maxBend=0,maxDepth=0,maxShore=0,reflexCentres=0,fourSided=0,dualDiamonds=0;
    let skipped=0;
    for(let i=0;i<total;i++){
      const seed=spread?(Math.imul(0x9e3779b1,i)+0xffffffff)>>>0:i;
      const g=new QuadGrid(seed,{...coastConfig.coast.grid,quality},undefined,stage==='before-dual'?'primal':undefined);
      if(stage==='dual-v1'&&!g.stats.dualIterations)skipped++;
      const m=quadQuality(g),dual=new DualGrid(g),d=dualQuality(dual.cells);
      cells+=m.cells;diamonds+=m.diamonds;six+=m.six;five+=m.five;
      angles+=m.meanAngleError*m.cells;maxAspect=Math.max(maxAspect,m.maxAspect);
      poleAngles+=m.poleError;poleCorners+=m.poleCorners;
      parcels+=dual.cells.length;sides+=d.sides;bends+=d.angleSum;overDegree+=d.overDegree;
      maxBend=Math.max(maxBend,d.maxBend);maxDepth=Math.max(maxDepth,d.maxDepth);
      maxShore=Math.max(maxShore,d.maxShore);reflexCentres+=d.reflexCentres;
      fourSided+=d.fourSided;dualDiamonds+=d.diamonds;
    }
    console.log(JSON.stringify({stage,seeds:total,spread,skipped,cells,meanAngleError:angles/cells,diamonds,diamondPercent:diamonds/cells*100,
      six,five,poleMeanError:poleCorners?poleAngles/poleCorners:null,maxAspect,
      dual:{parcels,fourSided,diamonds:dualDiamonds,sides,meanBend:bends/sides,overDegree,maxBend,maxDepthMm:maxDepth*1000,maxShore,reflexCentres}}));
  }
}finally{await vite.close();}
