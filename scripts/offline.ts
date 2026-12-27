import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitId, offlinePage } from './distribution.ts';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=join(root,'本地交付');
const page=await offlinePage(root,commitId(root));
mkdirSync(dir,{recursive:true});
const ignore=join(dir,'.gitignore');
if(!existsSync(ignore))writeFileSync(ignore,'*\n',{flag:'wx'});
writeFileSync(join(dir,'海雾汤庭.html'),page);
console.log('离线游戏已生成，本地交付/海雾汤庭.html');
