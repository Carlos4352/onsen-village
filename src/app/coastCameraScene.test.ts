import {expect,it} from 'vitest';
import {coastConfig} from '../content/load';
import {CoastSession} from '../application/coastSession';
import {cameraScene} from './coastCameraScene';

it('stages the camera at a working two-seat pool using only replayable commands',()=>{
  const app=cameraScene(coastConfig);
  const {pools,lamps,source}=app.view;
  expect(pools).toHaveLength(1);
  expect(pools[0]).toMatchObject({seats:2,bathing:2,source:true});
  expect(lamps).toHaveLength(20);
  expect(app.reachError({tool:'bucket',tile:source!},true)).toBeUndefined();
  const replay=CoastSession.restore(coastConfig,app.save());
  expect(replay.position).toEqual(app.position);
  expect(replay.view.pools[0].bathing).toBe(2);
  expect(replay.view.guests).toEqual(app.view.guests);
});

it('keeps the garden’s actual area label and two separate receipts while the players inspect the shore',()=>{
  const app=cameraScene(coastConfig);
  expect(app.view.pools[0].locations).toEqual(['繁华']);
  expect(app.perform({tool:'service'}).ok).toBe(true);
  for(let n=0;n<15&&app.view.paid<2;n++)app.step();
  expect(app.view.receipts).toMatchObject([
    {number:2,amount:24,tip:6,wish:{size:'大池',location:'繁华'}},
    {number:1,amount:18,tip:0},
  ]);
  expect(app.view.money.cumulativeRevenueMon).toBe(42);
  expect(app.view.pools[0]).toMatchObject({busy:true,bathing:0,occupied:0});
  for(let n=0;n<30;n++)app.step();
  expect(app.view.pools[0].busy).toBe(false);
  expect(app.view.paid).toBe(2);
});
