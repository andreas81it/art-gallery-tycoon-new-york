import * as THREE from 'three';
import { VEHICLE_CATALOG_BY_KEY, type VehicleCatalogItem, type VehicleCatalogKey } from '../../../shared/vehicle';
import type { TransportMode } from '../../../shared/transport';
import type { CityQuality } from './city-geometry';
import { createVehicleModel } from './vehicle-model';
import type { VehicleControlInput, VehicleMotionState } from './vehicle-controller';

export interface TransportModel {
  group: THREE.Group;
  specs: VehicleCatalogItem;
  update: (state: VehicleMotionState, input: VehicleControlInput, delta: number) => void;
  setEnvironment?: (night: boolean) => void;
  dispose: () => void;
}

function hash(value: string): number {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) result = (result * 31 + value.charCodeAt(index)) >>> 0;
  return result;
}

function taxiSign(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const baseMaterial = new THREE.MeshStandardMaterial({ color: '#2b2b27', metalness: 0.35, roughness: 0.42 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.28), baseMaterial);
  base.position.y = 1.58;
  group.add(base);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f7e8ad';
  context.fillRect(0, 0, 256, 96);
  context.strokeStyle = '#29291f';
  context.lineWidth = 6;
  context.strokeRect(3, 3, 250, 90);
  context.fillStyle = '#171915';
  context.font = 'bold 58px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('TAXI', 128, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(material);
  sprite.position.y = 1.88;
  sprite.scale.set(0.95, 0.36, 1);
  group.add(sprite);
  return {
    group,
    dispose() {
      base.geometry.dispose();
      baseMaterial.dispose();
      texture.dispose();
      material.dispose();
      group.removeFromParent();
    },
  };
}

export function createTransportModel(mode: TransportMode, quality: CityQuality, tripId: string, personal?: { catalogKey: VehicleCatalogKey; color: string }): TransportModel {
  const chauffeurKeys: VehicleCatalogKey[] = ['luxury', 'executive', 'suv'];
  const catalogKey = mode === 'automatic' && personal
    ? personal.catalogKey
    : mode === 'taxi'
      ? 'executive'
      : chauffeurKeys[hash(tripId) % chauffeurKeys.length];
  const baseSpecs = VEHICLE_CATALOG_BY_KEY[catalogKey];
  const specs: VehicleCatalogItem = mode === 'automatic' && personal
    ? baseSpecs
    : { ...baseSpecs, topSpeedKmh: mode === 'taxi' ? 135 : 180, acceleration: mode === 'taxi' ? 3.1 : 3.8 };
  const color = mode === 'automatic' && personal ? personal.color : mode === 'taxi' ? '#f2c230' : '#20242a';
  const model = createVehicleModel(specs, color, quality);
  const sign = mode === 'taxi' ? taxiSign() : null;
  if (sign) model.group.add(sign.group);
  return {
    group: model.group,
    specs,
    update: model.update,
    setEnvironment: model.setEnvironment,
    dispose() {
      sign?.dispose();
      model.dispose();
    },
  };
}
