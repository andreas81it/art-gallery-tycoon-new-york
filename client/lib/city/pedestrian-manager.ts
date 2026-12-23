import * as THREE from 'three';
import type { CityPoint } from '../../../shared/city';
import type { CityDynamicObstacle } from '../../../shared/city-life';
import type { CityQuality } from './city-geometry';
import { PedestrianSimulation, type PedestrianState, type PedestrianUpdateOptions } from './pedestrian-simulation';
import type { RoadNetworkManager } from './road-network';

export class PedestrianManager {
  readonly root = new THREE.Group();
  private simulation: PedestrianSimulation | null = null;
  private readonly bodies: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly leftLegs: THREE.InstancedMesh;
  private readonly rightLegs: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly cap: number;
  private readonly quality: CityQuality;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(quality: CityQuality, cap: number) {
    this.quality = quality;
    this.cap = cap;
    this.root.name = 'city-pedestrians';
    const bodyGeometry = new THREE.CapsuleGeometry(0.19, 0.48, 3, this.quality === 'low' ? 6 : 8);
    const headGeometry = new THREE.SphereGeometry(0.14, this.quality === 'low' ? 6 : 10, this.quality === 'low' ? 5 : 8);
    const legGeometry = new THREE.BoxGeometry(0.11, 0.62, 0.13);
    this.geometries.push(bodyGeometry, headGeometry, legGeometry);
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
    const headMaterial = new THREE.MeshStandardMaterial({ color: '#d9ae88', roughness: 0.78 });
    const legMaterial = new THREE.MeshStandardMaterial({ color: '#29313a', roughness: 0.88 });
    this.materials.push(bodyMaterial, headMaterial, legMaterial);
    this.bodies = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, cap);
    this.heads = new THREE.InstancedMesh(headGeometry, headMaterial, cap);
    this.leftLegs = new THREE.InstancedMesh(legGeometry, legMaterial, cap);
    this.rightLegs = new THREE.InstancedMesh(legGeometry, legMaterial, cap);
    for (const mesh of [this.bodies, this.heads, this.leftLegs, this.rightLegs]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = quality === 'high';
      this.root.add(mesh);
    }
    this.bodies.name = 'pedestrian-bodies';
    this.heads.name = 'pedestrian-heads';
    this.leftLegs.name = 'pedestrian-left-legs';
    this.rightLegs.name = 'pedestrian-right-legs';
    this.clearInstances();
  }

  setDistrict(network: RoadNetworkManager, seed: string, focus: CityPoint, density: number): void {
    this.simulation = new PedestrianSimulation(network, seed, this.cap);
    this.simulation.reset(focus, density);
    this.sync(0);
  }

  update(options: PedestrianUpdateOptions): void {
    this.simulation?.update(options);
    this.sync(options.elapsedSeconds);
  }

  getObstacles(): CityDynamicObstacle[] {
    return this.simulation?.getObstacles() ?? [];
  }

  get pedestrians(): readonly PedestrianState[] {
    return this.simulation?.pedestrians ?? [];
  }

  get activeCount(): number {
    return this.pedestrians.filter((pedestrian) => pedestrian.active && pedestrian.zone !== 'far').length;
  }

  get nearbyCount(): number {
    return this.pedestrians.filter((pedestrian) => pedestrian.active && pedestrian.zone === 'near').length;
  }

  get farCount(): number {
    return this.pedestrians.filter((pedestrian) => pedestrian.active && pedestrian.zone === 'far').length;
  }

  get sample(): PedestrianState | null {
    return this.pedestrians.find((pedestrian) => pedestrian.active && pedestrian.zone === 'near') ?? null;
  }

  private sync(elapsedSeconds: number): void {
    for (let index = 0; index < this.cap; index += 1) {
      const pedestrian = this.pedestrians[index];
      if (!pedestrian?.active || pedestrian.zone === 'far') {
        this.hide(this.bodies, index);
        this.hide(this.heads, index);
        this.hide(this.leftLegs, index);
        this.hide(this.rightLegs, index);
        continue;
      }
      const moving = pedestrian.mode === 'walk' || (pedestrian.mode === 'cross' && pedestrian.crossingProgress < pedestrian.crossingDuration);
      const stride = moving ? Math.sin(elapsedSeconds * 7 + pedestrian.phase) * 0.42 : 0;
      const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pedestrian.heading);
      this.dummy.quaternion.copy(quaternion);
      this.dummy.position.set(pedestrian.x, 1.12, pedestrian.z);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.bodies.setMatrixAt(index, this.dummy.matrix);
      this.bodies.setColorAt(index, this.color.set(pedestrian.color));
      this.dummy.position.set(pedestrian.x, 1.62, pedestrian.z);
      this.dummy.updateMatrix();
      this.heads.setMatrixAt(index, this.dummy.matrix);
      this.setLeg(this.leftLegs, index, pedestrian, quaternion, stride);
      this.setLeg(this.rightLegs, index, pedestrian, quaternion, -stride);
    }
    for (const mesh of [this.bodies, this.heads, this.leftLegs, this.rightLegs]) mesh.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    this.root.userData.activePedestrians = this.activeCount;
    this.root.userData.elapsedSeconds = elapsedSeconds;
  }

  private setLeg(mesh: THREE.InstancedMesh, index: number, pedestrian: PedestrianState, quaternion: THREE.Quaternion, stride: number): void {
    const side = mesh === this.leftLegs ? -1 : 1;
    const localX = side * 0.1;
    this.dummy.position.set(
      pedestrian.x + Math.cos(pedestrian.heading) * localX,
      0.48 + Math.abs(stride) * 0.08,
      pedestrian.z - Math.sin(pedestrian.heading) * localX + stride * 0.22,
    );
    this.dummy.quaternion.copy(quaternion);
    this.dummy.rotateX(stride);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }

  private hide(mesh: THREE.InstancedMesh, index: number): void {
    this.dummy.position.set(0, -1000, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }

  private clearInstances(): void {
    for (let index = 0; index < this.cap; index += 1) {
      this.hide(this.bodies, index);
      this.hide(this.heads, index);
      this.hide(this.leftLegs, index);
      this.hide(this.rightLegs, index);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
    this.bodies.dispose();
    this.heads.dispose();
    this.leftLegs.dispose();
    this.rightLegs.dispose();
    this.simulation = null;
  }
}
