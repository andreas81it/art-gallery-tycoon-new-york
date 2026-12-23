import * as THREE from 'three';
import type { CityPoint } from '../../../shared/city';
import type { CityDynamicObstacle } from '../../../shared/city-life';
import type { CityQuality } from './city-geometry';
import type { RoadNetworkManager } from './road-network';
import { TrafficSimulation, type NpcVehicleKind, type NpcVehicleState, type TrafficUpdateOptions } from './traffic-simulation';

interface TrafficManagerOptions {
  quality: CityQuality;
  cap: number;
}

const KIND_SHAPES: Record<NpcVehicleKind, { bodyY: number; bodyHeight: number; cabinY: number; cabinHeight: number; cabinLength: number; cabinShift: number; roofY: number }> = {
  taxi: { bodyY: 0.28, bodyHeight: 0.56, cabinY: 0.72, cabinHeight: 0.34, cabinLength: 0.48, cabinShift: -0.08, roofY: 0.94 },
  car: { bodyY: 0.28, bodyHeight: 0.56, cabinY: 0.72, cabinHeight: 0.34, cabinLength: 0.48, cabinShift: -0.08, roofY: 0.94 },
  suv: { bodyY: 0.3, bodyHeight: 0.6, cabinY: 0.75, cabinHeight: 0.4, cabinLength: 0.58, cabinShift: -0.04, roofY: 0.98 },
  van: { bodyY: 0.32, bodyHeight: 0.64, cabinY: 0.78, cabinHeight: 0.42, cabinLength: 0.68, cabinShift: -0.03, roofY: 1.02 },
  bus: { bodyY: 0.34, bodyHeight: 0.68, cabinY: 0.8, cabinHeight: 0.46, cabinLength: 0.82, cabinShift: 0, roofY: 1.04 },
  service: { bodyY: 0.31, bodyHeight: 0.62, cabinY: 0.76, cabinHeight: 0.4, cabinLength: 0.56, cabinShift: -0.05, roofY: 1 },
};

export class TrafficManager {
  readonly root = new THREE.Group();
  private simulation: TrafficSimulation | null = null;
  private readonly body: THREE.InstancedMesh;
  private readonly cabin: THREE.InstancedMesh;
  private readonly wheels: THREE.InstancedMesh;
  private readonly roofs: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly quality: CityQuality;
  private readonly cap: number;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(options: TrafficManagerOptions) {
    this.quality = options.quality;
    this.cap = options.cap;
    this.root.name = 'npc-traffic';
    const bodyGeometry = new THREE.BoxGeometry(1, 1, 1);
    const cabinGeometry = new THREE.BoxGeometry(1, 1, 1);
    const wheelGeometry = new THREE.CylinderGeometry(0.34, 0.34, 0.24, this.quality === 'low' ? 8 : 12);
    wheelGeometry.rotateZ(Math.PI / 2);
    const roofGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.geometries.push(bodyGeometry, cabinGeometry, wheelGeometry, roofGeometry);
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.42, metalness: 0.28 });
    const cabinMaterial = new THREE.MeshStandardMaterial({ color: '#263b45', roughness: 0.2, metalness: 0.35 });
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: '#111312', roughness: 0.9 });
    const roofMaterial = new THREE.MeshStandardMaterial({ color: '#f5e7ad', emissive: '#b98b2e', emissiveIntensity: 0.25, roughness: 0.45 });
    this.materials.push(bodyMaterial, cabinMaterial, wheelMaterial, roofMaterial);
    this.body = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, this.cap);
    this.cabin = new THREE.InstancedMesh(cabinGeometry, cabinMaterial, this.cap);
    this.wheels = new THREE.InstancedMesh(wheelGeometry, wheelMaterial, this.cap * 4);
    this.roofs = new THREE.InstancedMesh(roofGeometry, roofMaterial, this.cap);
    for (const mesh of [this.body, this.cabin, this.wheels, this.roofs]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = this.quality === 'high';
      mesh.receiveShadow = false;
      this.root.add(mesh);
    }
    this.body.name = 'npc-vehicle-bodies';
    this.cabin.name = 'npc-vehicle-cabins';
    this.wheels.name = 'npc-vehicle-wheels';
    this.roofs.name = 'npc-vehicle-roof-signs';
    this.clearInstances();
  }

  setDistrict(network: RoadNetworkManager, seed: string, focus: CityPoint, density: number): void {
    this.simulation = new TrafficSimulation(network, seed, this.cap);
    this.simulation.reset(focus, density);
    this.sync(0);
  }

  update(options: TrafficUpdateOptions): void {
    this.simulation?.update(options);
    this.sync(options.elapsedSeconds);
  }

  getObstacles(): CityDynamicObstacle[] {
    return this.simulation?.getObstacles() ?? [];
  }

  get vehicles(): readonly NpcVehicleState[] {
    return this.simulation?.vehicles ?? [];
  }

  get activeCount(): number {
    return this.vehicles.filter((vehicle) => vehicle.active && vehicle.zone !== 'far').length;
  }

  get nearbyCount(): number {
    return this.vehicles.filter((vehicle) => vehicle.active && vehicle.zone === 'near').length;
  }

  get farCount(): number {
    return this.vehicles.filter((vehicle) => vehicle.active && vehicle.zone === 'far').length;
  }

  get sample(): NpcVehicleState | null {
    return this.vehicles.find((vehicle) => vehicle.active && vehicle.zone === 'near' && vehicle.speed > 0.2)
      ?? this.vehicles.find((vehicle) => vehicle.active && vehicle.zone !== 'far')
      ?? null;
  }

  private sync(elapsedSeconds: number): void {
    const vehicles = this.vehicles;
    for (let index = 0; index < this.cap; index += 1) {
      const vehicle = vehicles[index];
      const visible = Boolean(vehicle?.active && vehicle.zone !== 'far');
      if (!vehicle || !visible) {
        this.hideInstance(this.body, index);
        this.hideInstance(this.cabin, index);
        this.hideInstance(this.roofs, index);
        for (let wheel = 0; wheel < 4; wheel += 1) this.hideInstance(this.wheels, index * 4 + wheel);
        continue;
      }
      const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), vehicle.heading);
      const shape = KIND_SHAPES[vehicle.kind];
      this.dummy.position.set(vehicle.x, 0.34 + vehicle.height * shape.bodyY, vehicle.z);
      this.dummy.quaternion.copy(quaternion);
      this.dummy.scale.set(vehicle.width, vehicle.height * shape.bodyHeight, vehicle.length);
      this.dummy.updateMatrix();
      this.body.setMatrixAt(index, this.dummy.matrix);
      this.body.setColorAt(index, this.color.set(vehicle.color));
      this.dummy.position.set(
        vehicle.x + Math.sin(vehicle.heading) * vehicle.length * shape.cabinShift,
        0.34 + vehicle.height * shape.cabinY,
        vehicle.z + Math.cos(vehicle.heading) * vehicle.length * shape.cabinShift,
      );
      this.dummy.scale.set(vehicle.width * 0.82, vehicle.height * shape.cabinHeight, vehicle.length * shape.cabinLength);
      this.dummy.updateMatrix();
      this.cabin.setMatrixAt(index, this.dummy.matrix);
      const roofVisible = vehicle.kind === 'taxi' || vehicle.kind === 'service';
      this.dummy.position.set(vehicle.x, 0.34 + vehicle.height * shape.roofY, vehicle.z);
      this.dummy.scale.set(roofVisible ? vehicle.width * 0.42 : 0, roofVisible ? 0.18 : 0, roofVisible ? vehicle.length * 0.16 : 0);
      this.dummy.updateMatrix();
      this.roofs.setMatrixAt(index, this.dummy.matrix);
      if (roofVisible) this.roofs.setColorAt(index, this.color.set(vehicle.kind === 'taxi' ? '#ffe8a3' : '#e67e45'));
      const wheelVisible = this.quality !== 'low' && vehicle.zone === 'near';
      for (let wheel = 0; wheel < 4; wheel += 1) {
        const wheelIndex = index * 4 + wheel;
        if (!wheelVisible) {
          this.hideInstance(this.wheels, wheelIndex);
          continue;
        }
        const side = wheel % 2 === 0 ? -1 : 1;
        const axle = wheel < 2 ? -1 : 1;
        const localX = side * vehicle.width * 0.48;
        const localZ = axle * vehicle.length * 0.31;
        this.dummy.position.set(
          vehicle.x + Math.cos(vehicle.heading) * localX + Math.sin(vehicle.heading) * localZ,
          0.36,
          vehicle.z - Math.sin(vehicle.heading) * localX + Math.cos(vehicle.heading) * localZ,
        );
        this.dummy.quaternion.copy(quaternion);
        this.dummy.scale.set(vehicle.kind === 'bus' ? 1.25 : 1, 1, 1);
        this.dummy.updateMatrix();
        this.wheels.setMatrixAt(wheelIndex, this.dummy.matrix);
      }
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.cabin.instanceMatrix.needsUpdate = true;
    this.wheels.instanceMatrix.needsUpdate = true;
    this.roofs.instanceMatrix.needsUpdate = true;
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    if (this.roofs.instanceColor) this.roofs.instanceColor.needsUpdate = true;
    this.root.userData.elapsedSeconds = elapsedSeconds;
    this.root.userData.activeVehicles = this.activeCount;
  }

  private hideInstance(mesh: THREE.InstancedMesh, index: number): void {
    this.dummy.position.set(0, -1000, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }

  private clearInstances(): void {
    for (let index = 0; index < this.cap; index += 1) {
      this.hideInstance(this.body, index);
      this.hideInstance(this.cabin, index);
      this.hideInstance(this.roofs, index);
      for (let wheel = 0; wheel < 4; wheel += 1) this.hideInstance(this.wheels, index * 4 + wheel);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
    this.body.dispose();
    this.cabin.dispose();
    this.wheels.dispose();
    this.roofs.dispose();
    this.simulation = null;
  }
}
