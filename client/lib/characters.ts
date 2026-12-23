import * as THREE from 'three';
import { createRandom } from '../../shared/rng';

export type CharacterRole = 'visitor' | 'staff' | 'curator' | 'security';

export interface CharacterOptions {
  seed: string | number;
  role?: CharacterRole;
  primaryColor?: string;
  detail?: 'high' | 'medium';
}

export interface CharacterRig {
  group: THREE.Group;
  body: THREE.Mesh;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftElbow?: THREE.Group;
  rightElbow?: THREE.Group;
  leftKnee?: THREE.Group;
  rightKnee?: THREE.Group;
  baseY: number;
  phase: number;
}

const SKIN_TONES = ['#f0d2b5', '#d9ae88', '#bd8765', '#8f5f45', '#684333', '#e5bd9a'];
const HAIR_COLORS = ['#211b18', '#3b2a20', '#6a4a2f', '#a47b4f', '#c4b09a', '#4a4a4a'];
const CLOTH_COLORS = ['#33465f', '#6f3f4b', '#3f6258', '#7a6242', '#5c496e', '#366b78', '#8a4f32', '#4c5560'];
const TROUSER_COLORS = ['#252c35', '#38332f', '#2e3b3c', '#49424f', '#5a5146'];

function material(color: string, roughness = 0.78, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  meshMaterial: THREE.Material,
  x: number,
  y: number,
  z: number,
  shadow: boolean,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, meshMaterial);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

export function createCharacter(options: CharacterOptions): CharacterRig {
  const random = createRandom(`character:${options.seed}`);
  const detail = options.detail ?? 'high';
  const high = detail === 'high';
  const role = options.role ?? 'visitor';
  const group = new THREE.Group();
  const heightScale = 0.93 + random() * 0.14;
  group.scale.setScalar(heightScale);
  const skin = material(SKIN_TONES[Math.floor(random() * SKIN_TONES.length)], 0.72);
  const hair = material(HAIR_COLORS[Math.floor(random() * HAIR_COLORS.length)], 0.9);
  const cloth = material(options.primaryColor ?? CLOTH_COLORS[Math.floor(random() * CLOTH_COLORS.length)], 0.82);
  const trousers = material(role === 'visitor' ? TROUSER_COLORS[Math.floor(random() * TROUSER_COLORS.length)] : '#29313a', 0.86);
  const shirt = material(role === 'visitor' ? '#e7e0d2' : '#e9e5dc', 0.88);
  const shoes = material('#211f1d', 0.52);
  const dark = material('#272522', 0.65);
  const badge = material('#c7a55b', 0.32, 0.55);
  const radialSegments = high ? 12 : 8;
  const capSegments = high ? 6 : 4;

  const body = addMesh(group, new THREE.CapsuleGeometry(0.17, 0.28, capSegments, radialSegments), cloth, 0, 1.15, 0, true);
  body.scale.set(1, 1, 0.78);
  addMesh(group, new THREE.BoxGeometry(0.115, 0.34, 0.018), shirt, 0, 1.17, 0.145, false);
  addMesh(group, new THREE.CapsuleGeometry(0.14, 0.08, capSegments, radialSegments), trousers, 0, 0.86, 0, true).scale.set(1.05, 1, 0.78);
  addMesh(group, new THREE.CylinderGeometry(0.052, 0.06, 0.1, radialSegments), skin, 0, 1.46, 0, false);

  if (high) {
    const leftLapel = addMesh(group, new THREE.BoxGeometry(0.055, 0.28, 0.022), cloth, -0.065, 1.25, 0.16, false);
    leftLapel.rotation.z = -0.28;
    const rightLapel = addMesh(group, new THREE.BoxGeometry(0.055, 0.28, 0.022), cloth, 0.065, 1.25, 0.16, false);
    rightLapel.rotation.z = 0.28;
    if (role !== 'visitor') addMesh(group, new THREE.BoxGeometry(0.045, 0.065, 0.018), badge, -0.09, 1.22, 0.18, false);
  }
  if (role === 'visitor' && random() > 0.72) {
    const bag = addMesh(group, new THREE.BoxGeometry(0.18, 0.22, 0.08), material('#5b4634', 0.88), 0.23, 0.91, -0.03, false);
    bag.rotation.z = -0.08;
    if (high) {
      const strap = addMesh(group, new THREE.BoxGeometry(0.025, 0.58, 0.018), dark, 0.08, 1.18, 0.16, false);
      strap.rotation.z = -0.42;
    }
  }

  const head = new THREE.Group();
  head.position.set(0, 1.61, 0);
  group.add(head);
  const face = addMesh(head, new THREE.SphereGeometry(0.13, radialSegments, high ? 10 : 8), skin, 0, 0, 0, true);
  face.scale.set(0.88, 1.08, 0.92);
  const hairCap = addMesh(head, new THREE.SphereGeometry(0.134, radialSegments, high ? 8 : 6, 0, Math.PI * 2, 0, Math.PI * 0.56), hair, 0, 0.035, -0.012, false);
  hairCap.scale.set(0.9, 1.02, 0.94);
  if (role === 'security') {
    addMesh(head, new THREE.CylinderGeometry(0.14, 0.15, 0.07, radialSegments), cloth, 0, 0.11, 0, false);
    addMesh(head, new THREE.BoxGeometry(0.19, 0.025, 0.09), dark, 0, 0.075, 0.11, false);
  } else if (high && random() > 0.55) {
    const longHair = addMesh(head, new THREE.BoxGeometry(0.22, 0.2, 0.07), hair, 0, -0.07, -0.09, false);
    longHair.rotation.x = -0.08;
  }
  if (high) {
    const nose = addMesh(head, new THREE.SphereGeometry(0.025, 8, 6), skin, 0, -0.005, 0.12, false);
    nose.scale.set(0.72, 0.9, 1);
    addMesh(head, new THREE.SphereGeometry(0.011, 6, 4), dark, -0.043, 0.025, 0.113, false);
    addMesh(head, new THREE.SphereGeometry(0.011, 6, 4), dark, 0.043, 0.025, 0.113, false);
  }

  function buildArm(side: number): { shoulder: THREE.Group; elbow?: THREE.Group } {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.215, 1.36, 0);
    group.add(shoulder);
    if (high) {
      addMesh(shoulder, new THREE.CapsuleGeometry(0.055, 0.22, capSegments, radialSegments), cloth, 0, -0.15, 0, true);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.31, 0);
      shoulder.add(elbow);
      addMesh(elbow, new THREE.CapsuleGeometry(0.045, 0.2, capSegments, radialSegments), cloth, 0, -0.13, 0, true);
      addMesh(elbow, new THREE.SphereGeometry(0.05, radialSegments, 6), skin, 0, -0.31, 0, false);
      return { shoulder, elbow };
    }
    addMesh(shoulder, new THREE.CapsuleGeometry(0.05, 0.43, capSegments, radialSegments), cloth, 0, -0.28, 0, false);
    return { shoulder };
  }

  function buildLeg(side: number): { hip: THREE.Group; knee?: THREE.Group } {
    const hip = new THREE.Group();
    hip.position.set(side * 0.09, 0.86, 0);
    group.add(hip);
    if (high) {
      addMesh(hip, new THREE.CapsuleGeometry(0.07, 0.26, capSegments, radialSegments), trousers, 0, -0.18, 0, true);
      const knee = new THREE.Group();
      knee.position.set(0, -0.38, 0);
      hip.add(knee);
      addMesh(knee, new THREE.CapsuleGeometry(0.055, 0.28, capSegments, radialSegments), trousers, 0, -0.17, 0, true);
      addMesh(knee, new THREE.BoxGeometry(0.12, 0.08, 0.25), shoes, 0, -0.39, 0.055, true);
      return { hip, knee };
    }
    addMesh(hip, new THREE.CapsuleGeometry(0.065, 0.6, capSegments, radialSegments), trousers, 0, -0.37, 0, true);
    addMesh(hip, new THREE.BoxGeometry(0.12, 0.08, 0.24), shoes, 0, -0.77, 0.05, true);
    return { hip };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  return {
    group,
    body,
    head,
    leftArm: leftArm.shoulder,
    rightArm: rightArm.shoulder,
    leftLeg: leftLeg.hip,
    rightLeg: rightLeg.hip,
    leftElbow: leftArm.elbow,
    rightElbow: rightArm.elbow,
    leftKnee: leftLeg.knee,
    rightKnee: rightLeg.knee,
    baseY: 0,
    phase: random() * Math.PI * 2,
  };
}

export function animateCharacter(rig: CharacterRig, time: number, moving: boolean, intensity = 1): void {
  const cycle = time * 7 + rig.phase;
  const stride = moving ? Math.sin(cycle) * 0.52 * intensity : 0;
  rig.leftLeg.rotation.x = stride;
  rig.rightLeg.rotation.x = -stride;
  rig.leftArm.rotation.x = -stride * 0.72;
  rig.rightArm.rotation.x = stride * 0.72;
  if (rig.leftKnee) rig.leftKnee.rotation.x = Math.max(0, -stride) * 0.72;
  if (rig.rightKnee) rig.rightKnee.rotation.x = Math.max(0, stride) * 0.72;
  if (rig.leftElbow) rig.leftElbow.rotation.x = -0.12 - Math.max(0, stride) * 0.25;
  if (rig.rightElbow) rig.rightElbow.rotation.x = -0.12 - Math.max(0, -stride) * 0.25;
  rig.group.position.y = rig.baseY + (moving ? Math.abs(Math.sin(cycle)) * 0.025 : Math.sin(time * 1.4 + rig.phase) * 0.005);
  rig.head.rotation.y = Math.sin(time * (moving ? 0.8 : 0.45) + rig.phase) * (moving ? 0.08 : 0.16);
  rig.head.rotation.x = moving ? Math.sin(cycle * 0.5) * 0.025 : 0;
  rig.body.scale.y = 1 + Math.sin(time * 1.7 + rig.phase) * 0.006;
}
