import * as THREE from 'three/webgpu';

/** Small deterministic scene animation controller. Domain values never change here. */
export class SceneMotion {
  private time = 0;
  private active: 'dig' | 'pour' | undefined;
  private actionAt = 0;
  private objects = new Set<THREE.Object3D>();
  private steam: THREE.Object3D[] = [];
  private water: THREE.Object3D[] = [];
  private guests: THREE.Object3D[] = [];
  private tool?: THREE.Object3D;
  private bucket?: THREE.Object3D;

  registerSteam(object: THREE.Object3D) { this.steam.push(object); this.objects.add(object); }
  registerWater(object: THREE.Object3D) { if (!this.water.includes(object)) this.water.push(object); this.objects.add(object); }
  registerGuest(object: THREE.Object3D) { if (!this.guests.includes(object)) this.guests.push(object); this.objects.add(object); }
  unregisterWater(object: THREE.Object3D) { this.water = this.water.filter(item => item !== object); this.objects.delete(object); }
  unregisterGuest(object: THREE.Object3D) { this.guests = this.guests.filter(item => item !== object); this.objects.delete(object); }
  get counts() { return { steam: this.steam.length, water: this.water.length, guests: this.guests.length, registered: this.objects.size }; }
  registerTool(object: THREE.Object3D) { this.tool = object; this.objects.add(object); }
  registerBucket(object: THREE.Object3D) { this.bucket = object; this.objects.add(object); }

  trigger(action: 'dig' | 'pour') { this.active = action; this.actionAt = this.time; }

  update(nowMs: number) {
    this.time = nowMs / 1000;
    this.steam.forEach((puff, i) => {
      const phase = this.time * .72 + i * 1.73;
      puff.position.y += Math.sin(phase) * .0017;
      puff.position.x += Math.sin(phase * .63) * .001;
      const pulse = 1 + .12 * Math.sin(phase);
      puff.scale.setScalar(pulse);
    });
    this.water.forEach((surface, i) => {
      const phase = this.time * 1.4 + i;
      surface.position.y = surface.userData.baseY + Math.sin(phase) * .012;
      surface.scale.set(1 + Math.sin(phase * .7) * .003, 1, 1 + Math.cos(phase * .8) * .003);
    });
    this.guests.forEach((guest, i) => {
      const phase = this.time * 1.65 + i * 2.1;
      guest.position.y = guest.userData.baseY + Math.sin(phase) * .045;
      guest.rotation.z = Math.sin(phase * .47) * .025;
    });
    const elapsed = this.time - this.actionAt;
    if (this.active && elapsed < .42) {
      const envelope = Math.sin(Math.PI * elapsed / .42);
      if (this.active === 'dig' && this.tool) this.tool.rotation.z = -.42 - envelope * .72;
      if (this.active === 'pour' && this.bucket) this.bucket.rotation.x = -envelope * .8;
    } else {
      this.active = undefined;
      if (this.tool) this.tool.rotation.z = -.42;
      if (this.bucket) this.bucket.rotation.x = 0;
    }
  }

  dispose() { this.objects.clear(); this.steam=[]; this.water=[]; this.guests=[]; this.tool=undefined; this.bucket=undefined; }
}
