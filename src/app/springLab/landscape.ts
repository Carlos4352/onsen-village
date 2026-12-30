import { variation } from '../../domain/tilemap';
import { FieldMap, type Point, at } from './geometry';

// Original vector field study for this standalone page. Motifs are placed
// once per island with stable landscape keys, independent of buried clues.
export const place = (p: Point, shape: string, size=1, angle=0) =>
  `<g transform="translate(${at(p)}) rotate(${angle}) scale(${size})">${shape}</g>`;
export const glyph = (name: string) => `<use href="#${name}"/>`;
const palette = [
  ['stone', '#e2dfce', '#acae99'], ['earth', '#b78c61', '#674731'],
  ['copper', '#ffe4a0', '#af6736'], ['cap', '#606e65', '#2d423d'],
  ['well', '#b7fff3', '#359d9b'], ['ocean', '#4bafb1', '#197d88'],
  ['fern', '#c6da68', '#618742'], ['shade', '#7eaf54', '#255c43'],
  ['shadowLeaf', '#457956', '#153f39'], ['grain', '#ffdf8e', '#d69946'],
];
function resources() {
  return `<defs>
    ${palette.map(([id,a,b]) => `<linearGradient id="${id}" x2=".27" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}
    <radialGradient id="lawn" cx=".51" cy=".45" r=".66">
      <stop stop-color="#c3d680"/><stop offset=".52" stop-color="#9fc66e"/>
      <stop offset=".82" stop-color="#76ad63"/><stop offset="1" stop-color="#4f8b5d"/>
    </radialGradient>
    <radialGradient id="canopy">
      <stop stop-color="#123d33" stop-opacity=".35"/><stop offset="1" stop-color="#123d33" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="pool">
      <stop stop-color="#defdf0"/><stop offset=".62" stop-color="#66ddcc"/><stop offset="1" stop-color="#247e82"/>
    </radialGradient>
    <radialGradient id="glow"><stop stop-color="#fff5a1" stop-opacity=".9"/><stop offset="1" stop-color="#ffffd3" stop-opacity="0"/></radialGradient>
    <pattern id="sand" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
      <rect width="9" height="9" fill="#f4c869"/><path d="M1 0V9" stroke="#ad7332" stroke-width="2"/>
      <path d="M3 0V9" stroke="#ffe8a2" stroke-width="1.6"/>
    </pattern>
    <pattern id="foam" width="157" height="73" patternUnits="userSpaceOnUse">
      <path d="M8 10q7 3 16 0t12 0M102 47q13 3 23 0m4 0h3M34 59h5m2 0h12m29-46h5" fill="none" stroke="#d4ffef" opacity=".45" stroke-width="2" stroke-linecap="round"/>
    </pattern>
    <pattern id="mottling" width="114" height="95" patternUnits="userSpaceOnUse">
      <path fill="#576452" opacity=".2" d="M6 11l12 4 12-1-9 3-8-2zM75 59l10-2 6 2-7-.4zM26 72l21 3-10 .5z"/>
      <path d="M13 39l9 3 11-2m9 25 14-1 8 3m17-43 16 1" stroke="#fffaeb" opacity=".46" fill="none" stroke-width="1.6"/>
      <g fill="#485343" opacity=".21"><circle cx="10" cy="52" r="2"/><circle cx="17" cy="51" r="1"/><circle cx="84" cy="12" r="1.4"/><circle cx="69" cy="76" r="1"/></g>
    </pattern>
    <g id="tuft">
      <path fill="#436c38" opacity=".4" d="M-10 1Q-4-3 8 0L4 2-3 3Z"/>
      <path fill="currentColor" d="M-2 0q-3-5-9-8 6 0 10 5l-2-11q4 5 4 11Q4-9 11-9 6-6 4 0Z"/>
      <path d="M-1-8 0-3m5-2 3-2" stroke="#fff7ae" stroke-linecap="round" opacity=".6"/>
    </g>
    <g id="flower">
      <ellipse cy="3" rx="5" ry="3" fill="#42512d" opacity=".25"/>
      ${[0,72,144,216,288].map(a=>`<ellipse cy="-3" rx="2.1" ry="3" fill="currentColor" transform="rotate(${a})"/>`).join('')}
      <circle r="1.9" fill="#df923f"/>
    </g>
    <g id="leaf">
      <path d="M0 0C-12-13-12-24-2-39Q11-24 6-13Z" fill="currentColor"/>
      <path d="M0 0Q-3-9-2-39Q11-24 6-13Z" opacity=".18" fill="#153f33"/>
      <path d="M0 0Q-3-21-2-34" stroke="#dded9e" opacity=".5" fill="none"/>
    </g>
    <g id="bamboo">
      <path d="M0 0Q5-29 0-80Q-8-42 0 0" fill="currentColor"/>
      <path d="M0 0Q1-14 0-66" stroke="#e4e790" stroke-width=".9" opacity=".6"/>
    </g>
    <g id="boulder">
      <path d="M-42 3Q-41-22-15-20L20-21Q37-17 43 8Q40 28 8 29Q-29 32-42 3" fill="#3d5f43" opacity=".27"/>
      <path d="M-39-4Q-37-24-9-29L23-22Q44-5 36 12L10 21Q-8 27-30 14Z" fill="#566960"/>
      <path d="M-39-4Q-37-24-9-29L23-22 31-10 13 1-16 8Z" fill="#abb39b"/>
      <path d="M-39-4Q-37-24-9-29L23-22-9-22-24-17Z" fill="#dde1b5"/>
      <path d="M31-10 13 1 10 21 36 12Z" fill="#405a52"/>
      <path d="M-38-8Q-37-24-9-29Q-17-19-6-16Q-29-18-18-9Z" fill="#a1bb4d"/>
    </g>
    <g id="map-stone">
      <path d="M-40 18Q-30 1-18 1H27L43 18Q25 36-10 32Q-32 31-40 18" fill="#1f4a37" opacity=".32"/>
      <path d="M-38 12-28-14-14-24 10-27 29-12 36 16Q8 28-18 24Z" fill="#394e49" stroke="#31453c" stroke-width="2.5"/>
      <path d="M-38 12-28-14-14-24 10-27 29-12 13 2-20 8Z" fill="#91a696"/>
      <path d="M-28-14-14-24 10-27 21-18-4-11-22-7Z" fill="#bdc7ae"/>
      <path d="M-20 8 13 2 29-12 36 16 15 21 2 15-17 19Z" fill="#516c61"/>
      <path d="M5-26-10-7-3 4-13 23M-3 4 9 7 15 20" stroke="#fff1c3" stroke-width="4.5" fill="none" stroke-linejoin="round"/>
      <path d="M-36 7-28-14-14-24-14-19-9-15-24-12-25-3Z" fill="#a9c158"/>
    </g>
    <g id="vapour" fill="none" stroke="ivory" stroke-linecap="round">
      ${[-1,0,1].map((n,i)=>`<g transform="translate(${n*13} ${-29+Math.abs(n)*6})"><path class="steam" style="animation-delay:-${i*.75}s" d="M0 0C8-14-13-18 0-32" stroke-width="${i===1?5:3.7}"/></g>`).join('')}
    </g>
    <g id="shovel">
      <path d="M-7-52V8" stroke="#784526" stroke-width="7"/>
      <path d="M-8-52V8" stroke="#e8b96e" stroke-width="3"/>
      <path d="M-17-68Q-7-70 3-68L-3-56Q-7-51-12-56Z" fill="none" stroke="#72452b" stroke-width="5"/>
      <path d="M-18-69H4" stroke="#f6cf83" stroke-width="4" stroke-linecap="round"/>
      <path d="M-21 0Q-7-4 7 0L6 19-7 30-19 20Z" fill="#adbab7" stroke="#405652" stroke-width="2"/>
      <path d="M-7 0 5 1 4 17-7 27Z" fill="#68858a"/>
      <path d="M-20 15-8 26 5 15" stroke="#f1f5db" stroke-width="2.5" fill="none"/>
      <path d="M-7-6V7" stroke="#406362" stroke-width="6" stroke-linecap="round"/>
    </g>
  </defs>`;
}

function meadow(map: FieldMap) {
  const {width:w, height:h, grid} = map;
  const pick = (key: string) => variation(grid.seed, 'spring-meadow/'+key)/4294967296;
  const bunch = (count:number, f:(i:number)=>string) => Array.from({length:count},(_,i)=>f(i)).join('');
  const light = bunch(52, i => {
    const x = pick('x'+i)*w, y = pick('y'+i)*h;
    return `<ellipse cx="${x}" cy="${y}" rx="${45+pick('light'+i)*95}" ry="${8+pick('rim'+i)*32}" transform="rotate(-26 ${x} ${y})" fill="${i%3?'#fff9ad':'#557942'}" opacity="${.035+pick('opacity'+i)*.055}"/>`;
  });
  const lawn = bunch(Math.round(w*h/2300), i => {
    const x = pick('grassX'+i)*w, y = pick('grassY'+i)*h;
    const hue = ['#e9ee98','#83a546','#548c47','#e2ea7a'][i%4];
    const flowers = i%7===0 ? bunch(3,j=>place({x:pick('mx'+i+j)*28-10,y:pick('my'+i+j)*22-16},
      glyph('flower'),.6+pick('ms'+i+j)*.35,i*7)) : '';
    return `<g color="${hue}">${place({x,y},glyph('tuft'),.4+pick('size'+i)*.55,pick('angle'+i)*38-19)}</g>${flowers?`<g color="${i%2?'#fffad7':'#ffe078'}">${place({x,y},flowers)}</g>`:''}`;
  });
  return `<rect width="100%" height="100%" fill="url(#lawn)"/>${light}${lawn}`;
}

function margins(map: FieldMap) {
  const {width:w, height:h, grid} = map;
  const pick = (i:number, salt='') => variation(grid.seed, 'canopy/'+salt+'/'+i)/4294967296;
  const size = Math.min(w/900,h/700,1.5);
  const spots = [
    [0, .16, 1.75],[.05, .07, 1.15],[.135, .00, 1.55],[.24,-.03,1.13],
    [.03,.76,.84],[.04,.9,1.53],[.13,1,1.52],[.18,.945,.79],[.24,1,1.34],
    [.82,.00,1.52],[.9,.03,1.16],[.975,.11,1.34],[.99,.225,1.01],
    [1,.68,1.42],[.967,.86,1.72],[.91,.97,1.03],[.78,1,1.43],
  ];
  const group = (x:number,y:number,k:number, i:number) => {
    const pos = {x:w*x, y:h*y}, leaf = i%5===1 ? 'bamboo' : 'leaf';
    const leaves = Array.from({length:22}, (_,j) => {
      const r = pick(100*i+j,'r'), offset = Math.cos(j*2.39)*18;
      const color = j<10 ? '#21523e' : j<16 ? '#48824a' : j<19 ? '#74a446' : '#acc84e';
      return `<g color="${color}">${place({x:offset, y:Math.sin(j*2.39)*14},glyph(leaf),1.65+r*.8-j*.044,j*137+i*11)}</g>`;
    }).join('');
    const blossoms = i%4===1 ? Array.from({length:23},(_,j) => {
      const dist = pick(i*72+j,'p')*33;
      return `<g color="${j%3?'#ec9c88':'#ffdbc6'}">${place({x:dist*Math.cos(j*2.39),y:dist*Math.sin(j*2.39)},glyph('flower'),1.3+j*.028,j*55)}</g>`;
    }).join('') : '';
    return place(pos, `<ellipse rx="117" ry="103" fill="url(#canopy)"/>${leaves}${blossoms}`, k*size);
  };
  const stones = [[.085,.24,1.5],[.935,.29,1.22],[.12,.86,1.55],[.22,.97,1.15],[.88,.87,1.35]]
    .map(([x,y,k],i)=>place({x:w*x,y:h*y},glyph('boulder'),k*size,pick(i)*97-40)).join('');
  const tree = spots.map(([x,y,k],i)=>group(x,y,k,i)).join('');
  return `${stones}${tree}`;
}

// A relief print of the same terrain used for the creek's grade test.
// Combine parcels before drawing a terrace to avoid seams on level grass.
function hills(map: FieldMap, heights: readonly number[]) {
  const levels = [...new Set(heights)].filter(y=>y>0).sort((a,b)=>a-b);
  return levels.map(y=>{
    const cells = map.grid.cells.filter(q=>heights[q.id.i]>=y).map(q=>q.id.i);
    const d = map.region(cells,17);
    return `<path d="${d}" fill="#416d42" fill-opacity=".13" fill-rule="evenodd"
      stroke="#4e7744" stroke-opacity=".6" stroke-width="${7*map.unit}" transform="translate(0 ${2*map.unit})"/>
      <path d="${d}" fill="none" stroke="#dfe593" stroke-width="${3.5*map.unit}"/>`;
  }).join('');
}

export function landscape(map: FieldMap, heights: readonly number[]) {
  const grounds = meadow(map);
  if (!map.overview) return resources()+grounds+margins(map);
  const coast = map.region(map.grid.cells.map(q=>q.id.i), 7);
  return `${resources()}<rect width="100%" height="100%" fill="url(#ocean)"/>
    <rect width="100%" height="100%" fill="url(#foam)"/>
    <path d="${coast}" fill="none" stroke="#95e9d6" stroke-width="36" opacity=".52"/>
    <path d="${coast}" fill="#577164" stroke="#f5f4da" stroke-width="7" transform="translate(0 8)"/>
    <path d="${coast}" fill="#55755d" stroke="#846f4e" stroke-width="7" transform="translate(0 3)"/>
    <clipPath id="shore"><path d="${coast}"/></clipPath>
    <g clip-path="url(#shore)">${grounds}${hills(map,heights)}</g>`;
}
