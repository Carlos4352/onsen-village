// Injected by Vite from the files shipped in public/assets/coast.
declare const __COAST_GLB_VERSIONS__: Readonly<Record<string, string>>;

export function coastModelUrl(id:string, root='./'){
  const file=id+'-lod1.glb';
  const version=__COAST_GLB_VERSIONS__[file];
  if(!version)throw Error('缺少海岛模型 '+id);
  return root+'assets/coast/'+file+'?v='+version;
}
