import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { SceneMotion } from './motion';
import { createRendererAdapter } from './index';

describe('renderer motion lifecycle', () => {
  it('registers and unregisters scene objects without accumulating over 500 rebuild ticks', () => {
    const motion = new SceneMotion();
    const steam = new THREE.Group(); motion.registerSteam(steam);
    const stable = motion.counts;
    for (let tick = 0; tick < 500; tick++) {
      const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
      const guest = new THREE.Group(); guest.userData.baseY = 0;
      motion.registerWater(water); motion.registerGuest(guest); motion.update(tick * 16);
      motion.unregisterWater(water); motion.unregisterGuest(guest);
      water.geometry.dispose(); (water.material as THREE.Material).dispose();
      expect(motion.counts).toEqual(stable);
    }
    expect(motion.counts).toEqual({ steam: 1, water: 0, guests: 0, registered: 1 });
    motion.dispose();
    expect(motion.counts).toEqual({ steam: 0, water: 0, guests: 0, registered: 0 });
  });

  it('moves the tool and bucket during an action then restores their rest pose', () => {
    const motion = new SceneMotion();
    const tool = new THREE.Group(), bucket = new THREE.Group();
    tool.rotation.z = -.42;
    motion.registerTool(tool); motion.registerBucket(bucket);
    motion.update(1000); motion.trigger('dig'); motion.update(1105);
    expect(tool.rotation.z).not.toBeCloseTo(-.42, 3);
    motion.update(1500);
    expect(tool.rotation.z).toBeCloseTo(-.42);
    motion.trigger('pour'); motion.update(1600);
    expect(bucket.rotation.x).not.toBeCloseTo(0, 3);
    motion.update(2100);
    expect(bucket.rotation.x).toBeCloseTo(0);
  });

  it('keeps hand tools out of build mode and restores them without moving the first person camera', async () => {
    const renderer = createRendererAdapter();
    renderer.setMode('firstPerson');
    expect(renderer.isHandheldVisible()).toBe(true);
    renderer.setMode('build');
    expect(renderer.isHandheldVisible()).toBe(false);
    renderer.setMode('firstPerson');
    expect(renderer.isHandheldVisible()).toBe(true);
    renderer.dispose();
  });
});
