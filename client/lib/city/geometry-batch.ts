import * as THREE from 'three';
import type { CityPoint } from '../../../shared/city';

export type Vec3 = readonly [number, number, number];
export type Rgb = readonly [number, number, number];

export function rgb(value: string | THREE.Color): Rgb {
  const color = value instanceof THREE.Color ? value : new THREE.Color(value);
  return [color.r, color.g, color.b];
}

export function variedRgb(value: string, random: () => number, lightness = 0.08): Rgb {
  const color = new THREE.Color(value);
  color.offsetHSL((random() - 0.5) * 0.025, (random() - 0.5) * 0.08, (random() - 0.5) * lightness);
  return rgb(color);
}

function samePoint(a: CityPoint, b: CityPoint): boolean {
  return Math.abs(a.x - b.x) < 0.0001 && Math.abs(a.z - b.z) < 0.0001;
}

export class GeometryBatch {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private triangles = 0;

  get triangleCount(): number {
    return this.triangles;
  }

  addTriangle(a: Vec3, b: Vec3, c: Vec3, color: Rgb): void {
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const length = Math.hypot(nx, ny, nz);
    if (length < 0.000001) return;
    const normal: Vec3 = [nx / length, ny / length, nz / length];
    for (const point of [a, b, c]) {
      this.positions.push(...point);
      this.normals.push(...normal);
      this.colors.push(...color);
    }
    this.triangles += 1;
  }

  addQuad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Rgb): void {
    this.addTriangle(a, b, c, color);
    this.addTriangle(a, c, d, color);
  }

  private contour(points: CityPoint[]): CityPoint[] {
    if (points.length > 1 && samePoint(points[0], points[points.length - 1])) return points.slice(0, -1);
    return points;
  }

  private faces(points: CityPoint[]): number[][] {
    const contour = this.contour(points);
    if (contour.length < 3) return [];
    return THREE.ShapeUtils.triangulateShape(contour.map((point) => new THREE.Vector2(point.x, point.z)), []);
  }

  addFlatPolygon(points: CityPoint[], y: number, color: Rgb): void {
    const contour = this.contour(points);
    for (const face of this.faces(contour)) {
      const [a, b, c] = face.map((index) => contour[index]);
      this.addTriangle([a.x, y, a.z], [b.x, y, b.z], [c.x, y, c.z], color);
    }
  }

  addPrism(points: CityPoint[], y: number, height: number, sideColor: Rgb, topColor: Rgb = sideColor): void {
    const contour = this.contour(points);
    if (contour.length < 3 || height <= 0) return;
    for (let index = 0; index < contour.length; index += 1) {
      const a = contour[index];
      const b = contour[(index + 1) % contour.length];
      this.addQuad([a.x, y, a.z], [b.x, y, b.z], [b.x, y + height, b.z], [a.x, y + height, a.z], sideColor);
    }
    for (const face of this.faces(contour)) {
      const [a, b, c] = face.map((index) => contour[index]);
      this.addTriangle([a.x, y + height, a.z], [b.x, y + height, b.z], [c.x, y + height, c.z], topColor);
    }
  }

  addBox(x: number, y: number, z: number, width: number, height: number, depth: number, color: Rgb, rotationY = 0): void {
    const cosine = Math.cos(rotationY);
    const sine = Math.sin(rotationY);
    const point = (dx: number, dy: number, dz: number): Vec3 => [
      x + dx * cosine + dz * sine,
      y + dy,
      z - dx * sine + dz * cosine,
    ];
    const halfWidth = width / 2;
    const halfDepth = depth / 2;
    const bottom = [
      point(-halfWidth, 0, -halfDepth), point(halfWidth, 0, -halfDepth),
      point(halfWidth, 0, halfDepth), point(-halfWidth, 0, halfDepth),
    ];
    const top = [
      point(-halfWidth, height, -halfDepth), point(halfWidth, height, -halfDepth),
      point(halfWidth, height, halfDepth), point(-halfWidth, height, halfDepth),
    ];
    this.addQuad(bottom[0], bottom[1], top[1], top[0], color);
    this.addQuad(bottom[1], bottom[2], top[2], top[1], color);
    this.addQuad(bottom[2], bottom[3], top[3], top[2], color);
    this.addQuad(bottom[3], bottom[0], top[0], top[3], color);
    this.addQuad(top[0], top[1], top[2], top[3], color);
    this.addQuad(bottom[3], bottom[2], bottom[1], bottom[0], color);
  }

  addCylinder(x: number, y: number, z: number, radius: number, height: number, color: Rgb, segments = 8, topColor: Rgb = color): void {
    const bottom: CityPoint[] = [];
    const top: CityPoint[] = [];
    for (let index = 0; index < segments; index += 1) {
      const angle = index / segments * Math.PI * 2;
      bottom.push({ x: x + Math.cos(angle) * radius, z: z + Math.sin(angle) * radius });
      top.push({ x: x + Math.cos(angle) * radius, z: z + Math.sin(angle) * radius });
    }
    for (let index = 0; index < segments; index += 1) {
      const next = (index + 1) % segments;
      this.addQuad(
        [bottom[index].x, y, bottom[index].z],
        [bottom[next].x, y, bottom[next].z],
        [top[next].x, y + height, top[next].z],
        [top[index].x, y + height, top[index].z],
        color,
      );
      this.addTriangle([x, y + height, z], [top[index].x, y + height, top[index].z], [top[next].x, y + height, top[next].z], topColor);
    }
  }

  addCone(x: number, y: number, z: number, radius: number, height: number, color: Rgb, segments = 8): void {
    const ring: CityPoint[] = [];
    for (let index = 0; index < segments; index += 1) {
      const angle = index / segments * Math.PI * 2;
      ring.push({ x: x + Math.cos(angle) * radius, z: z + Math.sin(angle) * radius });
    }
    for (let index = 0; index < segments; index += 1) {
      const next = (index + 1) % segments;
      this.addTriangle([ring[index].x, y, ring[index].z], [ring[next].x, y, ring[next].z], [x, y + height, z], color);
    }
  }

  addRibbon(a: CityPoint, b: CityPoint, width: number, y: number, color: Rgb): void {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.001) return;
    const nx = -dz / length * width / 2;
    const nz = dx / length * width / 2;
    this.addQuad(
      [a.x + nx, y, a.z + nz],
      [a.x - nx, y, a.z - nz],
      [b.x - nx, y, b.z - nz],
      [b.x + nx, y, b.z + nz],
      color,
    );
  }

  addVerticalQuad(center: Vec3, right: CityPoint, width: number, height: number, color: Rgb): void {
    const length = Math.hypot(right.x, right.z);
    if (length < 0.001) return;
    const rx = right.x / length * width / 2;
    const rz = right.z / length * width / 2;
    this.addQuad(
      [center[0] - rx, center[1] - height / 2, center[2] - rz],
      [center[0] + rx, center[1] - height / 2, center[2] + rz],
      [center[0] + rx, center[1] + height / 2, center[2] + rz],
      [center[0] - rx, center[1] + height / 2, center[2] - rz],
      color,
    );
  }

  build(material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }
}
