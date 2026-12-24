import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { Box, Focus, Footprints, LogOut, MousePointer2, Rotate3D } from 'lucide-react';
import type { Artwork, ArtworkPlacement, GalleryInstallation, GalleryPlan, GalleryRoom } from '../../shared/types';
import { api } from '../lib/api';
import { artworkRealSize, doorWidthFor, GALLERY_VERTICAL_SCALE, placementPosition, renderWallHeight, type FloorSelection } from '../lib/gallery-placement';
import { moveWalkthrough, walkthroughObstaclesForFloor, walkthroughStaffObstacle, walkthroughStart, type WalkthroughObstacle } from '../lib/first-person';
import { animateCharacter, createCharacter, type CharacterRig } from '../lib/characters';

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
  if (installation.key === 'filodiffusione') {
    const speakerWidth = installation.width * 0.3;
    for (const side of [-1, 1]) {
      addBox(roomGroup, speakerWidth, installation.height * 0.82, installation.depth, '#262d2f', installation.x + side * installation.width * 0.34, installation.height * 0.41, installation.z, { ...options, metalness: 0.35, roughness: 0.45 });
      addCylinder(roomGroup, speakerWidth * 0.28, 0.035, installation.active ? '#b79a67' : '#666666', installation.x + side * installation.width * 0.34, installation.height * 0.55, installation.z + installation.depth * 0.55);
    }
    addBox(roomGroup, installation.width * 0.28, 0.16, installation.depth * 0.8, '#4a5152', installation.x, 0.18, installation.z, { ...options, emissive: installation.active ? '#6d5a2d' : '#000000', emissiveIntensity: 0.5 });
  } else if (installation.kind === 'area') {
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

export function GalleryScene({ plan, placements, selectedFloor, saveId, quality, loadArtworkTextures = true }: {
  plan: GalleryPlan;
  placements: ArtworkPlacement[];
  selectedFloor: FloorSelection;
  saveId: string;
  quality: 'high' | 'medium' | 'low';
  loadArtworkTextures?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const setView = useRef<(mode: 'perspective' | 'top') => void>(() => undefined);
  const setWalkthrough = useRef<(enabled: boolean) => void>(() => undefined);
  const changeWalkFloor = useRef<(level: number) => void>(() => undefined);
  const lockWalkthrough = useRef<() => void>(() => undefined);
  const modeRef = useRef<'orbit' | 'first-person'>('orbit');
  const walkFloorRef = useRef(0);
  const [mode, setMode] = useState<'orbit' | 'first-person'>('orbit');
  const [walkFloor, setWalkFloor] = useState(0);
  const [locked, setLocked] = useState(false);
  const [lockError, setLockError] = useState('');
  const [error, setError] = useState('');
  const [textureError, setTextureError] = useState('');
  const property = plan.playerProperty.property;
  modeRef.current = mode;
  walkFloorRef.current = walkFloor;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    setError('');
    setTextureError('');
    setLocked(false);
    setLockError('');
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low', powerPreference: quality === 'low' ? 'low-power' : 'high-performance' });
    } catch {
      setError('WebGL non è disponibile in questo browser. La planimetria 2D resta pienamente utilizzabile.');
      return;
    }

    let disposed = false;
    let walking = false;
    let animationFrame = 0;
    let activeWalkFloor = selectedFloor === 'all' ? walkFloorRef.current : selectedFloor;
    let activeFloor = plan.floors.find((floor) => floor.level === activeWalkFloor);
    let activeObstacles: WalkthroughObstacle[] = [];
    let activeStaffObstacles: WalkthroughObstacle[] = [];
    const keys = new Set<string>();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#d9d5cc');
    scene.fog = new THREE.Fog('#d9d5cc', 35, 90);
    const camera = new THREE.PerspectiveCamera(44, element.clientWidth / Math.max(1, element.clientHeight), 0.05, 180);
    camera.rotation.order = 'YXZ';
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
    const walkControls = new PointerLockControls(camera, renderer.domElement);
    walkControls.enabled = false;
    walkControls.minPolarAngle = Math.PI * 0.2;
    walkControls.maxPolarAngle = Math.PI * 0.8;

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
    const floorGroups = new Map<number, { group: THREE.Group; baseY: number }>();
    const walkthroughWalls: THREE.Mesh[] = [];
    const walkthroughCeilings: THREE.Mesh[] = [];
    const staffObstacles: { floorLevel: number; obstacle: WalkthroughObstacle }[] = [];
    const textureLoader = new THREE.TextureLoader();
    const loadTexture = (artwork: Artwork, material: THREE.MeshStandardMaterial) => {
      if (!loadArtworkTextures) return;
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
      floorGroups.set(floor.level, { group: floorGroup, baseY });
      addBox(floorGroup, floor.width + 0.35, 0.16, floor.depth + 0.35, '#c8c0b2', 0, -0.11, 0);

      floor.rooms.forEach((room) => {
        const roomGroup = new THREE.Group();
        roomGroup.position.set(room.x, 0, room.z);
        floorGroup.add(roomGroup);
        roomGroups.set(room.id, roomGroup);
        addBox(roomGroup, room.width, 0.08, room.depth, room.floorColor, 0, 0, 0);
        const wallHeight = renderWallHeight(room);
        const realWallHeight = wallHeight / GALLERY_VERTICAL_SCALE;
        const wall = room.wallColor;
        const registerWall = (mesh: THREE.Mesh, header = false) => {
          mesh.userData.walkthroughWall = {
            orbitY: mesh.position.y,
            orbitScaleY: mesh.scale.y,
            realY: header ? realWallHeight - 0.11 : realWallHeight / 2,
            realScaleY: header ? mesh.scale.y : realWallHeight / wallHeight,
          };
          walkthroughWalls.push(mesh);
        };
        registerWall(addBox(roomGroup, room.width, wallHeight, 0.12, wall, 0, wallHeight / 2, -room.depth / 2));
        registerWall(addBox(roomGroup, 0.12, wallHeight, room.depth, wall, -room.width / 2, wallHeight / 2, 0));
        registerWall(addBox(roomGroup, 0.12, wallHeight, room.depth, wall, room.width / 2, wallHeight / 2, 0));
        const doorWidth = doorWidthFor(room);
        const segment = Math.max(0.1, (room.width - doorWidth) / 2);
        registerWall(addBox(roomGroup, segment, wallHeight, 0.12, wall, -room.width / 2 + segment / 2, wallHeight / 2, room.depth / 2));
        registerWall(addBox(roomGroup, segment, wallHeight, 0.12, wall, room.width / 2 - segment / 2, wallHeight / 2, room.depth / 2));
        registerWall(addBox(roomGroup, doorWidth, 0.22, 0.12, wall, 0, wallHeight - 0.11, room.depth / 2), true);
        const ceiling = addBox(roomGroup, room.width, 0.08, room.depth, '#f3efe6', 0, realWallHeight + 0.04, 0);
        ceiling.castShadow = false;
        ceiling.visible = false;
        ceiling.userData.walkthroughCeiling = { orbitY: wallHeight + 0.04, realY: realWallHeight + 0.04 };
        walkthroughCeilings.push(ceiling);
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
      const fallbackColor = new THREE.Color().setHSL((artwork.imageSeed % 100) / 100, 0.42, 0.42).getStyle();
      const material = standard(loadArtworkTextures ? '#ffffff' : fallbackColor, { emissive: artwork.category === 'Arte digitale' ? '#332211' : '#000000' });
      const picture = new THREE.Mesh(new THREE.PlaneGeometry(frameW, frameH), material);
      picture.position.set(0, centerY, 0.05);
      anchor.add(picture);
      loadTexture(artwork, material);
    });

    const staffMembers = plan.staff ?? [];
    const staffRigs: CharacterRig[] = [];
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
      if (!room || !roomGroup) return;
      const rig = createCharacter({
        seed: member.id,
        role: normalized.includes('sicurezza') ? 'security' : normalized.includes('curatore') ? 'curator' : 'staff',
        primaryColor: roleColor(member.role),
        detail: 'high',
      });
      staffRigs.push(rig);
      const person = rig.group;
      person.position.set(localX, 0, localZ);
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
      const staffFloor = visibleFloors.find((floor) => floor.rooms.some((item) => item.id === room.id));
      if (staffFloor) staffObstacles.push({ floorLevel: staffFloor.level, obstacle: walkthroughStaffObstacle(room, localX, localZ) });
    });

    const maxWidth = Math.max(...visibleFloors.map((floor) => floor.width)) + 4;
    const maxDepth = Math.max(...visibleFloors.map((floor) => floor.depth)) + 3;
    const totalRise = selectedFloor === 'all' ? (plan.floors.length - 1) * floorRise : 0;
    const targetY = totalRise / 2 + 0.8;
    const perspective = new THREE.Vector3(maxWidth * 0.85, totalRise + maxDepth * 0.95 + 5.5, maxDepth * 1.2);
    const top = new THREE.Vector3(0, Math.max(maxWidth, maxDepth) * 1.45 + totalRise + 5, 0.01);
    const orbitPosition = new THREE.Vector3();
    const orbitQuaternion = new THREE.Quaternion();
    const orbitTarget = new THREE.Vector3();
    let hasOrbitSnapshot = false;

    const applyView = (view: 'perspective' | 'top') => {
      camera.position.copy(view === 'top' ? top : perspective);
      controls.target.set(0, view === 'top' ? totalRise / 2 : targetY, 0);
      controls.update();
    };

    const setSpritesVisible = (visible: boolean) => {
      scene.traverse((object) => {
        if (!(object instanceof THREE.Sprite)) return;
        if (visible) {
          object.visible = object.userData.orbitVisible !== false;
        } else {
          object.userData.orbitVisible = object.visible;
          object.visible = false;
        }
      });
    };

    const applyWalkFloor = (level: number, resetCamera: boolean) => {
      activeWalkFloor = level;
      activeFloor = plan.floors.find((floor) => floor.level === level);
      floorGroups.forEach((entry, floorLevel) => {
        const active = floorLevel === level;
        entry.group.visible = active;
        entry.group.position.y = active ? 0 : entry.baseY;
      });
      activeObstacles = activeFloor ? walkthroughObstaclesForFloor(activeFloor, plan.installations, placements) : [];
      activeStaffObstacles = staffObstacles.filter((item) => item.floorLevel === level).map((item) => item.obstacle);
      if (resetCamera && activeFloor) {
        const start = walkthroughStart(activeFloor);
        camera.position.set(start.x, start.eyeHeight, start.z);
        camera.quaternion.setFromEuler(new THREE.Euler(0, 0, 0, 'YXZ'));
      }
    };

    const setWalkthroughArchitecture = (enabled: boolean) => {
      for (const wall of walkthroughWalls) {
        const data = wall.userData.walkthroughWall;
        wall.position.y = enabled ? data.realY : data.orbitY;
        wall.scale.y = enabled ? data.realScaleY : data.orbitScaleY;
      }
      for (const ceiling of walkthroughCeilings) {
        const data = ceiling.userData.walkthroughCeiling;
        ceiling.visible = enabled;
        ceiling.position.y = enabled ? data.realY : data.orbitY;
      }
    };

    const restoreOrbit = () => {
      camera.fov = 44;
      camera.updateProjectionMatrix();
      floorGroups.forEach((entry) => {
        entry.group.visible = true;
        entry.group.position.y = entry.baseY;
      });
      setWalkthroughArchitecture(false);
      setSpritesVisible(true);
      if (hasOrbitSnapshot) {
        camera.position.copy(orbitPosition);
        camera.quaternion.copy(orbitQuaternion);
        controls.target.copy(orbitTarget);
        controls.update();
      } else {
        applyView('perspective');
      }
    };

    const exitWalkthrough = (unlock = true) => {
      if (!walking) return;
      walking = false;
      keys.clear();
      walkControls.enabled = false;
      controls.enabled = true;
      if (unlock && walkControls.isLocked) walkControls.unlock();
      restoreOrbit();
      modeRef.current = 'orbit';
      setMode('orbit');
      setLocked(false);
      setLockError('');
    };

    const enterWalkthrough = () => {
      if (walking) {
        if (!walkControls.isLocked) walkControls.lock();
        return;
      }
      orbitPosition.copy(camera.position);
      orbitQuaternion.copy(camera.quaternion);
      orbitTarget.copy(controls.target);
      hasOrbitSnapshot = true;
      walking = true;
      modeRef.current = 'first-person';
      setMode('first-person');
      setLockError('');
      controls.enabled = false;
      walkControls.enabled = true;
      camera.fov = 68;
      camera.updateProjectionMatrix();
      activeWalkFloor = selectedFloor === 'all' ? walkFloorRef.current : selectedFloor;
      applyWalkFloor(activeWalkFloor, true);
      setWalkthroughArchitecture(true);
      setSpritesVisible(false);
      walkControls.lock();
    };

    const onLock = () => {
      if (disposed || !walking) return;
      setLocked(true);
      setLockError('');
    };
    const onUnlock = () => {
      if (disposed) return;
      setLocked(false);
      if (walking) exitWalkthrough(false);
    };
    const onPointerLockError = () => {
      if (!disposed && walking) setLockError('Il browser non ha consentito la cattura del mouse. Clicca di nuovo nella scena per provare.');
    };
    const onCanvasClick = () => {
      if (walking && !walkControls.isLocked) walkControls.lock();
    };
    const controlCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
    const movementCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    const onKeyDown = (event: KeyboardEvent) => {
      if (walking && event.code === 'Escape') {
        event.preventDefault();
        exitWalkthrough();
        return;
      }
      if (!walking || !walkControls.isLocked) return;
      if (selectedFloor === 'all' && (event.code === 'PageUp' || event.code === 'PageDown')) {
        event.preventDefault();
        const levels = visibleFloors.map((floor) => floor.level);
        const currentIndex = Math.max(0, levels.indexOf(activeWalkFloor));
        const nextIndex = event.code === 'PageUp' ? Math.max(0, currentIndex - 1) : Math.min(levels.length - 1, currentIndex + 1);
        changeWalkFloor.current(levels[nextIndex]);
        keys.clear();
        return;
      }
      if (!controlCodes.has(event.code)) return;
      keys.add(event.code);
      if (movementCodes.has(event.code)) event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.code);
      if (walking && movementCodes.has(event.code)) event.preventDefault();
    };
    const clearKeys = () => keys.clear();

    walkControls.addEventListener('lock', onLock);
    walkControls.addEventListener('unlock', onUnlock);
    document.addEventListener('pointerlockerror', onPointerLockError);
    renderer.domElement.addEventListener('click', onCanvasClick);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    setView.current = applyView;
    setWalkthrough.current = (enabled) => { if (enabled) enterWalkthrough(); else exitWalkthrough(); };
    changeWalkFloor.current = (level) => {
      if (!walking || !floorGroups.has(level)) return;
      walkFloorRef.current = level;
      setWalkFloor(level);
      applyWalkFloor(level, true);
    };
    lockWalkthrough.current = () => { if (walking && !walkControls.isLocked) walkControls.lock(); };

    if (modeRef.current === 'first-person') {
      walking = true;
      controls.enabled = false;
      walkControls.enabled = true;
      camera.fov = 68;
      camera.updateProjectionMatrix();
      activeWalkFloor = selectedFloor === 'all' ? walkFloorRef.current : selectedFloor;
      applyWalkFloor(activeWalkFloor, true);
      setWalkthroughArchitecture(true);
      setSpritesVisible(false);
    } else {
      applyView('perspective');
    }

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = element.clientWidth;
      const nextHeight = Math.max(1, element.clientHeight);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
    });
    resizeObserver.observe(element);
    const clock = new THREE.Clock();
    const forwardVector = new THREE.Vector3();
    const rightVector = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const animate = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      if (!walking) {
        controls.update();
      } else if (walkControls.isLocked && activeFloor) {
        const forwardInput = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        const rightInput = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
        if (forwardInput !== 0 || rightInput !== 0) {
          camera.getWorldDirection(forwardVector);
          forwardVector.y = 0;
          if (forwardVector.lengthSq() < 0.0001) forwardVector.set(0, 0, -1);
          forwardVector.normalize();
          rightVector.crossVectors(forwardVector, camera.up).normalize();
          direction.set(0, 0, 0).addScaledVector(forwardVector, forwardInput).addScaledVector(rightVector, rightInput).normalize();
          const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4 : 2.35;
          const next = moveWalkthrough(
            camera.position,
            { x: direction.x * speed * delta, z: direction.z * speed * delta },
            activeFloor,
            [...activeObstacles, ...activeStaffObstacles],
          );
          camera.position.x = next.x;
          camera.position.z = next.z;
        }
      }
      for (const rig of staffRigs) animateCharacter(rig, clock.elapsedTime, false);
      renderer.render(scene, camera);
      animationFrame = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      disposed = true;
      walking = false;
      keys.clear();
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      if (walkControls.isLocked) walkControls.unlock();
      walkControls.removeEventListener('lock', onLock);
      walkControls.removeEventListener('unlock', onUnlock);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      renderer.domElement.removeEventListener('click', onCanvasClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      walkControls.dispose();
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
      setWalkthrough.current = () => undefined;
      changeWalkFloor.current = () => undefined;
      lockWalkthrough.current = () => undefined;
    };
  }, [plan, placements, selectedFloor, saveId, quality, loadArtworkTextures]);

  const currentWalkFloor = selectedFloor === 'all' ? walkFloor : selectedFloor;
  const currentFloorName = plan.floors.find((floor) => floor.level === currentWalkFloor)?.name ?? 'Piano terra';

  return (
    <div className="gallery-scene" data-view-mode={mode} data-pointer-locked={locked ? 'true' : 'false'}>
      <div ref={container} className="gallery-canvas" />
      {error && <div className="gallery-error">{error}</div>}
      {textureError && <div className="gallery-texture-error" role="alert">{textureError}</div>}
      {!error && <>
        <div className="scene-label"><Box size={16} /><span>{property.name}<small>{mode === 'first-person' ? `${currentFloorName} · visita in prima persona` : selectedFloor === 'all' ? `${plan.floors.length} piani · vista esplosa` : `${plan.floors.find((floor) => floor.level === selectedFloor)?.name} · pareti cutaway`}</small></span></div>
        <div className="scene-controls">
          {mode === 'orbit' ? <>
            <button className="button" onClick={() => setView.current('perspective')}><Rotate3D size={16} /> Prospettiva</button>
            <button className="button" onClick={() => setView.current('top')}><Focus size={16} /> Pianta</button>
            <button className="button walkthrough-enter" aria-label="Entra in vista prima persona" aria-pressed="false" onClick={() => setWalkthrough.current(true)}><Footprints size={16} /> Prima persona</button>
          </> : <button className="button" aria-label="Torna al render 3D" onClick={() => setWalkthrough.current(false)}><LogOut size={16} /> Torna al render</button>}
        </div>
        {mode === 'first-person' && selectedFloor === 'all' && <div className="walkthrough-floor-controls" aria-label="Piano della visita">{plan.floors.map((floor) => <button key={floor.id} className={`chip${walkFloor === floor.level ? ' active' : ''}`} aria-pressed={walkFloor === floor.level} onClick={() => changeWalkFloor.current(floor.level)}>{floor.name}</button>)}</div>}
        {mode === 'first-person' && locked && <div className="walkthrough-crosshair" aria-hidden="true" />}
        {mode === 'first-person' && !locked && <div className="walkthrough-overlay" role="status">
          <MousePointer2 size={20} />
          <div><strong>Pronto a visitare la galleria?</strong><span>Clicca per catturare il mouse. WASD o frecce per camminare, Shift per correre.</span>{lockError && <em>{lockError}</em>}</div>
          <button className="button button-primary" onClick={() => lockWalkthrough.current()}>Clicca per camminare</button>
          <button className="button walkthrough-exit" onClick={() => setWalkthrough.current(false)}>Esci</button>
        </div>}
        <div className="scene-help">{mode === 'first-person' ? locked ? `WASD / frecce per camminare · mouse per guardarti · Shift per correre${selectedFloor === 'all' ? ' · Pag Su/Giù per il piano' : ''} · Esc per uscire` : 'Clicca nella scena per camminare · Esc per tornare al render' : 'Trascina per ruotare · scroll per zoom · tasto destro per pan'}</div>
      </>}
    </div>
  );
}
