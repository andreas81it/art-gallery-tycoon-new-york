import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { animateCharacter, createCharacter, type CharacterRig } from '../client/lib/characters';

function dispose(rig: CharacterRig): void {
  const materials = new Set<THREE.Material>();
  rig.group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
    meshMaterials.forEach((item) => materials.add(item));
  });
  materials.forEach((item) => item.dispose());
}

describe('articulated 3D characters', () => {
  it('builds deterministic human proportions with more detail for staff', () => {
    const staff = createCharacter({ seed: 'employee-1', role: 'staff', detail: 'high' });
    const repeated = createCharacter({ seed: 'employee-1', role: 'staff', detail: 'high' });
    const visitor = createCharacter({ seed: 'visitor-1', role: 'visitor', detail: 'medium' });
    expect(staff.group.scale.x).toBe(repeated.group.scale.x);
    expect(staff.head.position.y).toBe(repeated.head.position.y);
    expect(staff.group.children.length).toBeGreaterThan(visitor.group.children.length);
    expect(staff.leftElbow).toBeDefined();
    expect(staff.leftKnee).toBeDefined();
    staff.group.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(staff.group);
    const height = bounds.max.y - bounds.min.y;
    expect(height).toBeGreaterThan(1.5);
    expect(height).toBeLessThan(2.05);
    dispose(staff);
    dispose(repeated);
    dispose(visitor);
  });

  it('animates limbs, walking bounce and idle breathing', () => {
    const rig = createCharacter({ seed: 'visitor-motion', role: 'visitor', detail: 'high' });
    const initialStride = rig.leftLeg.rotation.x;
    animateCharacter(rig, 0.45, true);
    expect(rig.leftLeg.rotation.x).not.toBe(initialStride);
    expect(rig.rightLeg.rotation.x).toBe(-rig.leftLeg.rotation.x);
    expect(rig.leftArm.rotation.x).not.toBe(0);
    expect(rig.group.position.y).toBeGreaterThanOrEqual(rig.baseY);
    animateCharacter(rig, 1.2, false);
    expect(rig.leftLeg.rotation.x).toBe(0);
    expect(rig.rightArm.rotation.x).toBe(0);
    expect(Math.abs(rig.group.position.y - rig.baseY)).toBeLessThanOrEqual(0.005);
    dispose(rig);
  });
});
