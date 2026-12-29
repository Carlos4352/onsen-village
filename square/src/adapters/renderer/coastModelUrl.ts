// Web builds use content versions. The offline module includes the original GLBs as data URLs.
declare const __COAST_GLB_SOURCES__: Readonly<Record<string, string>>;

export function coastModelUrl(id:string, root='../'){
  const file=id+'-lod1.glb';
  const source=__COAST_GLB_SOURCES__[file];
  if(!source)throw Error('缺少海岛模型 '+id);
  return source.startsWith('data:')?source:root+'assets/coast/'+file+'?v='+source;
}
