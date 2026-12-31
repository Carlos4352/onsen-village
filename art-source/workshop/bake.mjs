import {mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {collect,extract} from './source.mjs'
import {retopo} from './retopo.mjs'
import {unwrap} from './atlas.mjs'
import {project} from './project.mjs'
import {pack} from './pack.mjs'

const root=fileURLToPath(new URL('../..',import.meta.url))
const output=join(root,'本地交付/手作烘焙')
const assets=join(root,'src/adapters/renderer/workshop/assets')
for(const dir of [output,assets])mkdirSync(dir,{recursive:true})
const parts=collect()
const mounts=Object.fromEntries(parts.map(({id,anchor})=>[id,{
  name:anchor.name||anchor.userData.action,
  matrix:anchor.matrix.toArray(),
}]))
writeFileSync(join(output,'mounts.json'),JSON.stringify(mounts,null,2))
const models=parts.map(part=>({...extract(part),charts:retopo(part)}))
console.log('UV px/m',await unwrap(models))
const samples=Number(process.argv[2]??2)
if (![1,2,3,4].includes(samples)) throw Error('每边采样必须是 1 到 4 的整数')
const maps=project(models,samples)
writeFileSync(join(output,'counts.json'),JSON.stringify(Object.fromEntries(models.map(m=>[m.id,m.stats])),null,2))
pack(models,maps,output,assets)
