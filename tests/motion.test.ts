import { Object3D } from 'three';
import { expect, it } from 'vitest';
import { SceneMotion } from '../src/adapters/renderer/motion';

it('stops animating retired pool and guest meshes after the frame changes', () => {
  const motion = new SceneMotion(), water = new Object3D(), guest = new Object3D();
  water.userData.baseY = .12;
  guest.userData.baseY = .35;
  motion.registerWater(water);
  motion.registerGuest(guest);
  motion.update(1000);
  expect(water.position.y).toBeGreaterThan(0);
  expect(guest.position.y).toBeGreaterThan(0);
  const waterY = water.position.y, guestY = guest.position.y;
  motion.unregisterWater(water);
  motion.unregisterGuest(guest);
  motion.update(2000);
  expect(water.position.y).toBe(waterY);
  expect(guest.position.y).toBe(guestY);
  motion.dispose();
});
