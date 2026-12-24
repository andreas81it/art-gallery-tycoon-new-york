import type { CityPoint } from '../../../shared/city';
import { projectCityPoint, type CityDistrictData, type CityDistrictId } from '../../../shared/city';
import type { CityTransportRoutePoint } from '../../../shared/transport';
import type { RoadNetworkManager } from './road-network';
import type { CityRoute } from './route-planner';

export type NavigationInstructionKind = 'depart' | 'left' | 'right' | 'straight' | 'uturn' | 'arrive';

export interface NavigationInstruction {
  kind: NavigationInstructionKind;
  text: string;
  roadName: string;
  atDistance: number;
  point: CityPoint;
}

export interface CityNavigation {
  points: CityTransportRoutePoint[];
  instructions: NavigationInstruction[];
  distance: number;
  durationSeconds: number;
}

export interface NavigationProgress {
  traveledDistance: number;
  distanceFromRoute: number;
  instruction: NavigationInstruction | null;
  distanceToInstruction: number;
}

function bearing(from: CityPoint, to: CityPoint): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

function angleDifference(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function turnKind(angle: number): NavigationInstructionKind {
  const degrees = Math.abs(angle * 180 / Math.PI);
  if (degrees > 155) return 'uturn';
  if (degrees < 24) return 'straight';
  return angle > 0 ? 'right' : 'left';
}

function turnLabel(kind: NavigationInstructionKind): string {
  if (kind === 'left') return 'Svolta a sinistra';
  if (kind === 'right') return 'Svolta a destra';
  if (kind === 'uturn') return 'Invertì la marcia';
  return 'Prosegui dritto';
}

export function buildNavigation(route: CityRoute, network: RoadNetworkManager, districtForNode?: (nodeId: number) => CityDistrictId | undefined): CityNavigation {
  const points: CityTransportRoutePoint[] = [];
  let distance = 0;
  let durationSeconds = 0;
  for (let index = 0; index < route.nodes.length; index += 1) {
    const node = network.getNode(route.nodes[index]);
    if (!node) continue;
    const edge = route.edges[Math.max(0, index - 1)];
    if (index > 0) {
      const currentEdge = route.edges[index - 1];
      distance += currentEdge.length;
      durationSeconds += route.distance > 0 ? route.durationSeconds * currentEdge.length / route.distance : 0;
    }
    points.push({
      x: node.x,
      z: node.z,
      lon: node.lon,
      lat: node.lat,
      roadName: edge?.name || 'Accesso stradale',
      distance,
      durationSeconds,
      nodeId: node.id,
      districtId: districtForNode?.(node.id),
    });
  }
  const instructions: NavigationInstruction[] = [];
  const firstRoad = route.edges[0]?.name || 'Accesso stradale';
  if (points[0]) instructions.push({ kind: 'depart', text: `Parti e segui ${firstRoad}`, roadName: firstRoad, atDistance: 0, point: points[0] });
  for (let index = 0; index < route.edges.length - 1; index += 1) {
    const current = route.edges[index];
    const next = route.edges[index + 1];
    const from = network.getNode(current.from);
    const junction = network.getNode(current.to);
    const to = network.getNode(next.to);
    if (!from || !junction || !to) continue;
    const angle = angleDifference(bearing(from, junction), bearing(junction, to));
    const kind = turnKind(angle);
    if (kind === 'straight' && current.name === next.name) continue;
    const atDistance = points[index + 1]?.distance ?? 0;
    const roadName = next.name || current.name;
    instructions.push({
      kind,
      text: `${turnLabel(kind)} su ${roadName}`,
      roadName,
      atDistance,
      point: junction,
    });
  }
  const last = points[points.length - 1];
  if (last) instructions.push({ kind: 'arrive', text: 'Destinazione raggiunta', roadName: '', atDistance: distance, point: last });
  return { points, instructions, distance, durationSeconds };
}

export function navigationFromPoints(points: CityTransportRoutePoint[], distance = points[points.length - 1]?.distance ?? 0, durationSeconds = points[points.length - 1]?.durationSeconds ?? 0): CityNavigation {
  const instructions: NavigationInstruction[] = [];
  const first = points[0];
  const firstRoad = points[1]?.roadName || first?.roadName || 'Accesso stradale';
  if (first) instructions.push({ kind: 'depart', text: `Parti e segui ${firstRoad}`, roadName: firstRoad, atDistance: 0, point: first });
  for (let index = 1; index < points.length - 1; index += 1) {
    const before = points[index - 1];
    const junction = points[index];
    const after = points[index + 1];
    const kind = turnKind(angleDifference(bearing(before, junction), bearing(junction, after)));
    if (kind === 'straight' && junction.roadName === after.roadName) continue;
    instructions.push({
      kind,
      text: `${turnLabel(kind)} su ${after.roadName || junction.roadName}`,
      roadName: after.roadName || junction.roadName,
      atDistance: junction.distance,
      point: junction,
    });
  }
  const last = points[points.length - 1];
  if (last) instructions.push({ kind: 'arrive', text: 'Destinazione raggiunta', roadName: '', atDistance: distance, point: last });
  return { points, instructions, distance, durationSeconds };
}

export function projectNavigationPoints(points: CityTransportRoutePoint[], district: CityDistrictData): CityTransportRoutePoint[] {
  return points.map((point) => ({
    ...point,
    ...projectCityPoint(point.lon, point.lat, district.projection),
  }));
}

export function navigationForDistrict(points: CityTransportRoutePoint[], district: CityDistrictData, distance?: number, durationSeconds?: number): CityNavigation {
  const projected = projectNavigationPoints(points, district);
  return navigationFromPoints(projected, distance ?? points[points.length - 1]?.distance, durationSeconds ?? points[points.length - 1]?.durationSeconds);
}

export function navigationProgress(navigation: CityNavigation, point: CityPoint, traveledHint?: number): NavigationProgress {
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestTraveled = traveledHint ?? 0;
  for (let index = 0; index < navigation.points.length - 1; index += 1) {
    const start = navigation.points[index];
    const end = navigation.points[index + 1];
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const lengthSquared = dx * dx + dz * dz;
    const fraction = lengthSquared > 0 ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared)) : 0;
    const x = start.x + dx * fraction;
    const z = start.z + dz * fraction;
    const distance = Math.hypot(point.x - x, point.z - z);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestTraveled = start.distance + (end.distance - start.distance) * fraction;
    }
  }
  if (traveledHint !== undefined) bestTraveled = Math.max(bestTraveled, traveledHint);
  const instruction = navigation.instructions.find((item) => item.atDistance >= bestTraveled - 4) ?? navigation.instructions[navigation.instructions.length - 1] ?? null;
  return {
    traveledDistance: bestTraveled,
    distanceFromRoute: Number.isFinite(bestDistance) ? bestDistance : 0,
    instruction,
    distanceToInstruction: instruction ? Math.max(0, instruction.atDistance - bestTraveled) : 0,
  };
}

export function interpolationForDistance(navigation: CityNavigation, distance: number): { point: CityTransportRoutePoint; heading: number; segment: number; fraction: number } {
  const target = Math.max(0, Math.min(navigation.distance, distance));
  let segment = Math.max(0, navigation.points.length - 2);
  for (let index = 0; index < navigation.points.length - 1; index += 1) {
    if (target <= navigation.points[index + 1].distance) {
      segment = index;
      break;
    }
  }
  const start = navigation.points[segment];
  const end = navigation.points[Math.min(segment + 1, navigation.points.length - 1)];
  const span = Math.max(0.0001, end.distance - start.distance);
  const fraction = Math.max(0, Math.min(1, (target - start.distance) / span));
  return {
    point: {
      ...start,
      x: start.x + (end.x - start.x) * fraction,
      z: start.z + (end.z - start.z) * fraction,
      lon: start.lon + (end.lon - start.lon) * fraction,
      lat: start.lat + (end.lat - start.lat) * fraction,
      distance: target,
      durationSeconds: start.durationSeconds + (end.durationSeconds - start.durationSeconds) * fraction,
      nodeId: fraction >= 1 ? end.nodeId : start.nodeId,
      districtId: fraction >= 1 ? end.districtId : start.districtId,
    },
    heading: Math.atan2(end.x - start.x, end.z - start.z),
    segment,
    fraction,
  };
}
