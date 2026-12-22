import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Box, Focus, Rotate3D } from 'lucide-react';
import type { Artwork, ArtworkPlacement, GalleryInstallation, GalleryPlan, GalleryRoom } from '../../shared/types';
import { api } from '../lib/api';
import { artworkRealSize, doorWidthFor, placementPosition, renderWallHeight, type FloorSelection } from '../lib/gallery-placement';

function standard(color: string, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, ...options });
}

function addBox(parent: THREE.Object3D, width: number, height: number, depth: number, color: string, x: number, y: number, z: number, options: THREE.MeshStandardMaterialParameters = {}): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), standard(color, options));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent: THREE.Object3D, radius: number, height: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 20), standard(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSphere(parent: THREE.Object3D, radius: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 14), standard(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeLabel(title: string, subtitle = ''): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgba(25, 28, 24, 0.88)';
  context.fillRect(0, 0, 512, 128);
  context.fillStyle = '#f4f0e7';
  context.font = '500 32px "DM Sans", sans-serif';
  context.textAlign = 'center';
  context.fillText(title, 256, subtitle ? 52 : 76, 480);
  if (subtitle) {
    context.fillStyle = '#c8b78f';
    context.font = '22px "DM Sans", sans-serif';
    context.fillText(subtitle, 256, 90, 480);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
  sprite.scale.set(2.8, 0.7, 1);
  return sprite;
}

function addFurniture(roomGroup: THREE.Group, room: GalleryRoom): void {
  const wood = '#6f5b45';
  const dark = '#36433b';
  const fabric = '#8a7d6c';
  if (room.type === 'reception') {
    addBox(roomGroup, Math.min(2.4, room.width * 0.55), 0.82, 0.72, dark, 0, 0.41, room.depth * 0.2);
    addBox(roomGroup, Math.min(2.5, room.width * 0.58), 0.06, 0.82, '#c7ae73', 0, 0.85, room.depth * 0.2);
    addBox(roomGroup, Math.min(2, room.width * 0.45), 0.42, 0.65, fabric, 0, 0.21, -room.depth * 0.15);
    addBox(roomGroup, Math.min(3.2, room.width * 0.6), 0.03, Math.min(2.2, room.depth * 0.4), '#7a4f3f', 0, 0.02, -room.depth * 0.05);
    addCylinder(roomGroup, 0.16, 0.5, '#6f5b45', -room.width * 0.32, 0.25, -room.depth * 0.3);
    addSphere(roomGroup, 0.34, '#4f7a4a', -room.width * 0.32, 0.78, -room.depth * 0.3);
    addCylinder(roomGroup, 0.13, 0.42, '#6f5b45', room.width * 0.32, 0.21, -room.depth * 0.3);
    addSphere(roomGroup, 0.27, '#5f8a4f', room.width * 0.32, 0.62, -room.depth * 0.3);
  } else if (room.type === 'office' || room.type === 'meeting') {
    addBox(roomGroup, Math.min(2, room.width * 0.55), 0.76, 0.85, wood, 0, 0.38, 0);
    addCylinder(roomGroup, 0.28, 0.45, dark, -0.65, 0.23, 0.85);
    addCylinder(roomGroup, 0.28, 0.45, dark, 0.65, 0.23, 0.85);
  } else if (room.type === 'storage' || room.type === 'archive') {
    const shelfX = room.width / 2 - 0.28;
    addBox(roomGroup, 0.45, Math.min(1.8, room.height), room.depth * 0.7, wood, -shelfX, 0.9, 0);
    addBox(roomGroup, 0.45, Math.min(1.8, room.height), room.depth * 0.7, wood, shelfX, 0.9, 0);
  } else if (room.type === 'restoration') {
    addBox(roomGroup, Math.min(2.1, room.width * 0.65), 0.14, 1, '#d5d0c4', 0, 0.82, 0);
    addBox(roomGroup, 0.12, 0.8, 0.12, dark, -0.75, 0.4, -0.35);
    addBox(roomGroup, 0.12, 0.8, 0.12, dark, 0.75, 0.4, 0.35);
  } else if (room.type === 'events') {
    for (let row = 0; row < 2; row += 1) {
      for (let column = -1; column <= 1; column += 1) {
        addBox(roomGroup, 0.48, 0.45, 0.48, fabric, column * 0.75, 0.23, row * 0.85 - 0.4);
      }
    }
  } else if (room.type === 'media') {
    addBox(roomGroup, Math.min(2, room.width * 0.6), 1.05, 0.09, '#1d2c35', 0, 1, -room.depth / 2 + 0.18, { emissive: '#18384a', emissiveIntensity: 0.8 });
  } else if (room.type === 'vip') {
    addBox(roomGroup, Math.min(2.2, room.width * 0.6), 0.48, 0.8, '#6f4f4b', 0, 0.24, 0.45);
    addCylinder(roomGroup, 0.42, 0.35, wood, 0, 0.18, -0.45);
  } else if (room.type === 'exhibition' && room.depth > 3) {
    addBox(roomGroup, Math.min(1.8, room.width * 0.45), 0.38, 0.55, fabric, 0, 0.19, room.depth * 0.18);
  }
}

function addInstallation(roomGroup: THREE.Group, installation: GalleryInstallation): void {
  const colors: Record<GalleryInstallation['kind'], string> = {
    area: '#8a6f4d', security: '#3f5654', conservation: '#657b70', lighting: '#c7ae73', media: '#34495a', service: '#8a6f4d',
  };
  const options: THREE.MeshStandardMaterialParameters = installation.active ? {} : { transparent: true, opacity: 0.38 };
  const color = colors[installation.kind];
  if (installation.kind === 'area') {
    addBox(roomGroup, installation.width, 0.18, installation.depth, '#b7a58a', installation.x, 0.09, installation.z, options);
    addBox(roomGroup, installation.width * 0.72, 0.82, installation.depth * 0.42, color, installation.x, 0.53, installation.z, options);
    addCylinder(roomGroup, Math.min(0.38, installation.depth * 0.18), 0.72, '#d0c3ac', installation.x - installation.width * 0.28, 0.36, installation.z + installation.depth * 0.28);
    addCylinder(roomGroup, Math.min(0.38, installation.depth * 0.18), 0.72, '#d0c3ac', installation.x + installation.width * 0.28, 0.36, installation.z + installation.depth * 0.28);
  } else if (installation.kind === 'media' || installation.kind === 'lighting') {
    addBox(roomGroup, installation.width, installation.height, installation.depth, color, installation.x, installation.height / 2, installation.z, { ...options, emissive: color, emissiveIntensity: 0.35 });
  } else {
    addBox(roomGroup, installation.width, installation.height, installation.depth, color, installation.x, installation.height / 2, installation.z, options);
  }
  const label = makeLabel(installation.name, `−${installation.capacityCost} slot`);
  label.position.set(installation.x, Math.min(installation.height, renderWallHeight({ height: installation.height }) + 0.1) + 0.22, installation.z);
  label.scale.set(1.5, 0.38, 1);
  roomGroup.add(label);
}

function createSculpture(artwork: Artwork): THREE.Group {
  const group = new THREE.Group();
  const color = new THREE.Color().setHSL((artwork.imageSeed % 100) / 100, 0.3, 0.38).getStyle();
  const variant = artwork.imageSeed % 4;
  if (variant === 0) {
    const mesh = new THREE.Mesh(new THREE.TorusKnotGeometry(0.3, 0.1, 72, 10, 2, 3), standard(color, { metalness: 0.65, roughness: 0.28 }));
    mesh.position.y = 1.35;
    mesh.castShadow = true;
    group.add(mesh);
  } else if (variant === 1) {
    addCylinder(group, 0.28, 0.65, color, 0, 1.05, 0);
    addSphere(group, 0.22, color, 0, 1.55, 0);
  } else if (variant === 2) {
    addBox(group, 0.65, 0.35, 0.65, color, 0, 0.98, 0);
    addBox(group, 0.45, 0.55, 0.45, color, 0.08, 1.4, 0.04);
    addSphere(group, 0.2, color, -0.08, 1.85, 0);
  } else {
    addBox(group, 0.06, 1.25, 0.06, color, 0, 1.35, 0);
    addBox(group, 0.85, 0.05, 0.05, color, 0, 1.75, 0);
    addSphere(group, 0.16, color, -0.4, 1.35, 0);
    addSphere(group, 0.2, color, 0.4, 1.5, 0);
  }
  return group;
}

export function GalleryScene({ plan, placements, selectedFloor, saveId, quality }: {
  plan: GalleryPlan;
  placements: ArtworkPlacement[];
  selectedFloor: FloorSelection;
  saveId: string;
  quality: 'high' | 'medium' | 'low';
}) {
  const container = useRef<HTMLDivElement>(null);
  const setView = useRef<(mode: 'perspective' | 'top') => void>(() => undefined);
  const [error, setError] = useState('');
  const [textureError, setTextureError] = useState('');
  const property = plan.playerProperty.property;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    setError('');
    setTextureError('');
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low', powerPreference: quality === 'low' ? 'low-power' : 'high-performance' });
    } catch {
      setError('WebGL non è disponibile in questo browser. La planimetria 2D resta pienamente utilizzabile.');
      return;
    }

    let disposed = false;
    let animationFrame = 0;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#d9d5cc');
    scene.fog = new THREE.Fog('#d9d5cc', 35, 90);
    const camera = new THREE.PerspectiveCamera(44, element.clientWidth / Math.max(1, element.clientHeight), 0.1, 180);
    renderer.setSize(element.clientWidth, element.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = quality === 'high';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    element.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 4;
    controls.maxDistance = 100;
    controls.maxPolarAngle = Math.PI / 2.04;

    scene.add(new THREE.HemisphereLight('#fff8e9', '#53564f', 2.1));
    const daylight = new THREE.DirectionalLight('#fff4df', 3.1);
    daylight.position.set(8, 18, 10);
    daylight.castShadow = quality === 'high';
    daylight.shadow.mapSize.set(1024, 1024);
    scene.add(daylight);

    const visibleFloors = plan.floors.filter((floor) => selectedFloor === 'all' || floor.level === selectedFloor);
    const maxHeight = Math.max(...plan.floors.map((floor) => floor.height));
    const floorRise = maxHeight + 1.5;
    const roomGroups = new Map<string, THREE.Group>();
    const textureLoader = new THREE.TextureLoader();
    const loadTexture = (artwork: Artwork, material: THREE.MeshStandardMaterial) => {
      textureLoader.load(api.artworkAsset(saveId, artwork), (texture) => {
        if (disposed) { texture.dispose(); return; }
        texture.colorSpace = THREE.SRGBColorSpace;
        material.map = texture;
        material.color.set('#ffffff');
        material.needsUpdate = true;
      }, undefined, () => {
        if (!disposed) setTextureError(`Immagine non caricata: ${artwork.title}. Controlla l’asset museale o procedurale.`);
      });
    };

    visibleFloors.forEach((floor) => {
      const baseY = selectedFloor === 'all' ? floor.level * floorRise : 0;
      const floorGroup = new THREE.Group();
      floorGroup.position.y = baseY;
      scene.add(floorGroup);
      addBox(floorGroup, floor.width + 0.35, 0.16, floor.depth + 0.35, '#c8c0b2', 0, -0.11, 0);

      floor.rooms.forEach((room) => {
        const roomGroup = new THREE.Group();
        roomGroup.position.set(room.x, 0, room.z);
        floorGroup.add(roomGroup);
        roomGroups.set(room.id, roomGroup);
        addBox(roomGroup, room.width, 0.08, room.depth, room.floorColor, 0, 0, 0);
        const wallHeight = renderWallHeight(room);
        const wall = room.wallColor;
        addBox(roomGroup, room.width, wallHeight, 0.12, wall, 0, wallHeight / 2, -room.depth / 2);
        addBox(roomGroup, 0.12, wallHeight, room.depth, wall, -room.width / 2, wallHeight / 2, 0);
        addBox(roomGroup, 0.12, wallHeight, room.depth, wall, room.width / 2, wallHeight / 2, 0);
        const doorWidth = doorWidthFor(room);
        const segment = Math.max(0.1, (room.width - doorWidth) / 2);
        addBox(roomGroup, segment, wallHeight, 0.12, wall, -room.width / 2 + segment / 2, wallHeight / 2, room.depth / 2);
        addBox(roomGroup, segment, wallHeight, 0.12, wall, room.width / 2 - segment / 2, wallHeight / 2, room.depth / 2);
        addBox(roomGroup, doorWidth, 0.22, 0.12, wall, 0, wallHeight - 0.11, room.depth / 2);
        addFurniture(roomGroup, room);
        plan.installations
          .filter((installation) => installation.floorLevel === floor.level && installation.roomId === room.id)
          .forEach((installation) => addInstallation(roomGroup, installation));
        const label = makeLabel(room.name, `${(room.width * room.depth).toFixed(1)} m²`);
        label.position.set(0, wallHeight + 0.42, 0);
        roomGroup.add(label);
      });

      const floorLabel = makeLabel(floor.name, `${floor.rooms.length} sale`);
      floorLabel.position.set(-floor.width / 2, 1.8, -floor.depth / 2);
      floorGroup.add(floorLabel);
      const spot = new THREE.SpotLight('#fff1d6', 22, 18, Math.PI / 4, 0.55, 1.4);
      spot.position.set(0, Math.min(floor.height, 4), 1);
      spot.target.position.set(0, 0, 0);
      floorGroup.add(spot, spot.target);

      if (selectedFloor === 'all' && floor.level < plan.floors.length - 1) {
        for (let step = 0; step < 12; step += 1) {
          addBox(floorGroup, 1.1, 0.12, 0.32, '#8f8678', floor.width / 2 + 0.75, (step + 1) * floorRise / 12, step * 0.28);
        }
      }
    });

    placements.forEach((placement) => {
      const roomGroup = roomGroups.get(placement.room.id);
      if (!roomGroup) return;
      const { room, artwork } = placement;
      const roomPlacements = placements.filter((item) => item.room.id === room.id);
      const index = Math.max(0, roomPlacements.findIndex((item) => item.artwork.id === artwork.id));
      const point = placementPosition({ ...placement, slot: index }, roomPlacements.length);
      const anchor = new THREE.Group();
      anchor.position.set(point.x - room.x, 0, point.z - room.z);
      anchor.rotation.y = point.rotationY;
      roomGroup.add(anchor);
      const ceiling = renderWallHeight(room);
      if (artwork.category === 'Scultura') {
        const sculptureScale = Math.min(1, Math.max(0.45, (ceiling - 0.5) / 2.4));
        const sculptureGroup = new THREE.Group();
        sculptureGroup.scale.setScalar(sculptureScale);
        anchor.add(sculptureGroup);
        addCylinder(sculptureGroup, 0.38, 0.75, '#d8d2c5', 0, 0.38, 0);
        if (artwork.imageMode === 'museum') {
          const material = standard('#f4f0e7', { side: THREE.DoubleSide, roughness: 0.85 });
          const picture = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.25), material);
          picture.position.set(0, 1.42, 0.02);
          sculptureGroup.add(picture);
          loadTexture(artwork, material);
          const plaque = makeLabel(artwork.title, artwork.artistName);
          plaque.position.set(0, 2.18, 0.02);
          plaque.scale.set(1.5, 0.38, 1);
          sculptureGroup.add(plaque);
        } else {
          const sculpture = createSculpture(artwork);
          sculpture.position.set(0, 0, 0);
          sculptureGroup.add(sculpture);
        }
        return;
      }
      const size = artworkRealSize(artwork);
      const maxFrameH = Math.max(0.6, Math.min(1.9, ceiling - 0.9));
      const maxFrameW = Math.max(0.5, Math.min(2.2, (point.wallLength / point.itemsOnWall) * 0.72));
      const scale = Math.max(0.05, Math.min(1, maxFrameW / size.width, maxFrameH / size.height));
      const frameW = Math.max(0.3, Math.min(maxFrameW, size.width * scale));
      const frameH = Math.max(0.3, Math.min(maxFrameH, size.height * scale));
      const centerY = Math.min(ceiling - frameH / 2 - 0.15, Math.max(frameH / 2 + 0.3, 1.5));
      addBox(anchor, frameW + 0.1, frameH + 0.1, 0.08, artwork.imageSeed % 2 ? '#b39762' : '#262b27', 0, centerY, 0, { metalness: 0.35, roughness: 0.4 });
      const material = standard('#ffffff', { emissive: artwork.category === 'Arte digitale' ? '#332211' : '#000000' });
      const picture = new THREE.Mesh(new THREE.PlaneGeometry(frameW, frameH), material);
      picture.position.set(0, centerY, 0.05);
      anchor.add(picture);
      loadTexture(artwork, material);
    });

    const staffMembers = plan.staff ?? [];
    const staffHeight = 1.8;
    const roleColor = (role: string): string => {
      const normalized = role.toLowerCase();
      if (normalized.includes('sicurezza')) return '#8a3f4d';
      if (normalized.includes('curatore') || normalized.includes('registrar')) return '#3f5f8a';
      if (normalized.includes('restauratore')) return '#3f8a5f';
      if (normalized.includes('manager') || normalized.includes('director')) return '#8a703f';
      return '#5f6f7a';
    };
    staffMembers.forEach((member, index) => {
      const normalized = member.role.toLowerCase();
      const allRooms = visibleFloors.flatMap((floor) => floor.rooms);
      let room = allRooms.find((item) => item.type === 'exhibition') ?? allRooms[0];
      let localX = ((index % 3) - 1) * 1.1;
      let localZ = 0.7;
      if (normalized.includes('sicurezza')) {
        room = allRooms[0] ?? room;
        localX = room ? doorWidthFor(room) / 2 + 0.45 : 0.6;
        localZ = room ? room.depth / 2 - 0.55 : 1.5;
      } else if (normalized.includes('assistente') || normalized.includes('amministrativo') || normalized.includes('manager') || normalized.includes('advisor') || normalized.includes('dealer') || normalized.includes('sales')) {
        room = allRooms.find((item) => item.type === 'reception') ?? room;
        localX = ((index % 2) - 0.5) * 0.9;
        localZ = room ? room.depth * 0.2 - 0.85 : -0.8;
      }
      const roomGroup = room ? roomGroups.get(room.id) : undefined;
      if (!roomGroup) return;
      const person = new THREE.Group();
      person.position.set(localX, 0, localZ);
      const bodyHeight = staffHeight * 0.6;
      addCylinder(person, staffHeight * 0.1, bodyHeight, roleColor(member.role), 0, bodyHeight / 2 + staffHeight * 0.2, 0);
      addSphere(person, staffHeight * 0.11, '#e8c9a0', 0, staffHeight * 0.94, 0);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.34, 0.46, 28),
        new THREE.MeshBasicMaterial({ color: roleColor(member.role), side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      person.add(ring);
      const label = makeLabel(member.name, member.role);
      label.position.set(0, staffHeight * 1.18, 0);
      label.scale.set(2.1, 0.52, 1);
      person.add(label);
      person.rotation.y = Math.PI * 0.15 * (index % 3 - 1);
      roomGroup.add(person);
    });

    const maxWidth = Math.max(...visibleFloors.map((floor) => floor.width)) + 4;
    const maxDepth = Math.max(...visibleFloors.map((floor) => floor.depth)) + 3;
    const totalRise = selectedFloor === 'all' ? (plan.floors.length - 1) * floorRise : 0;
    const targetY = totalRise / 2 + 0.8;
    const perspective = new THREE.Vector3(maxWidth * 0.85, totalRise + maxDepth * 0.95 + 5.5, maxDepth * 1.2);
    const top = new THREE.Vector3(0, Math.max(maxWidth, maxDepth) * 1.45 + totalRise + 5, 0.01);
    const applyView = (mode: 'perspective' | 'top') => {
      camera.position.copy(mode === 'top' ? top : perspective);
      controls.target.set(0, mode === 'top' ? totalRise / 2 : targetY, 0);
      controls.update();
    };
    setView.current = applyView;
    applyView('perspective');

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = element.clientWidth;
      const nextHeight = Math.max(1, element.clientHeight);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
    });
    resizeObserver.observe(element);
    const animate = () => {
      if (disposed) return;
      controls.update();
      renderer.render(scene, camera);
      animationFrame = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => {
            if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.SpriteMaterial) material.map?.dispose();
            material.dispose();
          });
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      setView.current = () => undefined;
    };
  }, [plan, placements, selectedFloor, saveId, quality]);

  return (
    <div className="gallery-scene">
      <div ref={container} className="gallery-canvas" />
      {error && <div className="gallery-error">{error}</div>}
      {textureError && <div className="gallery-texture-error" role="alert">{textureError}</div>}
      {!error && <><div className="scene-label"><Box size={16} /><span>{property.name}<small>{selectedFloor === 'all' ? `${plan.floors.length} piani · vista esplosa` : plan.floors.find((floor) => floor.level === selectedFloor)?.name} · pareti cutaway</small></span></div><div className="scene-controls"><button className="button" onClick={() => setView.current('perspective')}><Rotate3D size={16} /> Prospettiva</button><button className="button" onClick={() => setView.current('top')}><Focus size={16} /> Pianta</button></div><div className="scene-help">Trascina per ruotare · scroll per zoom · tasto destro per pan</div></>}
    </div>
  );
}
