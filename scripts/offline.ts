import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitId, offlinePage } from './distribution.ts';
import { springLabPage } from './build-spring-lab.ts';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=join(root,'本地交付');
const page=await offlinePage(root,commitId(root));
const spring=await springLabPage();
mkdirSync(dir,{recursive:true});
const ignore=join(dir,'.gitignore');
if(!existsSync(ignore))writeFileSync(ignore,'*\n',{flag:'wx'});
writeFileSync(join(dir,'海雾汤庭.html'),page);
// Share the same simulation and assets across offline scenes.
for(const [preview,file] of [['workshop','池畔手作'],['heights','潮见岛高差试玩'],['maintenance','潮见岛清池换水'],['spring3d','探泉实地试玩']]){
  const scene=page.replace('</head>','<meta name="onsen-preview" content="'+preview+'" />\n  </head>');
  writeFileSync(join(dir,file+'.html'),scene);
}
writeFileSync(join(dir,'围岩探泉.html'),spring);
console.log('本地交付已生成海雾汤庭、潮见岛高差试玩、潮见岛清池换水、围岩探泉、探泉实地试玩和池畔手作。');
