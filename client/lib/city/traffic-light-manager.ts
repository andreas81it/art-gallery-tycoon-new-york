import * as THREE from 'three';
import type { CityPoint } from '../../../shared/city';
import {
  cityEdgeAxis,
  cityPedestrianSignal,
  citySignal,
  type CityPedestrianSignal,
  type CitySignalState,
} from '../../../shared/city-life';
import type { CityQuality } from './city-geometry';
import type { RoadNetworkManager } from './road-network';
import { isTrafficEdge } from './traffic-simulation';

interface SignalIntersection {
  nodeId: number;
  x: number;
  z: number;
}

export interface CitySignalTelemetry {
  signal: CitySignalState | 'unknown';
  seconds: number;
  pedestrianSignal: CityPedestrianSignal | 'unknown';
  nodeId: number | null;
}

export class TrafficLightManager {
  readonly root = new THREE.Group();
  private intersections: SignalIntersection[] = [];
  private readonly poles: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly lamps: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly cap: number;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private lastFocus: CityPoint = { x: 0, z: 0 };
  private lastUpdate = -1;

  constructor(private readonly quality: CityQuality, cap: number) {
    this.cap = cap;
    this.root.name = 'city-traffic-lights';
    const poleGeometry = new THREE.CylinderGeometry(0.09, 0.12, 4.8, this.quality === 'low' ? 6 : 10);
    const headGeometry = new THREE.BoxGeometry(0.62, 1.65, 0.48);
    const lampGeometry = new THREE.SphereGeometry(0.17, this.quality === 'low' ? 6 : 10, this.quality === 'low' ? 5 : 8);
    this.geometries.push(poleGeometry, headGeometry, lampGeometry);
    const poleMaterial = new THREE.MeshStandardMaterial({ color: '#303a38', metalness: 0.65, roughness: 0.42 });
    const headMaterial = new THREE.MeshStandardMaterial({ color: '#202724', metalness: 0.35, roughness: 0.58 });
    const lampMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.materials.push(poleMaterial, headMaterial, lampMaterial);
    this.poles = new THREE.InstancedMesh(poleGeometry, poleMaterial, cap * 2);
    this.heads = new THREE.InstancedMesh(headGeometry, headMaterial, cap * 2);
    this.lamps = new THREE.InstancedMesh(lampGeometry, lampMaterial, cap * 6);
    for (const mesh of [this.poles, this.heads, this.lamps]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
    this.poles.name = 'traffic-light-poles';
    this.heads.name = 'traffic-light-heads';
    this.lamps.name = 'traffic-light-lamps';
    this.clearInstances();
  }

  setDistrict(network: RoadNetworkManager): void {
    this.intersections = [...network.nodes.values()].filter((node) => network.getIncident(node.id).filter(isTrafficEdge).length >= 3).map((node) => ({
      nodeId: node.id,
      x: node.x,
      z: node.z,
    }));
    this.lastUpdate = -1;
    this.clearInstances();
  }

  update(elapsedSeconds: number, focus: CityPoint): void {
    this.lastFocus = focus;
    if (Math.abs(elapsedSeconds - this.lastUpdate) < 0.35) return;
    this.lastUpdate = elapsedSeconds;
    const nearest = this.intersections
      .map((intersection) => ({ intersection, distance: (intersection.x - focus.x) ** 2 + (intersection.z - focus.z) ** 2 }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, this.cap);
    for (let index = 0; index < this.cap * 2; index += 1) {
      const item = nearest[Math.floor(index / 2)]?.intersection;
      const axis = index % 2 as 0 | 1;
      if (!item) {
        this.hide(this.poles, index);
        this.hide(this.heads, index);
        for (let lamp = 0; lamp < 3; lamp += 1) this.hide(this.lamps, index * 3 + lamp);
        continue;
      }
      const offset = axis === 0 ? 2.2 : -2.2;
      this.dummy.position.set(item.x + offset, 2.4, item.z + offset);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.quaternion.identity();
      this.dummy.updateMatrix();
      this.poles.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(item.x + offset, 5.15, item.z + offset);
      this.dummy.updateMatrix();
      this.heads.setMatrixAt(index, this.dummy.matrix);
      const state = citySignal(item.nodeId, axis, elapsedSeconds).state;
      const colors = state === 'red' ? ['#ff3b30', '#4b2d22', '#174c35'] : state === 'yellow' ? ['#4b2d22', '#ffd34e', '#174c35'] : ['#4b2d22', '#4b3d22', '#35e87c'];
      for (let lamp = 0; lamp < 3; lamp += 1) {
        this.dummy.position.set(item.x + offset, 5.68 - lamp * 0.51, item.z + offset + 0.25);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.lamps.setMatrixAt(index * 3 + lamp, this.dummy.matrix);
        this.lamps.setColorAt(index * 3 + lamp, this.color.set(colors[lamp]));
      }
    }
    this.poles.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
    this.lamps.instanceMatrix.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
    this.root.userData.visibleSignals = nearest.length * 2;
  }

  nearestTelemetry(point: CityPoint, heading: number, elapsedSeconds: number): CitySignalTelemetry {
    let nearest: SignalIntersection | null = null;
    let nearestDistance = 58 ** 2;
    for (const intersection of this.intersections) {
      const distance = (intersection.x - point.x) ** 2 + (intersection.z - point.z) ** 2;
      if (distance < nearestDistance) {
        nearest = intersection;
        nearestDistance = distance;
      }
    }
    if (!nearest) return { signal: 'unknown', seconds: 0, pedestrianSignal: 'unknown', nodeId: null };
    const forward = { x: point.x + Math.sin(heading), z: point.z + Math.cos(heading) };
    const axis = cityEdgeAxis(point, forward);
    const signal = citySignal(nearest.nodeId, axis, elapsedSeconds);
    return {
      signal: signal.state,
      seconds: signal.seconds,
      pedestrianSignal: cityPedestrianSignal(nearest.nodeId, elapsedSeconds),
      nodeId: nearest.nodeId,
    };
  }

  get lastFocusPoint(): CityPoint {
    return this.lastFocus;
  }

  private hide(mesh: THREE.InstancedMesh, index: number): void {
    this.dummy.position.set(0, -1000, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }

  private clearInstances(): void {
    for (let index = 0; index < this.cap * 2; index += 1) {
      this.hide(this.poles, index);
      this.hide(this.heads, index);
      for (let lamp = 0; lamp < 3; lamp += 1) this.hide(this.lamps, index * 3 + lamp);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
    this.poles.dispose();
    this.heads.dispose();
    this.lamps.dispose();
    this.intersections = [];
  }
}
