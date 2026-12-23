import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { VehicleCatalogItem } from '../../../shared/vehicle';
import type { CityQuality } from './city-geometry';
import type { VehicleControlInput, VehicleMotionState } from './vehicle-controller';

interface VehicleModel {
  group: THREE.Group;
  update: (state: VehicleMotionState, input: VehicleControlInput, delta: number) => void;
  setEnvironment?: (night: boolean) => void;
  dispose: () => void;
}

interface BodyConfiguration {
  bodyRatio: number;
  cabinRatio: number;
  cabinLengthRatio: number;
  cabinShift: number;
  hoodRatio: number;
  trunkRatio: number;
}

interface Wheel {
  pivot: THREE.Group;
  spin: THREE.Group;
  front: boolean;
}

const BODY_CONFIGURATIONS: Record<string, BodyConfiguration> = {
  sedan: { bodyRatio: 0.42, cabinRatio: -0.08, cabinLengthRatio: 0.43, cabinShift: -0.08, hoodRatio: 0.25, trunkRatio: 0.19 },
  luxury: { bodyRatio: 0.43, cabinRatio: -0.1, cabinLengthRatio: 0.48, cabinShift: -0.06, hoodRatio: 0.25, trunkRatio: 0.18 },
  suv: { bodyRatio: 0.5, cabinRatio: -0.12, cabinLengthRatio: 0.59, cabinShift: -0.04, hoodRatio: 0.23, trunkRatio: 0.12 },
  coupe: { bodyRatio: 0.38, cabinRatio: -0.13, cabinLengthRatio: 0.39, cabinShift: -0.18, hoodRatio: 0.3, trunkRatio: 0.16 },
  sport: { bodyRatio: 0.34, cabinRatio: -0.1, cabinLengthRatio: 0.34, cabinShift: -0.2, hoodRatio: 0.29, trunkRatio: 0.15 },
  electric: { bodyRatio: 0.43, cabinRatio: -0.04, cabinLengthRatio: 0.52, cabinShift: -0.1, hoodRatio: 0.18, trunkRatio: 0.15 },
  classic: { bodyRatio: 0.44, cabinRatio: -0.12, cabinLengthRatio: 0.42, cabinShift: -0.04, hoodRatio: 0.28, trunkRatio: 0.2 },
};

export function createVehicleModel(specs: VehicleCatalogItem, color: string, quality: CityQuality): VehicleModel {
  const group = new THREE.Group();
  group.name = `vehicle-${specs.key}`;
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);
  const configuration = BODY_CONFIGURATIONS[specs.body] ?? BODY_CONFIGURATIONS.sedan;
  const segments = quality === 'high' ? 3 : quality === 'medium' ? 2 : 1;
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.42, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.16 });
  const glass = new THREE.MeshStandardMaterial({ color: '#193440', metalness: 0.48, roughness: 0.12, transparent: true, opacity: 0.9 });
  const trim = new THREE.MeshStandardMaterial({ color: '#151918', metalness: 0.35, roughness: 0.48 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c8cdca', metalness: 0.92, roughness: 0.2 });
  const tire = new THREE.MeshStandardMaterial({ color: '#111312', roughness: 0.92 });
  const headlight = new THREE.MeshStandardMaterial({ color: '#f4edcf', emissive: '#ffe8ad', emissiveIntensity: 0.55, roughness: 0.2 });
  const taillight = new THREE.MeshStandardMaterial({ color: '#8f1f24', emissive: '#e32636', emissiveIntensity: 0.65, roughness: 0.25 });
  const materials = [paint, glass, trim, chrome, tire, headlight, taillight];
  const baseY = specs.wheelRadius * 0.72;
  const bodyHeight = specs.height * configuration.bodyRatio;
  const bodyY = baseY + bodyHeight / 2;
  const cabinBottom = baseY + bodyHeight * 0.82;
  const cabinLength = specs.length * configuration.cabinLengthRatio;
  const cabinZ = specs.length * configuration.cabinRatio;

  function mesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh {
    const result = new THREE.Mesh(geometry, material);
    result.position.set(x, y, z);
    result.castShadow = quality !== 'low';
    result.receiveShadow = quality === 'high';
    parent.add(result);
    return result;
  }

  function rounded(width: number, height: number, depth: number, radius = 0.06): RoundedBoxGeometry {
    return new RoundedBoxGeometry(width, height, depth, segments, Math.min(radius, width / 3, height / 3, depth / 3));
  }

  mesh(rounded(specs.width, bodyHeight, specs.length, 0.12), paint, bodyPivot, 0, bodyY, 0);
  const hoodLength = specs.length * configuration.hoodRatio;
  mesh(rounded(specs.width * 0.92, bodyHeight * 0.28, hoodLength, 0.07), paint, bodyPivot, 0, baseY + bodyHeight * 0.91, specs.length / 2 - hoodLength / 2);
  const trunkLength = specs.length * configuration.trunkRatio;
  mesh(rounded(specs.width * 0.92, bodyHeight * 0.24, trunkLength, 0.06), paint, bodyPivot, 0, baseY + bodyHeight * 0.88, -specs.length / 2 + trunkLength / 2);

  const lowerHalfWidth = specs.width * 0.43;
  const upperHalfWidth = specs.width * (specs.body === 'suv' || specs.body === 'classic' ? 0.39 : 0.35);
  const upperFront = cabinZ + cabinLength * (0.5 + configuration.cabinShift);
  const upperRear = cabinZ - cabinLength * (0.5 - configuration.cabinShift * 0.45);
  const roofY = specs.height * 0.96;
  const cabinVertices = [
    new THREE.Vector3(-lowerHalfWidth, cabinBottom, cabinZ + cabinLength / 2),
    new THREE.Vector3(lowerHalfWidth, cabinBottom, cabinZ + cabinLength / 2),
    new THREE.Vector3(-lowerHalfWidth, cabinBottom, cabinZ - cabinLength / 2),
    new THREE.Vector3(lowerHalfWidth, cabinBottom, cabinZ - cabinLength / 2),
    new THREE.Vector3(-upperHalfWidth, roofY, upperFront),
    new THREE.Vector3(upperHalfWidth, roofY, upperFront),
    new THREE.Vector3(-upperHalfWidth, roofY, upperRear),
    new THREE.Vector3(upperHalfWidth, roofY, upperRear),
  ];
  mesh(new ConvexGeometry(cabinVertices), glass, bodyPivot, 0, 0, 0);
  mesh(rounded(upperHalfWidth * 2.04, 0.09, Math.abs(upperFront - upperRear) + 0.08, 0.035), paint, bodyPivot, 0, roofY + 0.025, (upperFront + upperRear) / 2);
  for (const side of [-1, 1]) {
    mesh(rounded(0.055, Math.max(0.08, roofY - cabinBottom), 0.09, 0.018), paint, bodyPivot, side * lowerHalfWidth, (roofY + cabinBottom) / 2, cabinZ + cabinLength / 2);
    mesh(rounded(0.055, Math.max(0.08, roofY - cabinBottom), 0.1, 0.018), paint, bodyPivot, side * lowerHalfWidth, (roofY + cabinBottom) / 2, cabinZ - cabinLength / 2);
    mesh(rounded(0.035, 0.045, specs.length * 0.72, 0.012), chrome, bodyPivot, side * (specs.width / 2 + 0.015), baseY + bodyHeight * 0.72, 0);
    mesh(rounded(0.18, 0.12, 0.28, 0.04), paint, bodyPivot, side * (specs.width * 0.56), cabinBottom + 0.22, cabinZ + cabinLength * 0.28);
    mesh(rounded(0.035, 0.035, 0.24, 0.01), chrome, bodyPivot, side * (specs.width / 2 + 0.025), baseY + bodyHeight * 0.72, cabinZ - cabinLength * 0.12);
  }

  mesh(rounded(specs.width * 0.94, 0.16, 0.18, 0.04), specs.body === 'classic' ? chrome : trim, bodyPivot, 0, baseY + 0.12, specs.length / 2 + 0.03);
  mesh(rounded(specs.width * 0.94, 0.15, 0.16, 0.04), specs.body === 'classic' ? chrome : trim, bodyPivot, 0, baseY + 0.12, -specs.length / 2 - 0.03);
  if (specs.body === 'electric') {
    mesh(rounded(specs.width * 0.8, 0.055, 0.045, 0.015), headlight, bodyPivot, 0, baseY + bodyHeight * 0.68, specs.length / 2 + 0.11);
    mesh(rounded(specs.width * 0.72, 0.055, 0.04, 0.015), taillight, bodyPivot, 0, baseY + bodyHeight * 0.67, -specs.length / 2 - 0.1);
  } else {
    mesh(rounded(specs.width * (specs.body === 'classic' ? 0.34 : 0.42), bodyHeight * 0.28, 0.055, 0.018), specs.body === 'classic' ? chrome : trim, bodyPivot, 0, baseY + bodyHeight * 0.5, specs.length / 2 + 0.11);
    if (specs.body === 'classic') {
      for (let index = -2; index <= 2; index += 1) mesh(rounded(0.025, bodyHeight * 0.25, 0.065, 0.008), trim, bodyPivot, index * specs.width * 0.055, baseY + bodyHeight * 0.5, specs.length / 2 + 0.14);
    }
  }
  for (const side of [-1, 1]) {
    const lamp = mesh(specs.body === 'classic' ? new THREE.SphereGeometry(0.14, 12, 8) : rounded(0.34, 0.15, 0.055, 0.025), headlight, bodyPivot, side * specs.width * 0.32, baseY + bodyHeight * 0.67, specs.length / 2 + 0.12);
    if (specs.body === 'classic') lamp.scale.set(1, 1, 0.55);
    mesh(rounded(0.3, 0.14, 0.05, 0.02), taillight, bodyPivot, side * specs.width * 0.33, baseY + bodyHeight * 0.62, -specs.length / 2 - 0.11);
  }
  mesh(rounded(0.52, 0.13, 0.035, 0.012), chrome, bodyPivot, 0, baseY + 0.18, specs.length / 2 + 0.13);

  if (specs.body === 'sport') {
    mesh(rounded(specs.width * 0.84, 0.06, 0.3, 0.025), trim, bodyPivot, 0, baseY + bodyHeight + 0.34, -specs.length * 0.43);
    for (const side of [-1, 1]) mesh(rounded(0.05, 0.34, 0.07, 0.015), trim, bodyPivot, side * specs.width * 0.3, baseY + bodyHeight + 0.17, -specs.length * 0.43);
  }
  if (specs.body === 'suv') {
    for (const side of [-1, 1]) mesh(rounded(0.06, 0.07, cabinLength * 0.72, 0.02), chrome, bodyPivot, side * upperHalfWidth * 0.78, roofY + 0.1, cabinZ);
  }
  if (specs.body === 'classic') {
    for (const side of [-1, 1]) {
      for (const axle of [-1, 1]) {
        mesh(rounded(0.28, 0.24, specs.wheelRadius * 2.5, 0.1), paint, bodyPivot, side * specs.width * 0.43, specs.wheelRadius * 1.12, axle * specs.wheelBase / 2);
      }
    }
  }

  const wheels: Wheel[] = [];
  const wheelWidth = specs.width * 0.16;
  for (const front of [false, true]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (specs.width / 2 - wheelWidth * 0.42), specs.wheelRadius, (front ? 1 : -1) * specs.wheelBase / 2);
      const spin = new THREE.Group();
      pivot.add(spin);
      const tireMesh = mesh(new THREE.CylinderGeometry(specs.wheelRadius, specs.wheelRadius, wheelWidth, quality === 'low' ? 12 : 20), tire, spin, 0, 0, 0);
      tireMesh.rotation.z = Math.PI / 2;
      const rim = mesh(new THREE.CylinderGeometry(specs.wheelRadius * 0.58, specs.wheelRadius * 0.58, wheelWidth * 1.04, quality === 'low' ? 10 : 16), chrome, spin, 0, 0, 0);
      rim.rotation.z = Math.PI / 2;
      const hub = mesh(new THREE.CylinderGeometry(specs.wheelRadius * 0.16, specs.wheelRadius * 0.16, wheelWidth * 1.1, 10), trim, spin, 0, 0, 0);
      hub.rotation.z = Math.PI / 2;
      group.add(pivot);
      wheels.push({ pivot, spin, front });
    }
  }

  let previousSpeed = 0;
  let night = false;
  return {
    group,
    setEnvironment(isNight) {
      night = isNight;
      headlight.emissiveIntensity = isNight ? 2.4 : 0.55;
    },
    update(state, input, delta) {
      group.position.set(state.x, 0.09, state.z);
      group.rotation.y = state.heading;
      const acceleration = delta > 0 ? (state.speed - previousSpeed) / delta : 0;
      previousSpeed = state.speed;
      const speedRatio = Math.min(1, Math.abs(state.speed) / (specs.topSpeedKmh / 3.6));
      bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, clamp(acceleration * -0.004, -0.035, 0.035), 0.12);
      bodyPivot.rotation.z = THREE.MathUtils.lerp(bodyPivot.rotation.z, -state.steering * speedRatio * 0.16, 0.12);
      bodyPivot.position.y = Math.sin(state.wheelSpin * 1.7) * speedRatio * 0.012;
      for (const wheel of wheels) {
        if (wheel.front) wheel.pivot.rotation.y = state.steering;
        wheel.spin.rotation.x = state.wheelSpin;
      }
      taillight.emissiveIntensity = input.brake > 0 || input.reverse > 0 || input.handbrake ? 2.8 : night ? 1.15 : 0.45;
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>();
      group.traverse((object) => {
        if (object instanceof THREE.Mesh) geometries.add(object.geometry);
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      group.removeFromParent();
    },
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
