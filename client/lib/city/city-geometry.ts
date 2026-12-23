import * as THREE from 'three';
import { createRandom } from '../../../shared/rng';
import { projectCityPoint, type CityBuilding, type CityDestination, type CityDistrictData, type CityPoint, type CityRoad } from '../../../shared/city';
import { GeometryBatch, rgb, variedRgb, type Rgb } from './geometry-batch';
import { RoadNetworkManager } from './road-network';
import { cityRoadWidth } from './road-rules';

export type CityQuality = 'high' | 'medium' | 'low';

export interface CityRenderBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CityGeometryResult {
  group: THREE.Group;
  markerMeshes: THREE.InstancedMesh[];
  destinationIds: string[];
  bounds: CityRenderBounds;
  triangles: number;
  materials: {
    roads: THREE.MeshStandardMaterial;
    windows: THREE.MeshStandardMaterial;
    lights: THREE.MeshStandardMaterial;
    ground: THREE.MeshStandardMaterial;
  };
}

interface BatchSet {
  areas: GeometryBatch;
  roads: GeometryBatch;
  sidewalks: GeometryBatch;
  markings: GeometryBatch;
  buildings: GeometryBatch;
  windows: GeometryBatch;
  details: GeometryBatch;
  greenery: GeometryBatch;
  furniture: GeometryBatch;
  lights: GeometryBatch;
}

const AREA_COLORS: Record<string, string> = {
  water: '#4d7482',
  park: '#5f7b58',
  grass: '#78866a',
  pitch: '#67836a',
};

const FACADE_COLORS = ['#8c5f4d', '#9b6f5d', '#b4a58e', '#8f9290', '#c0b9a8', '#6f7f82', '#a77b62', '#7d746b'];

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function roadWidth(road: CityRoad): number {
  return cityRoadWidth(road.highway);
}

function makeBounds(data: CityDistrictData): CityRenderBounds {
  const [south, west, north, east] = data.bounds;
  const corners = [[west, south], [east, south], [east, north], [west, north]].map(([lon, lat]) => projectCityPoint(lon, lat, data.projection));
  const xs = corners.map((point) => point.x);
  const zs = corners.map((point) => point.z);
  return {
    minX: Math.min(...xs) - 140,
    maxX: Math.max(...xs) + 140,
    minZ: Math.min(...zs) - 140,
    maxZ: Math.max(...zs) + 140,
  };
}

function insideBounds(point: CityPoint, bounds: CityRenderBounds, margin = 0): boolean {
  return point.x >= bounds.minX - margin && point.x <= bounds.maxX + margin && point.z >= bounds.minZ - margin && point.z <= bounds.maxZ + margin;
}

function segmentVisible(a: CityPoint, b: CityPoint, bounds: CityRenderBounds): boolean {
  return insideBounds(a, bounds) || insideBounds(b, bounds) || insideBounds({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, bounds);
}

function pointsFor(ids: number[], nodes: Map<number, CityPoint>): CityPoint[] {
  return ids.map((id) => nodes.get(id)).filter((point): point is CityPoint => Boolean(point));
}

function polygonArea(points: CityPoint[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length];
    area += points[index].x * next.z - next.x * points[index].z;
  }
  return Math.abs(area / 2);
}

function polygonCenter(points: CityPoint[]): CityPoint {
  const sum = points.reduce((result, point) => ({ x: result.x + point.x, z: result.z + point.z }), { x: 0, z: 0 });
  return { x: sum.x / points.length, z: sum.z / points.length };
}

function scalePolygon(points: CityPoint[], center: CityPoint, scale: number): CityPoint[] {
  return points.map((point) => ({ x: center.x + (point.x - center.x) * scale, z: center.z + (point.z - center.z) * scale }));
}

function distanceToSegment(point: CityPoint, start: CityPoint, end: CityPoint): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  if (dx === 0 && dz === 0) return Math.hypot(point.x - start.x, point.z - start.z);
  const ratio = clamp(((point.x - start.x) * dx + (point.z - start.z) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(point.x - start.x - ratio * dx, point.z - start.z - ratio * dz);
}

function simplifyPoints(points: CityPoint[], tolerance: number): CityPoint[] {
  if (points.length <= 4) return points;
  const closed = points[0].x === points[points.length - 1].x && points[0].z === points[points.length - 1].z;
  const source = closed ? points.slice(0, -1) : points;
  if (source.length <= 4) return points;
  const simplifyOpen = (items: CityPoint[]): CityPoint[] => {
    if (items.length <= 2) return items;
    let maximum = 0;
    let index = 0;
    for (let current = 1; current < items.length - 1; current += 1) {
      const distance = distanceToSegment(items[current], items[0], items[items.length - 1]);
      if (distance > maximum) {
        maximum = distance;
        index = current;
      }
    }
    if (maximum <= tolerance) return [items[0], items[items.length - 1]];
    const left = simplifyOpen(items.slice(0, index + 1));
    const right = simplifyOpen(items.slice(index));
    return [...left.slice(0, -1), ...right];
  };
  const simplified = simplifyOpen([...source, source[0]]);
  return simplified.length >= 4 ? simplified : points;
}

function pointInPolygon(point: CityPoint, polygon: CityPoint[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index];
    const b = polygon[previous];
    if ((a.z > point.z) !== (b.z > point.z) && point.x < (b.x - a.x) * (point.z - a.z) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function randomPointInPolygon(polygon: CityPoint[], random: () => number): CityPoint | null {
  const xs = polygon.map((point) => point.x);
  const zs = polygon.map((point) => point.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const point = { x: minX + random() * (maxX - minX), z: minZ + random() * (maxZ - minZ) };
    if (pointInPolygon(point, polygon)) return point;
  }
  return null;
}

function offsetPoint(point: CityPoint, direction: CityPoint, distance: number): CityPoint {
  const length = Math.hypot(direction.x, direction.z) || 1;
  return { x: point.x - direction.z / length * distance, z: point.z + direction.x / length * distance };
}

function interpolate(a: CityPoint, b: CityPoint, ratio: number): CityPoint {
  return { x: a.x + (b.x - a.x) * ratio, z: a.z + (b.z - a.z) * ratio };
}

function facadeColor(building: CityBuilding, random: () => number): Rgb {
  const material = building.material.toLowerCase();
  let base = FACADE_COLORS[Math.floor(random() * FACADE_COLORS.length)];
  if (material.includes('brick')) base = '#8d5949';
  else if (material.includes('concrete')) base = '#a3a39b';
  else if (material.includes('glass')) base = '#607d88';
  else if (material.includes('stone')) base = '#b7ad99';
  else if (material.includes('metal')) base = '#737d80';
  else if (building.kind === 'office' || building.kind === 'commercial') base = random() > 0.45 ? '#7b9298' : '#b7b5aa';
  else if (building.kind === 'warehouse' || building.kind === 'industrial') base = '#7d7165';
  return variedRgb(base, random, 0.12);
}

function addWindows(batch: GeometryBatch, points: CityPoint[], baseY: number, height: number, random: () => number, quality: CityQuality): void {
  const center = polygonCenter(points);
  const floorCount = clamp(Math.floor(height / 3.1), 1, quality === 'high' ? 12 : quality === 'medium' ? 7 : 3);
  const maximum = quality === 'high' ? 64 : quality === 'medium' ? 26 : 8;
  let count = 0;
  for (let edgeIndex = 0; edgeIndex < points.length - 1 && count < maximum; edgeIndex += 1) {
    const a = points[edgeIndex];
    const b = points[edgeIndex + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 3) continue;
    const columns = Math.min(quality === 'high' ? 8 : quality === 'medium' ? 4 : 2, Math.max(1, Math.floor(length / 3.4)));
    const midpoint = interpolate(a, b, 0.5);
    const outwardLength = Math.hypot(midpoint.x - center.x, midpoint.z - center.z) || 1;
    const outward = { x: (midpoint.x - center.x) / outwardLength, z: (midpoint.z - center.z) / outwardLength };
    for (let floor = 0; floor < floorCount && count < maximum; floor += 1) {
      const y = baseY + 1.55 + floor * 3.05;
      if (y > baseY + height - 0.65) continue;
      for (let column = 0; column < columns && count < maximum; column += 1) {
        const point = interpolate(a, b, (column + 1) / (columns + 1));
        const lit = random() > 0.86;
        const color = lit ? rgb('#d7b878') : variedRgb('#8fa9b1', random, 0.12);
        batch.addVerticalQuad([point.x + outward.x * 0.09, y, point.z + outward.z * 0.09], { x: dx, z: dz }, 1.12, 1.38, color);
        count += 1;
      }
    }
  }
}

function addFacadeBands(batch: GeometryBatch, points: CityPoint[], baseY: number, height: number, random: () => number): void {
  const center = polygonCenter(points);
  const floors = Math.min(7, Math.max(1, Math.floor(height / 3.1)));
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 4) continue;
    const midpoint = interpolate(a, b, 0.5);
    const outwardLength = Math.hypot(midpoint.x - center.x, midpoint.z - center.z) || 1;
    const outward = { x: (midpoint.x - center.x) / outwardLength, z: (midpoint.z - center.z) / outwardLength };
    for (let floor = 1; floor < floors; floor += 1) {
      const y = baseY + floor * 3.05;
      if (y > baseY + height - 0.45) continue;
      batch.addVerticalQuad([midpoint.x + outward.x * 0.07, y, midpoint.z + outward.z * 0.07], { x: dx, z: dz }, length * 0.96, 0.13, variedRgb('#c4b69e', random, 0.05));
    }
  }
}

function addStorefronts(windows: GeometryBatch, details: GeometryBatch, points: CityPoint[], random: () => number): void {
  const center = polygonCenter(points);
  const edges = points.slice(0, -1).map((a, index) => ({ a, b: points[index + 1] })).sort((first, second) => {
    const firstLength = Math.hypot(first.b.x - first.a.x, first.b.z - first.a.z);
    const secondLength = Math.hypot(second.b.x - second.a.x, second.b.z - second.a.z);
    return secondLength - firstLength;
  }).slice(0, 2);
  for (const { a, b } of edges) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 6) continue;
    const midpoint = interpolate(a, b, 0.5);
    const outwardLength = Math.hypot(midpoint.x - center.x, midpoint.z - center.z) || 1;
    const outward = { x: (midpoint.x - center.x) / outwardLength, z: (midpoint.z - center.z) / outwardLength };
    const unit = { x: dx / length, z: dz / length };
    const columns = Math.min(3, Math.max(1, Math.floor(length / 5)));
    for (let column = 0; column < columns; column += 1) {
      const point = interpolate(a, b, (column + 1) / (columns + 1));
      const glass = variedRgb(random() > 0.5 ? '#405c64' : '#78949a', random, 0.1);
      windows.addVerticalQuad([point.x + outward.x * 0.11, 1.65, point.z + outward.z * 0.11], { x: dx, z: dz }, 2.35, 2.15, glass);
      const awning = variedRgb(random() > 0.5 ? '#5c4b3e' : '#684b4b', random, 0.08);
      const left = { x: point.x - unit.x * 1.35, z: point.z - unit.z * 1.35 };
      const right = { x: point.x + unit.x * 1.35, z: point.z + unit.z * 1.35 };
      details.addQuad(
        [left.x + outward.x * 0.12, 3.05, left.z + outward.z * 0.12],
        [right.x + outward.x * 0.12, 3.05, right.z + outward.z * 0.12],
        [right.x + outward.x * 0.85, 2.72, right.z + outward.z * 0.85],
        [left.x + outward.x * 0.85, 2.72, left.z + outward.z * 0.85],
        awning,
      );
    }
  }
}

function addWaterTower(batch: GeometryBatch, center: CityPoint, y: number, random: () => number): void {
  const wood = variedRgb('#705343', random, 0.08);
  const metal = rgb('#4c4b45');
  const radius = 1.5 + random() * 0.65;
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    batch.addBox(center.x + dx * radius * 0.65, y, center.z + dz * radius * 0.65, 0.16, 2.2, 0.16, metal);
  }
  batch.addCylinder(center.x, y + 2.1, center.z, radius, 2.8, wood, 10, variedRgb('#806047', random, 0.06));
  batch.addCone(center.x, y + 4.9, center.z, radius * 1.08, 1.1, metal, 10);
}

function addBuilding(batches: BatchSet, building: CityBuilding, nodes: Map<number, CityPoint>, quality: CityQuality): void {
  const raw = pointsFor(building.nodes, nodes);
  if (raw.length < 3) return;
  const points = simplifyPoints(raw, quality === 'high' ? 0.22 : quality === 'medium' ? 0.4 : 0.65);
  if (points.length < 3 || polygonArea(points) < 12) return;
  const random = createRandom(`city-building-${building.id}`);
  const center = polygonCenter(points);
  const height = clamp(building.height, 2.8, 320);
  const facade = facadeColor(building, random);
  const roof = variedRgb(building.kind === 'office' ? '#777f7d' : '#665f55', random, 0.08);
  const plinth = variedRgb('#5f5b53', random, 0.05);
  batches.buildings.addPrism(scalePolygon(points, center, 1.018), 0.08, 0.62, plinth, plinth);
  const setback = height > 48 && random() > 0.32;
  const lowerHeight = setback ? height * (0.64 + random() * 0.16) : height;
  batches.buildings.addPrism(points, 0.65, Math.max(0.5, lowerHeight - 0.65), facade, roof);
  let topPoints = points;
  if (setback) {
    topPoints = scalePolygon(points, center, 0.72 + random() * 0.16);
    batches.buildings.addPrism(topPoints, lowerHeight, height - lowerHeight, variedRgb('#8b9290', random, 0.1), roof);
  }
  const cornice = scalePolygon(topPoints, center, 1.035);
  batches.details.addPrism(cornice, height - 0.28, 0.32, variedRgb('#c0b49d', random, 0.06), roof);
  addWindows(batches.windows, points, 0.65, Math.max(0.5, lowerHeight - 0.65), random, quality);
  if (setback) addWindows(batches.windows, topPoints, lowerHeight, height - lowerHeight, random, quality);
  if (quality !== 'low' && height < 70 && !['office', 'commercial'].includes(building.kind) && random() > 0.35) {
    addFacadeBands(batches.details, points, 0.65, Math.max(0.5, lowerHeight - 0.65), random);
  }
  if (quality !== 'low' && height > 4 && height < 45 && (['retail', 'commercial', 'office'].includes(building.kind) || random() > 0.72)) {
    addStorefronts(batches.windows, batches.details, points, random);
  }
  if (random() > 0.42) {
    const width = Math.max(1.2, (Math.max(...points.map((point) => point.x)) - Math.min(...points.map((point) => point.x))) * 0.22);
    const depth = Math.max(1.2, (Math.max(...points.map((point) => point.z)) - Math.min(...points.map((point) => point.z))) * 0.22);
    batches.details.addBox(center.x, height, center.z, width, 1.2 + random() * 2.4, depth, roof, random() * Math.PI);
  }
  if ((building.kind === 'residential' || building.kind === 'apartments') && height < 48 && random() > 0.78) {
    addWaterTower(batches.details, center, height + 0.2, random);
  }
  if (height > 125) {
    batches.details.addCylinder(center.x, height, center.z, 0.16, 10 + random() * 12, rgb('#555d5d'), 6);
    batches.lights.addCylinder(center.x, height + 10, center.z, 0.32, 0.45, rgb('#d36b4f'), 6);
  }
}

function addTree(batches: BatchSet, point: CityPoint, random: () => number, scale = 1): void {
  const trunk = variedRgb('#65503b', random, 0.08);
  const leaves = variedRgb(random() > 0.5 ? '#405f43' : '#55734b', random, 0.14);
  batches.greenery.addCylinder(point.x, 0.05, point.z, 0.18 * scale, 2.4 * scale, trunk, 6);
  batches.greenery.addCone(point.x, 2.1 * scale, point.z, 1.65 * scale, 3.4 * scale, leaves, 7);
  batches.greenery.addCone(point.x, 3.5 * scale, point.z, 1.25 * scale, 2.6 * scale, leaves, 7);
}

function addLamp(batches: BatchSet, point: CityPoint, direction: CityPoint, random: () => number): void {
  const metal = rgb('#414b4b');
  batches.furniture.addCylinder(point.x, 0.05, point.z, 0.11, 5.2, metal, 6);
  const arm = offsetPoint(point, direction, 0.75);
  batches.furniture.addBox(arm.x, 5.05, arm.z, 1.5, 0.12, 0.12, metal, Math.atan2(direction.z, direction.x));
  batches.lights.addCylinder(arm.x, 4.85, arm.z, 0.28, 0.35, variedRgb('#e5c77e', random, 0.05), 8);
}

function addHydrant(batches: BatchSet, point: CityPoint): void {
  const red = rgb('#a34f3e');
  batches.furniture.addCylinder(point.x, 0.05, point.z, 0.24, 0.72, red, 8);
  batches.furniture.addBox(point.x, 0.42, point.z, 0.85, 0.16, 0.18, red);
  batches.furniture.addCone(point.x, 0.77, point.z, 0.28, 0.22, red, 8);
}

function addRoadMarkings(batch: GeometryBatch, a: CityPoint, b: CityPoint, road: CityRoad, y: number): void {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  if (length < 5 || ['residential', 'unclassified', 'service', 'living_street', 'pedestrian'].includes(road.highway)) return;
  const direction = { x: b.x - a.x, z: b.z - a.z };
  const color = rgb(['primary', 'trunk', 'motorway'].includes(road.highway) ? '#d7bd78' : '#d9d9ce');
  const dash = (start: CityPoint, end: CityPoint, width: number) => batch.addRibbon(start, end, width, y, color);
  const pieces = Math.floor(length / 8);
  for (let index = 0; index < pieces; index += 1) {
    const start = interpolate(a, b, index / pieces);
    const end = interpolate(a, b, Math.min(1, (index + 0.48) / pieces));
    dash(start, end, 0.13);
  }
  if (road.lanes > 1) {
    for (const side of [-1, 1]) {
      const offsetA = offsetPoint(a, direction, side * roadWidth(road) * 0.24);
      const offsetB = offsetPoint(b, direction, side * roadWidth(road) * 0.24);
      for (let index = 0; index < pieces; index += 1) {
        dash(interpolate(offsetA, offsetB, index / pieces), interpolate(offsetA, offsetB, Math.min(1, (index + 0.42) / pieces)), 0.1);
      }
    }
  }
}

function addCrosswalk(batch: GeometryBatch, node: CityPoint, neighbor: CityPoint, road: CityRoad, y: number): void {
  if (['service', 'pedestrian', 'living_street'].includes(road.highway)) return;
  const direction = { x: neighbor.x - node.x, z: neighbor.z - node.z };
  const length = Math.hypot(direction.x, direction.z);
  if (length < 5) return;
  const unit = { x: direction.x / length, z: direction.z / length };
  const center = { x: node.x + unit.x * 5.5, z: node.z + unit.z * 5.5 };
  const width = Math.min(roadWidth(road) * 0.82, 12);
  for (let index = -2; index <= 2; index += 1) {
    const offset = offsetPoint(center, direction, index * width / 5);
    const a = { x: offset.x - unit.x * 1.3, z: offset.z - unit.z * 1.3 };
    const b = { x: offset.x + unit.x * 1.3, z: offset.z + unit.z * 1.3 };
    batch.addRibbon(a, b, 0.42, y, rgb('#e5e2d5'));
  }
}

function addRoad(batches: BatchSet, road: CityRoad, nodes: Map<number, CityPoint>, bounds: CityRenderBounds, random: () => number): void {
  const width = roadWidth(road);
  const elevation = road.bridge ? 2.8 + road.layer * 1.5 : 0;
  if (road.tunnel) return;
  for (let index = 0; index < road.nodes.length - 1; index += 1) {
    const a = nodes.get(road.nodes[index]);
    const b = nodes.get(road.nodes[index + 1]);
    if (!a || !b || !segmentVisible(a, b, bounds)) continue;
    const direction = { x: b.x - a.x, z: b.z - a.z };
    const length = Math.hypot(direction.x, direction.z);
    if (length < 0.1) continue;
    if (road.highway === 'pedestrian') {
      batches.sidewalks.addRibbon(a, b, width, 0.055 + elevation, variedRgb('#9b9282', random, 0.08));
      continue;
    }
    batches.sidewalks.addRibbon(a, b, width + 3.4, 0.025 + elevation, variedRgb('#b2aca0', random, 0.06));
    batches.roads.addRibbon(a, b, width, 0.055 + elevation, variedRgb(road.highway === 'service' ? '#555751' : '#414749', random, 0.06));
    for (const side of [-1, 1]) {
      const curbA = offsetPoint(a, direction, side * (width / 2 + 0.22));
      const curbB = offsetPoint(b, direction, side * (width / 2 + 0.22));
      batches.sidewalks.addRibbon(curbA, curbB, 0.28, 0.08 + elevation, rgb('#d2c9b7'));
    }
    addRoadMarkings(batches.markings, a, b, road, 0.075 + elevation);
    if (road.bridge && length > 20) {
      const supports = Math.floor(length / 38);
      for (let support = 1; support <= supports; support += 1) {
        const point = interpolate(a, b, support / (supports + 1));
        batches.furniture.addBox(point.x, 0, point.z, 1.1, elevation, 1.1, rgb('#77766d'));
      }
    }
    if (length > 14 && random() > 0.7) {
      const point = interpolate(a, b, 0.25 + random() * 0.5);
      const side = random() > 0.5 ? 1 : -1;
      const treePoint = offsetPoint(point, direction, side * (width / 2 + 2.4));
      addTree(batches, treePoint, random, 0.72 + random() * 0.35);
    }
    if (['primary', 'secondary', 'trunk', 'motorway'].includes(road.highway) && length > 28 && random() > 0.42) {
      const point = interpolate(a, b, 0.2 + random() * 0.6);
      addLamp(batches, offsetPoint(point, direction, width / 2 + 1.8), direction, random);
    }
    if (length > 18 && random() > 0.91) {
      addHydrant(batches, offsetPoint(interpolate(a, b, random()), direction, width / 2 + 1.7));
    }
  }
}

function addArea(batches: BatchSet, area: CityDistrictData['areas'][number], nodes: Map<number, CityPoint>, random: () => number, quality: CityQuality): void {
  const points = pointsFor(area.nodes, nodes);
  if (points.length < 3) return;
  batches.areas.addFlatPolygon(points, area.kind === 'water' ? -0.02 : 0.005, rgb(AREA_COLORS[area.kind]));
  if (area.kind === 'water') {
    for (let index = 0; index < points.length - 1; index += 1) {
      batches.sidewalks.addRibbon(points[index], points[index + 1], 0.85, 0.015, rgb('#b9b49f'));
    }
    return;
  }
  const count = quality === 'high' ? 18 : quality === 'medium' ? 10 : 4;
  for (let index = 0; index < count; index += 1) {
    const point = randomPointInPolygon(points, random);
    if (point) addTree(batches, point, random, 0.7 + random() * 0.55);
  }
  if (area.kind === 'park') {
    for (let index = 0; index < 2; index += 1) {
      const start = randomPointInPolygon(points, random);
      const end = randomPointInPolygon(points, random);
      if (start && end && pointInPolygon(interpolate(start, end, 0.5), points)) {
        batches.sidewalks.addRibbon(start, end, 1.15, 0.035, rgb('#b8aa8e'));
      }
    }
    for (let index = 0; index < 3; index += 1) {
      const point = randomPointInPolygon(points, random);
      if (!point) continue;
      const color = variedRgb('#76604a', random, 0.08);
      batches.furniture.addBox(point.x, 0.35, point.z, 2.4, 0.18, 0.65, color, random() * Math.PI);
      batches.furniture.addBox(point.x - 0.8, 0.05, point.z, 0.15, 0.35, 0.5, rgb('#4c4b45'));
      batches.furniture.addBox(point.x + 0.8, 0.05, point.z, 0.15, 0.35, 0.5, rgb('#4c4b45'));
    }
  }
}

function createMarkers(destinations: CityDestination[]): { group: THREE.Group; meshes: THREE.InstancedMesh[]; ids: string[] } {
  const group = new THREE.Group();
  const ids = destinations.map((destination) => destination.id);
  const pinGeometry = new THREE.ConeGeometry(1.45, 5.2, 8);
  const ringGeometry = new THREE.RingGeometry(2.5, 3.15, 20);
  const pinMaterial = new THREE.MeshStandardMaterial({ color: '#c6a15b', emissive: '#5c4322', emissiveIntensity: 0.35, roughness: 0.45 });
  const ringMaterial = new THREE.MeshBasicMaterial({ color: '#e2c77e', side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
  const pins = new THREE.InstancedMesh(pinGeometry, pinMaterial, Math.max(1, destinations.length));
  const rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, Math.max(1, destinations.length));
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  destinations.forEach((destination, index) => {
    matrix.compose(new THREE.Vector3(destination.x, 3.1, destination.z), quaternion, scale);
    pins.setMatrixAt(index, matrix);
    const ringQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    matrix.compose(new THREE.Vector3(destination.x, 0.18, destination.z), ringQuaternion, scale);
    rings.setMatrixAt(index, matrix);
    pins.setColorAt(index, new THREE.Color(destination.kind === 'property' ? '#8fb39a' : '#c6a15b'));
    rings.setColorAt(index, new THREE.Color(destination.kind === 'property' ? '#a8d0b4' : '#e2c77e'));
  });
  pins.count = destinations.length;
  rings.count = destinations.length;
  pins.instanceMatrix.needsUpdate = true;
  rings.instanceMatrix.needsUpdate = true;
  if (pins.instanceColor) pins.instanceColor.needsUpdate = true;
  if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
  pins.userData.destinationIds = ids;
  rings.userData.destinationIds = ids;
  pins.frustumCulled = false;
  rings.frustumCulled = false;
  group.add(pins, rings);
  return { group, meshes: [pins, rings], ids };
}

export function generateCityGeometry(data: CityDistrictData, destinations: CityDestination[], quality: CityQuality): CityGeometryResult {
  const group = new THREE.Group();
  group.name = `city-${data.id}`;
  const nodes = new Map<number, CityPoint>(data.nodes.map(([id, x, z]) => [id, { x, z }]));
  const bounds = makeBounds(data);
  const batches: BatchSet = {
    areas: new GeometryBatch(), roads: new GeometryBatch(), sidewalks: new GeometryBatch(), markings: new GeometryBatch(),
    buildings: new GeometryBatch(), windows: new GeometryBatch(), details: new GeometryBatch(), greenery: new GeometryBatch(),
    furniture: new GeometryBatch(), lights: new GeometryBatch(),
  };
  const random = createRandom(`city-district-${data.id}`);
  for (const area of data.areas) addArea(batches, area, nodes, random, quality);
  for (const road of data.roads) addRoad(batches, road, nodes, bounds, random);
  for (const building of data.buildings) addBuilding(batches, building, nodes, quality);
  const network = new RoadNetworkManager(data);
  const roadById = new Map(data.roads.map((road) => [road.id, road]));
  const crosswalkRoads = new Set<string>();
  for (const node of network.nodes.values()) {
    if (!insideBounds(node, bounds) || network.degree(node.id) < 3) continue;
    for (const edge of network.getEdges(node.id)) {
      const key = `${node.id}:${edge.roadId}`;
      if (crosswalkRoads.has(key)) continue;
      crosswalkRoads.add(key);
      const neighbor = network.getNode(edge.to);
      const road = roadById.get(edge.roadId);
      if (neighbor && road) addCrosswalk(batches.markings, node, neighbor, road, 0.09);
    }
  }
  const groundMaterial = new THREE.MeshStandardMaterial({ color: '#8e9387', roughness: 1 });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(6500, 6500),
    groundMaterial,
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  group.add(ground);
  const materials: THREE.Material[] = [
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.18, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: '#5b4626', emissiveIntensity: 0.32, side: THREE.DoubleSide }),
  ];
  const meshes = [
    batches.areas.build(materials[0]), batches.roads.build(materials[1]), batches.sidewalks.build(materials[2]),
    batches.markings.build(materials[3]), batches.buildings.build(materials[4]), batches.windows.build(materials[5]),
    batches.details.build(materials[6]), batches.greenery.build(materials[7]), batches.furniture.build(materials[8]),
    batches.lights.build(materials[9]),
  ];
  meshes.forEach((mesh) => {
    mesh.castShadow = quality === 'high' && (mesh === meshes[4] || mesh === meshes[6] || mesh === meshes[7]);
    mesh.receiveShadow = quality === 'high';
    group.add(mesh);
  });
  const markers = createMarkers(destinations);
  group.add(markers.group);
  const triangles = Object.values(batches).reduce((total, batch) => total + batch.triangleCount, 0);
  return {
    group,
    markerMeshes: markers.meshes,
    destinationIds: markers.ids,
    bounds,
    triangles,
    materials: {
      roads: materials[1] as THREE.MeshStandardMaterial,
      windows: materials[5] as THREE.MeshStandardMaterial,
      lights: materials[9] as THREE.MeshStandardMaterial,
      ground: groundMaterial,
    },
  };
}

export function disposeCityGeometry(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh) {
      geometries.add(object.geometry);
      const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
      objectMaterials.forEach((material) => {
        materials.add(material);
        if ('map' in material && material.map) textures.add(material.map);
      });
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
  group.removeFromParent();
}
