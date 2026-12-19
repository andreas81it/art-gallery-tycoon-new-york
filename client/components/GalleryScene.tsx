import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Box, Focus, Rotate3D } from 'lucide-react';
import type { Artwork, Property } from '../../shared/types';
import { api } from '../lib/api';

export function GalleryScene({ property, artworks, saveId, quality }: {
  property: Property;
  artworks: Artwork[];
  saveId: string;
  quality: 'high' | 'medium' | 'low';
}) {
  const container = useRef<HTMLDivElement>(null);
  const setView = useRef<(mode: 'perspective' | 'top') => void>(() => undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low', powerPreference: quality === 'low' ? 'low-power' : 'high-performance' });
    } catch {
      setError('WebGL non è disponibile in questo browser. Catalogo e gestione restano pienamente utilizzabili.');
      return;
    }

    let disposed = false;
    let animationFrame = 0;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#d9d5cc');
    scene.fog = new THREE.Fog('#d9d5cc', 24, 48);
    const camera = new THREE.PerspectiveCamera(44, element.clientWidth / Math.max(1, element.clientHeight), 0.1, 120);
    camera.position.set(10, 7, 12);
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
    controls.target.set(0, 1.8, 0);
    controls.minDistance = 4;
    controls.maxDistance = 34;
    controls.maxPolarAngle = Math.PI / 2.04;
    controls.update();

    setView.current = (mode) => {
      if (mode === 'top') {
        camera.position.set(0, 22, 0.01);
        controls.target.set(0, 0, 0);
      } else {
        camera.position.set(10, 7, 12);
        controls.target.set(0, 1.8, 0);
      }
      controls.update();
    };

    scene.add(new THREE.HemisphereLight('#fff8e9', '#53564f', 2.1));
    const daylight = new THREE.DirectionalLight('#fff4df', 3.2);
    daylight.position.set(4, 10, 7);
    daylight.castShadow = quality === 'high';
    daylight.shadow.mapSize.set(1024, 1024);
    scene.add(daylight);

    const width = THREE.MathUtils.clamp(Math.sqrt(property.area) * 0.72, 7, 15);
    const depth = THREE.MathUtils.clamp(Math.sqrt(property.area) * 0.58, 6, 12);
    const height = THREE.MathUtils.clamp(property.ceilingHeight, 3.2, 5.8);
    const room = new THREE.Group();
    scene.add(room);

    const floorMaterial = new THREE.MeshStandardMaterial({ color: '#b9b09f', roughness: 0.72, metalness: 0.04 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, depth), floorMaterial);
    floor.position.y = -0.08;
    floor.receiveShadow = true;
    room.add(floor);

    const wallMaterial = new THREE.MeshStandardMaterial({ color: '#eee9dd', roughness: 0.92 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.18), wallMaterial);
    backWall.position.set(0, height / 2, -depth / 2);
    backWall.receiveShadow = true;
    room.add(backWall);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, height, depth), wallMaterial);
    leftWall.position.set(-width / 2, height / 2, 0);
    leftWall.receiveShadow = true;
    room.add(leftWall);

    const trimMaterial = new THREE.MeshStandardMaterial({ color: '#333831', roughness: 0.55 });
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, 0.08), trimMaterial);
    backTrim.position.set(0, 0.06, -depth / 2 + 0.12);
    room.add(backTrim);
    const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, depth), trimMaterial);
    leftTrim.position.set(-width / 2 + 0.12, 0.06, 0);
    room.add(leftTrim);

    const track = new THREE.Mesh(new THREE.BoxGeometry(width * 0.75, 0.06, 0.08), trimMaterial);
    track.position.set(0, height - 0.18, -depth * 0.18);
    room.add(track);
    for (let index = -1; index <= 1; index += 1) {
      const spot = new THREE.SpotLight('#fff1d6', 18, 12, Math.PI / 5, 0.5, 1.4);
      spot.position.set(index * width * 0.25, height - 0.25, -depth * 0.18);
      spot.target.position.set(index * width * 0.25, 1.2, -depth / 2);
      scene.add(spot, spot.target);
      const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.18, 12), trimMaterial);
      fixture.position.copy(spot.position);
      room.add(fixture);
    }

    if (property.area > 130) {
      const deskMaterial = new THREE.MeshStandardMaterial({ color: '#3d453e', roughness: 0.5 });
      const desk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 0.85), deskMaterial);
      desk.position.set(width * 0.25, 0.43, depth * 0.22);
      desk.castShadow = true;
      room.add(desk);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.42, 0.65), new THREE.MeshStandardMaterial({ color: '#7b6d5b', roughness: 0.8 }));
      bench.position.set(-width * 0.12, 0.21, depth * 0.18);
      bench.castShadow = true;
      room.add(bench);
    }

    const textureLoader = new THREE.TextureLoader();
    const displayed = artworks.slice(0, 12);
    const wallArtworks = displayed.filter((artwork) => artwork.category !== 'Scultura').slice(0, 8);
    wallArtworks.forEach((artwork, index) => {
      const columns = Math.min(4, Math.max(1, wallArtworks.length));
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = wallArtworks.length === 1 ? 0 : -width * 0.36 + column * (width * 0.72 / (columns - 1));
      const y = Math.min(height - 0.85, 1.75 + row * 1.85);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.82, 0.09), new THREE.MeshStandardMaterial({ color: artwork.imageSeed % 2 ? '#b39762' : '#262b27', metalness: 0.45, roughness: 0.35 }));
      frame.position.set(x, y, -depth / 2 + 0.14);
      frame.castShadow = true;
      room.add(frame);
      const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, emissive: artwork.category === 'Arte digitale' ? '#332211' : '#000000' });
      const picture = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.62), material);
      picture.position.set(x, y, -depth / 2 + 0.195);
      room.add(picture);
      textureLoader.load(api.artworkImage(saveId, artwork.id), (texture) => {
        if (disposed) { texture.dispose(); return; }
        texture.colorSpace = THREE.SRGBColorSpace;
        material.map = texture;
        material.needsUpdate = true;
      });
    });

    displayed.filter((artwork) => artwork.category === 'Scultura').slice(0, 4).forEach((artwork, index) => {
      const x = -width * 0.3 + index * (width * 0.6 / Math.max(1, Math.min(4, displayed.filter((item) => item.category === 'Scultura').length) - 1));
      const z = index % 2 === 0 ? 0 : depth * 0.18;
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.85, 20), new THREE.MeshStandardMaterial({ color: '#d8d2c5', roughness: 0.85 }));
      pedestal.position.set(x, 0.43, z);
      pedestal.castShadow = true;
      room.add(pedestal);
      const sculpture = new THREE.Mesh(new THREE.TorusKnotGeometry(0.32, 0.11, 72, 10, 2, 3), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL((artwork.imageSeed % 100) / 100, 0.28, 0.38), metalness: 0.65, roughness: 0.28 }));
      sculpture.position.set(x, 1.35, z);
      sculpture.rotation.set(artwork.imageSeed % 3, artwork.year % 5, 0);
      sculpture.castShadow = true;
      room.add(sculpture);
    });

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
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => {
            if (material instanceof THREE.MeshStandardMaterial) material.map?.dispose();
            material.dispose();
          });
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [property, artworks, saveId, quality]);

  return (
    <div className="gallery-scene">
      <div ref={container} className="gallery-canvas" />
      {error && <div className="gallery-error">{error}</div>}
      {!error && <><div className="scene-label"><Box size={16} /><span>{property.name}<small>{property.area} m² · soffitti {property.ceilingHeight} m</small></span></div><div className="scene-controls"><button className="button" onClick={() => setView.current('perspective')}><Rotate3D size={16} /> Prospettiva</button><button className="button" onClick={() => setView.current('top')}><Focus size={16} /> Pianta</button></div><div className="scene-help">Trascina per ruotare · scroll per zoom · tasto destro per pan</div></>}
    </div>
  );
}
