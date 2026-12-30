import type { SpringAction, SpringView, RockView } from '../../domain/springDiscovery';
import { at, distance, edgePath, FieldMap, mix, type Point } from './geometry';
import { glyph, place } from './landscape';

export interface FieldOptions {
  filling: boolean;
  tracing: boolean;
  helping: boolean;
  recent?: SpringAction;
}

function target(id: number, type: SpringAction['type']|'strike', label: string, hit: string, extra = '') {
  return `<g role="button" tabindex="0" aria-label="${label}" data-action="${type}" data-id="${id}" class="spot">
    <path class="hit" d="${hit}"/>${extra}</g>`;
}

function stone(map: FieldMap, view: SpringView, first: boolean) {
  const p = map.site(view.hotStone);
  const r = Math.min(2, map.width/340, map.height/298, map.scale/90, (p.y-6)/124);
  const sign = `<g class="bob">
    <path d="M-49-118H49Q57-118 57-110V-87Q57-79 49-79H8L0-70-8-79H-49Q-57-79-57-87V-110Q-57-118-49-118" fill="#203e34" stroke="#f5df9c" stroke-width="1.8"/>
    <text y="-93" font-size="16" fill="#fff7d9" text-anchor="middle" font-weight="bold">热石 · 揭土</text>
  </g>`;
  const size = first ? r : Math.min(.88, map.radius(view.hotStone)/46);
  return `<g class="stone-marker" pointer-events="none">
    ${place(p,`<ellipse rx="85" ry="62" fill="url(#glow)"/><ellipse class="pulse" rx="52" ry="34" cy="4" fill="none" stroke="#fff4bf" stroke-width="2.5"/>
      ${glyph('map-stone')}${glyph('vapour')}${first ? sign : ''}`,size)}
  </g>`;
}

// A loose stone is a landmark, never a fourth clue. Keep it on the
// nearest clear rim, off the shared white seams and the lids themselves.
function rimStone(map: FieldMap, view: SpringView) {
  const exposed = new Set(view.rocks.map(r=>r.id));
  const origin = map.site(view.hotStone);
  const seams = view.rocks.flatMap(r=>r.edges.map(other => map.joint(r.id,other)));
  const size = Math.min(.67,map.unit*.57);
  let best: Point | undefined, lowest = Infinity;
  for (const rock of view.rocks) {
    const cell = map.cell(rock.id);
    cell.sides.forEach((neighbor,i)=>{
      if (!neighbor || exposed.has(neighbor.i)) return;
      const a = map.screen(cell.points[i]), b = map.screen(cell.points[(i+1)%cell.points.length]);
      const edge = mix(a,b,.5), q = map.site(neighbor.i);
      const p = mix(edge,q,Math.min(.72,44*size/distance(edge,q)));
      if (p.x<39*size || p.x>map.width-39*size || p.y<40*size || p.y>map.height-65) return;
      if (seams.some(s=>distance(p,s)<55*size)) return;
      if (view.rocks.some(r=>distance(map.site(r.id),p)<82*size)) return;
      const score = distance(p,origin)+(rock.edges.includes(neighbor.i)?map.width:0);
      if (score<lowest) { lowest = score; best = p; }
    });
  }
  return best ? place(best,glyph('map-stone'),size) : '';
}

function earth(map: FieldMap, view: SpringView) {
  if (!view.rocks.length) return '';
  const d = map.region(view.rocks.map(r => r.id));
  const amber = map.region(view.rocks.filter(r => r.warm).map(r => r.id),12);
  const u = map.unit;
  return `<defs>
    <clipPath id="mouth"><path d="${d}" clip-rule="evenodd"/></clipPath>
  </defs>
  <g fill="none" stroke-linejoin="round">
    <path d="${d}" stroke="#729e50" stroke-width="${13*u}"/>
    <path d="${d}" stroke="#b4cf63" stroke-width="${8*u}"/>
    <path d="${d}" stroke="#e1e18c" stroke-width="${4*u}"/>
  </g>
  <g clip-path="url(#mouth)">
    <rect width="100%" height="100%" fill="url(#stone)"/>
    <rect width="100%" height="100%" fill="url(#mottling)"/>
    ${amber ? `<path class="ochre" d="${amber}" fill-rule="evenodd" fill="url(#sand)" stroke="#8c5a2f" stroke-width="4"/>
      <path d="${amber}" stroke="#fff0ad" stroke-width="2" fill="none"/>` : ''}
    <g fill="none" stroke-linejoin="round">
      <path d="${d}" stroke="#544634" opacity=".2" stroke-width="${26*u}"/>
      <path d="${d}" stroke="#5d4837" stroke-width="${16*u}"/>
      <path d="${d}" stroke="url(#earth)" stroke-width="${13*u}"/>
      <path d="${d}" stroke="#cf9960" stroke-width="${10*u}" stroke-dasharray="1 11 3 14 2 4"/>
      <path d="${d}" stroke="#663c25" stroke-width="${4*u}"/>
    </g>
    ${grooves(map,view)}
  </g>`;
}

function grooves(map: FieldMap, view: SpringView) {
  const cuts = view.rocks.flatMap(rock => rock.grooves.map(other => {
    const p = map.site(rock.id), q = map.joint(rock.id,other);
    const from = rock.broken ? mix(p,q,.49) : p;
    return 'M'+at(from)+'L'+at(q);
  })).join('');
  const u = map.unit;
  const gap = view.rocks.filter(r=>r.broken).map(r=>place(map.site(r.id),
    `<path d="M-7 1-3-6M0 6 6-5" fill="none" stroke="#603f31" stroke-linecap="round" stroke-width="3"/>`,
    Math.min(u, Math.min(...r.grooves.map(n=>distance(map.site(r.id),map.joint(r.id,n))))/34))).join('');
  return `<g fill="none" stroke-linecap="round">
    <path d="${cuts}" stroke="#fff9d8" stroke-width="${16*u}"/>
    <path d="${cuts}" stroke="#475850" stroke-width="${12*u}"/>
    <path class="channel" d="${cuts}" stroke="#628584" stroke-width="${7*u}"/>
    <path d="${cuts}" stroke="#b5ccc2" stroke-width="${1.8*u}"/>
  </g>${gap}`;
}

function cap(map: FieldMap, rock: RockView, view: SpringView, tracing: boolean) {
  const p = map.site(rock.id);
  const size = Math.max(.55,Math.min(map.unit*1.21, map.radius(rock.id)/34));
  const secured = view.source===rock.id;
  const chosen = view.marked===rock.id || secured;
  const excluded = !secured && view.excluded.includes(rock.id);
  const pin = `<path d="M16-3 18-45" stroke="#613619" stroke-width="6" stroke-linecap="round"/>
    <path d="M15-6 17-44" stroke="#ffc278" stroke-width="2" stroke-linecap="round"/>
    <path d="M17-43Q30-48 41-39L37-33 40-25Q32-31 17-27Z" fill="#b2452c" stroke="#793723"/>
    <path d="M21-36 25-32 33-40" fill="none" stroke="#fff4ce" stroke-width="2.6"/>`;
  return place(p, `
    <circle r="29" cy="3" fill="#31413c" opacity=".46"/>
    <circle r="27" fill="url(#cap)" stroke="#223e39" stroke-width="2.4"/>
    <circle r="23.5" fill="none" stroke="url(#copper)" stroke-width="3.2"/>
    <circle r="20.5" fill="none" stroke="#303931" stroke-width="1.6"/>
    ${[0,90,180,270].map(a => `<path d="M-4-22V-27H4V-22Z" transform="rotate(${a})" fill="#f2cd84" stroke="#915830"/>`).join('')}
    <text y="8" font-weight="bold" font-family="serif" font-size="23" text-anchor="middle" fill="#fff3c6">${rock.cap}</text>
    ${secured && view.strokes && !tracing ? `<path d="M-21 10Q-1 21 21 10" stroke="#c8ede5" stroke-width="2" fill="none"/>`:''}
    ${chosen ? `<circle r="31" fill="none" stroke="${secured?'#11685f':'#bc4428'}" stroke-width="3"/>${pin}`:''}
    ${excluded ? `<path d="M-18-16 19 18M17-18-18 19" stroke="#fff0c7" stroke-width="8" stroke-linecap="round"/><path d="M-18-16 19 18M17-18-18 19" stroke="#a13c27" stroke-width="5" stroke-linecap="round"/>`:''}`, size);
}

function vent(map: FieldMap, id: number) {
  const size = Math.max(.52,Math.min(map.unit*1.15, map.radius(id)/28));
  return place(map.site(id), `<ellipse rx="19" ry="16" fill="#304b47" stroke="#fff2be" stroke-width="2"/>
    <ellipse rx="14" ry="10" cy="3" fill="url(#well)"/>
    <g fill="#b7f9e3" stroke="white" stroke-width="1.8">
      <circle class="bubble" r="5" cx="-5" cy="-6"/><circle class="bubble" style="animation-delay:-.7s" r="3" cx="5" cy="-10"/>
    </g>`,size);
}

function seams(map: FieldMap, view: SpringView) {
  return view.rocks.flatMap(rock => rock.edges.map(other => {
    const a = map.site(rock.id), p = map.joint(rock.id,other), b = map.site(other);
    const angle = Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
    const size = Math.max(.73,Math.min(map.unit,distance(p,a)/27,distance(p,b)/27));
    return place(p,`<g class="seam">
      <path d="M-7-18Q-2-22 2-18L4-8 3 11 2 18Q-1 21-7 18L-10 7-8-2Z" fill="#fffdf2" stroke="#4d6351" stroke-width="1.7"/>
      <path d="M-3-12V6M-4 8V13" fill="none" stroke="#ddd8c8" stroke-width="2"/>
      <g class="nudge">
        <path d="M6-8 14 0 6 8" fill="none" stroke="#315448" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M6-8 14 0 6 8" fill="none" stroke="#fffce2" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </g>`,size,angle);
  })).join('');
}

function targets(map: FieldMap, view: SpringView, options: FieldOptions) {
  if (options.tracing || view.stage === 'flowing') return '';
  if (options.filling) return view.rocks.map(r => target(r.id,'fill','放回这块草皮',map.tile(r.id))).join('');
  if (view.stage === 'opening') {
    const id = view.source!;
    return target(id,'strike','在已定眼的岩盖上下铲',map.tile(id));
  }
  if (view.stage === 'choose') return view.rocks.filter(r=>r.cap)
    .map(r => target(r.id,'mark','在'+r.cap+'盖插签',map.tile(r.id))).join('');
  const first = view.rocks.length===0;
  return view.frontier.map((id, index) => {
    // Extend the hit area into the revealed side without exposing any
    // additional underground geometry. The arrow and sod act as one button.
    const edges = view.rocks.filter(r => r.edges.includes(id)).map(r => {
      const p = map.joint(id,r.id);
      return `<circle cx="${p.x}" cy="${p.y}" r="${17*map.unit}" fill="transparent"/>`;
    }).join('');
    const pos = map.site(id);
    const stoneTarget = id===view.hotStone ?
      `<rect x="${pos.x-68*map.unit}" y="${pos.y-155*map.unit}" width="${136*map.unit}" height="${180*map.unit}" fill="transparent"/>` : '';
    const label = id===view.hotStone ? '从热石揭土' : '沿白岩揭土 '+(index+1);
    return target(id,'reveal',label,map.tile(id),edges+(first?stoneTarget:''));
  }).join('');
}

function impact(map: FieldMap, recent?: SpringAction) {
  if (!recent || !['reveal','open'].includes(recent.type)) return '';
  const soil = Array.from({length:8},(_,i) => `<g transform="rotate(${i*45})">
    <path class="chip" d="M-2-16-4-21 2-22 3-17Z" fill="${i%2?'#b4844d':'#fcdd91'}"/>
  </g>`).join('');
  return place(map.site(recent.id),`<g class="swing">${glyph('shovel')}</g>${soil}`,map.unit);
}

/** Short strokes follow the actual flow. Broken, offset highlights keep
 * the moving water distinct from the dashed pre-opening survey line. */
function ripples(path: readonly Point[], u: number) {
  return path.slice(1).map((b,i)=>{
    const a = path[i], len = distance(a,b);
    if (len<14*u) return '';
    const angle = Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
    const side = i%2===0 ? 1 : -1;
    const light = `<g fill="none" stroke="#edfff3" stroke-linecap="round" class="glint" style="animation-delay:-${i*.67}s">
      <path d="M-7 ${side*4} q7 ${-side*3} 13 0" stroke-width="1.9"/><path d="M-1 ${side*-4}h4" stroke-width="1.6"/></g>`;
    const grass = len>40*u ? `<g transform="translate(0 ${-17*side})" color="#668345">
      ${glyph('tuft')}<g transform="translate(-8 -2) scale(.55)" color="#fff9cd">${glyph('flower')}</g></g>` : '';
    return place(mix(a,b,.5), light+grass,u,angle);
  }).join('');
}

function stream(map: FieldMap, view: SpringView) {
  if (!view.stream.length || !view.outlet || view.source===undefined || view.bank===undefined) return '';
  const path = view.stream.flatMap((id,i,ids) => i ? [map.joint(ids[i-1],id),map.site(id)] : [map.site(id)]);
  const end = map.screen(view.outlet);
  const d = edgePath([...path,end], 12*map.unit, false);
  const u = map.unit, running = view.stage==='flowing';
  const bank = map.site(view.bank), source = map.site(view.source);
  const sign = (p:Point,label:string, color:string) =>
    place(p, `<rect x="-26" y="-12" width="52" height="24" rx="6" fill="${color}" stroke="#fff5cd" stroke-width="1.3"/>
      <text text-anchor="middle" y="4.5" fill="#fff8da" font-size="13" font-weight="bold">${label}</text>`);
  const side = bank.x>source.x?1:-1;
  const tag = {x:Math.min(map.width-33,Math.max(33,bank.x+side*45)),y:Math.min(map.height-85,bank.y+14)};
  const route = running ? `<path d="${d}" stroke="#5f775b" stroke-width="${27*u}"/>
      <path d="${d}" stroke="#ede0ae" stroke-width="${24*u}"/>
      <path d="${d}" stroke="#2c938f" stroke-width="${19*u}"/>
      <path d="${d}" stroke="#72dbca" stroke-width="${15*u}"/>
      <path class="stream" d="${d}" stroke="#d4fbe5" opacity=".36" stroke-width="${9*u}" stroke-dasharray="8 39 3 27 15 12"/>
      ${ripples([...path,end],u)}
      ${map.overview ? place(end,`<ellipse class="pulse" rx="16" ry="11" stroke="#eaffeb" stroke-width="2"/>`):''}` :
    `<path d="${d}" stroke="#254c42" stroke-width="${10*u}"/>
      <path d="${d}" stroke="#fffddc" stroke-width="${5*u}" stroke-dasharray="5 7"/>`;
  const hot = running ? `<ellipse rx="31" ry="24" fill="url(#pool)" stroke="#effed8" stroke-width="3"/>
    <ellipse class="pulse" rx="19" ry="14" fill="none" stroke="#fffde3" stroke-width="2.4"/>
    <path d="M-12 1Q-8-37 0-31T10-6L14 6Q-1 16-12 1" fill="#abf3ea"/>
    <path d="M-7-3Q-7-27 0-27T6-17" fill="none" stroke="white" stroke-width="4" stroke-linecap="round"/>
    ${glyph('vapour')}` : `<circle r="23" fill="#395844" stroke="#fff3b5" stroke-width="3"/>
      <text text-anchor="middle" y="7" font-size="20" font-weight="bold" fill="#fff2c7">${view.rocks.find(r=>r.id===view.source)?.cap}</text>`;
  return `<g fill="none" stroke-linejoin="round" stroke-linecap="round">${route}</g>
    ${place(source,hot,Math.max(.8,u))}
    <path d="M${at(bank)}L${at(tag)}" stroke="#52451f" stroke-width="2"/>
    ${place(bank,glyph('map-stone'),Math.max(.36,.51*u))}
    ${sign(tag,'取水岸','#785432')}
    ${map.overview ? sign({x:Math.min(map.width-29,Math.max(29,end.x)),y:Math.max(15,end.y-24)},'入海口','#1b6167'):''}`;
}

export function drawing(map: FieldMap, view: SpringView, options: FieldOptions) {
  const first = !view.rocks.length;
  const field = view.stream.length && !options.tracing ? stream(map,view) :
    earth(map,view)+view.rocks.map(r => r.vent ? vent(map,r.id) : r.cap ? cap(map,r,view,options.tracing) : '').join('')
    + (options.filling ? '' : seams(map,view))
    + (view.frontier.includes(view.hotStone) ? stone(map,view,first) : rimStone(map,view));
  const wrong = view.contradiction;
  const feedback = wrong===undefined ? '' :
    `<path class="wrong" d="${map.tile(wrong)}" fill="none" stroke="#ac402e" stroke-width="4" stroke-dasharray="7 5"/>`;
  return `<g aria-hidden="true" pointer-events="none">${field}${feedback}${impact(map,options.recent)}</g>
    <g class="targets ${options.helping?'help':''}">${targets(map,view,options)}</g>`;
}
