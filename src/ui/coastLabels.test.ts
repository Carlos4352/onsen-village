import {expect,it} from 'vitest';
import {labelSlot} from './coastLabels';

it('lifts a wish above the crosshair and keeps the next guest and bath label separate',()=>{
  const avoid=[{left:500,right:524,top:282,bottom:318}];
  const head={x:512,y:312};
  for(const half of [59,59,44]){
    const next=labelSlot(head,half,1024,600,avoid);
    expect(next).toBeDefined();
    const {box}=next!;
    for(const r of avoid)expect(box.bottom<r.top||box.right<r.left||box.left>r.right||box.top>r.bottom).toBe(true);
    avoid.push(box);
  }
});

it('keeps the tail near the head and hides labels without a visible slot',()=>{
  const point={x:7,y:290};
  expect(labelSlot(point,59,1024,600,[])?.box.left).toBeGreaterThanOrEqual(0);
  expect(labelSlot(point,59,1024,600,[{left:0,right:230,top:0,bottom:400}])).toBeUndefined();
  expect(labelSlot({x:400,y:16},59,1024,600,[])).toBeUndefined();
});
