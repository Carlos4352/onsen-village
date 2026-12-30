/** Validate the actual exported bytes and render both GLBs under the same light. */
import {strict as assert} from 'node:assert';
import {writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import {artPage,closeArtBrowser,closeArtContext} from '../guard.mjs';
import {chromium} from 'playwright';
import {Vector3 as V} from 'three';
import {ids,source,output,evidence,read} from './trees-io.mjs';

const checks=[];
function inspect(id){
  const original=read(join(source,id+'.glb'));
  const {glb,attributes,index,attribute,block}=read(join(output,id+'.glb'));
  assert.deepEqual(glb.nodes,original.glb.nodes);
  assert(!glb.extensionsRequired&&glb.images.length===2);
  assert.equal(glb.meshes.length,1);
  assert.equal(glb.meshes[0].primitives.length,1);
  const p=attribute(attributes.POSITION),n=attribute(attributes.NORMAL);
  const t=attribute(attributes.TANGENT),uv=attribute(attributes.TEXCOORD_0);
  const stats=JSON.parse(readFileSync(join(evidence,id+'.json')));
  const size=stats.resolution;
  for(const [i,name] of ['base','normal'].entries()){
    const img=glb.images[i],png=block(img.bufferView);
    assert.equal(img.mimeType,'image/png');
    assert(png.equals(readFileSync(join(evidence,id+'-'+name+'.png'))));
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
  }
  assert.equal(glb.materials[0].normalTexture.index,1);
  assert.equal(glb.materials[0].pbrMetallicRoughness.baseColorTexture.index,0);
  assert([p,n,t,uv].every(a=>a.every(Number.isFinite)));
  assert(uv.every(v=>v>0&&v<1));
  assert.equal(p.length,n.length);
  assert.equal(t.length,uv.length*2);
  assert.equal(p.length*4,t.length*3);
  for(let i=0;i<p.length/3;i++){
    const N=new V().fromArray(n,i*3),T=new V().fromArray(t,i*4);
    assert(Math.abs(N.length()-1)<1e-5&&Math.abs(T.length()-1)<1e-5);
    assert(Math.abs(T.dot(N))<1e-5&&Math.abs(t[i*4+3])===1);
  }
  let overturned=0;
  for(let i=0;i<index.length;i+=3){
    const [a,b,c]=index.subarray(i,i+3);
    assert(Math.max(a,b,c)<p.length/3);
    const vec=(data,j)=>new V().fromArray(data,3*j);
    const A=vec(p,a),normal=vec(p,b).sub(A).cross(vec(p,c).sub(A));
    assert(normal.lengthSq()>1e-20);
    if(normal.dot(vec(n,a).add(vec(n,b)).add(vec(n,c)))<=0)overturned++;
    const det=(uv[b*2]-uv[a*2])*(uv[c*2+1]-uv[a*2+1])-(uv[c*2]-uv[a*2])*(uv[b*2+1]-uv[a*2+1]);
    assert(Math.abs(det)>1e-10&&[a,b,c].every(j=>t[4*j+3]===Math.sign(det)));
  }
  assert.equal(overturned,0,id+' 三角面法线指向错误');
  const srcFaces=original.index.length/3,lowFaces=index.length/3;
  assert(lowFaces<srcFaces&&lowFaces<1000);
  if(id==='C07')assert(lowFaces<540&&lowFaces+6*76<1000);
  const bounds=glb.accessors[attributes.POSITION],src=original.glb.accessors[original.attributes.POSITION];
  const envelopeDiff=['min','max'].map(k=>bounds[k].map((x,i)=>x-src[k][i]));
  const payload={id,label:glb.nodes[0].extras.label,srcFaces,lowFaces};
  checks.push({...payload,overturned,envelopeDiff,views:{}});
  return {...payload,high:readFileSync(join(source,id+'.glb')).toString('base64'),
    low:readFileSync(join(output,id+'.glb')).toString('base64')};
}

const args=process.argv.slice(2);
const models=(args.filter(a=>ids.includes(a)).length?args.filter(a=>ids.includes(a)):ids).map(inspect);
const entry=fileURLToPath(new URL('./trees-view.js',import.meta.url));
const js=buildSync({bundle:true,entryPoints:[entry],write:false,format:'iife',minify:true,logLevel:'error'}).outputFiles[0].text;
const html=join(evidence,'trees-proof.html');
writeFileSync(html,'<!doctype html><meta charset="utf-8"><script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,channel:process.env.CHROME_PATH?undefined:'chrome',
  headless:true,args:['--enable-unsafe-swiftshader']});
try {
  for(const gl of (args.includes('--preview')?[false]:[false,true])){
    const page=await artPage(browser);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{
      if(m.type()==='error')errors.push(m.text());
      if(m.type()==='warning')console.warn(m.text().slice(0,300));
    });
    await page.goto(pathToFileURL(html).href);
    const backend=await page.evaluate(flag=>window.setup(flag),gl);
    assert.equal(backend,gl?'webgl2':'webgpu');
    for(const [i,m] of models.entries()){
      const {metrics,image}=await page.evaluate(payload=>window.compare(payload),m);
      writeFileSync(join(evidence,m.id+'-'+backend+'.png'),Buffer.from(image,'base64'));
      checks[i].views[backend]=metrics;
      console.log(backend,m.id,'faces',m.lowFaces,'flips',checks[i].overturned,'IoU',metrics.map(v=>v.silhouetteIoU.toFixed(3)));
    }
    assert.deepEqual(errors,[]);
    await closeArtContext(page.context());
  }
  const report=args.includes('--preview')?'preview.json':'verification.json';
  writeFileSync(join(evidence,report),JSON.stringify({chrome:browser.version(),checks},null,2)+'\n');
}finally{await closeArtBrowser(browser);}
