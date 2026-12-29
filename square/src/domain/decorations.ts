// Stable keys are persisted. Labels and assets can change independently.
export const decorations = {
  lamp: ['石灯','灯火'], lantern: ['纸灯','灯火'],
  bamboo: ['翠竹','植栽'], pine: ['海松','植栽'], hydrangea: ['绣球花','植栽'],
  rockery: ['苔石组','石景'], basin: ['手水钵','石景'],
  bench: ['木长凳','休憩'], parasol: ['朱伞','休憩'],
  fence: ['竹篱','围合'], banner: ['汤旗','围合'],
} as const;
export type DecorationId = keyof typeof decorations;
export const decorationIds = Object.keys(decorations) as DecorationId[];
export function isDecoration(id:unknown):id is DecorationId {
  return typeof id==='string' && Object.hasOwn(decorations,id);
}
