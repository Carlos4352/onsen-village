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
// 复用同一份游戏，双击直达手作。显式的模式或试玩参数仍由入口优先处理。
const workshop=page.replace('</head>','<meta name="onsen-preview" content="workshop" />\n  </head>');
writeFileSync(join(dir,'池畔手作.html'),workshop);
console.log('已在本地交付目录生成海雾汤庭.html 和池畔手作.html。');
