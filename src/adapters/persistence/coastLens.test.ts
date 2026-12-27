import {afterEach,expect,it,vi} from 'vitest';
import {defaultLens,lookRate,sanitizeLens} from '../../ports/coastLens';
import {loadLens,storeLens} from './coastLens';

afterEach(()=>vi.unstubAllGlobals());

it('trims stale fields, rounds sliders and rejects nonfinite input',()=>{
  expect(sanitizeLens({fov:55.9,eye:1.403,distance:128,shoulder:-50,look:39,seed:112})).toEqual({
    fov:56,eye:1.40,distance:120,shoulder:.9,look:40,
  });
  expect(sanitizeLens({fov:NaN,distance:Infinity,eye:'1.48'})).toEqual(defaultLens);
  expect(lookRate(100)).toBeCloseTo(.003);
  expect(lookRate(200)).toBe(2*lookRate(100));
});

it('uses its own device setting and recovers from damaged data or storage denial',()=>{
  const data=new Map([['bor-onsen-coast-v3-1','untouched island']]);
  vi.stubGlobal('localStorage',{getItem:(id:string)=>data.get(id),setItem:(id:string,value:string)=>data.set(id,value)});
  expect(loadLens()).toEqual(defaultLens);
  const amended={...defaultLens,fov:72};
  expect(storeLens(amended)).toBe(true);
  expect(loadLens()).toEqual(amended);
  expect(data.get('bor-onsen-coast-v3-1')).toBe('untouched island');
  data.set('bor-onsen-field-camera-v1','broken json');
  expect(loadLens()).toEqual(defaultLens);
  vi.stubGlobal('localStorage',undefined);
  expect(loadLens()).toEqual(defaultLens);
  expect(storeLens(amended)).toBe(false);
});
