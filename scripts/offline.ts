import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitId, offlinePage, packagedLauncher, squarePage } from './distribution.ts';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=join(root,'本地交付');
const page=await offlinePage(root,commitId(root));
const square=squarePage(page);
mkdirSync(dir,{recursive:true});
const ignore=join(dir,'.gitignore');
if(!existsSync(ignore))writeFileSync(ignore,'*\n',{flag:'wx'});
writeFileSync(join(dir,'海雾汤庭.html'),page);
writeFileSync(join(dir,'叠翠岛-方格版.html'),square);
// Keep existing file URLs intact for local saves. Each portable folder can
// also travel alone, with its own models and default edition.
const bundle=join(dir,'双岛试玩');
for(const [island,html] of [['潮见岛',page],['叠翠岛',square]]){
  mkdirSync(join(bundle,island),{recursive:true});
  writeFileSync(join(bundle,island,'index.html'),html);
}
writeFileSync(join(bundle,'index.html'),packagedLauncher(root,'folders'));
console.log('本地交付/双岛试玩/index.html 可选岛。原路径的两个单文件也已更新。');
