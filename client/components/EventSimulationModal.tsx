import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Pause, Play, RotateCcw, UsersRound, Wine, Sparkles } from 'lucide-react';
import type { EventExperience, EventSimulation } from '../../shared/types';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import { placementPosition, artworkRealSize } from '../lib/gallery-placement';
import { LoadingBlock, Modal } from './ui';

const PHASES = ['Arrivo degli ospiti', 'Visita alle opere', 'Aperitivo e buffet', 'Saluti e deflusso'];
const CURATOR_COLOR = '#c9a227';

interface VisitorAgent {
  mesh: THREE.Group;
  waypoints: THREE.Vector3[];
  speed: number;
  phase: number;
  targetArtworkId: string | null;
}

function buildWaypoints(visitor: EventSimulation['visitors'][number], artworkPoints: Map<string, THREE.Vector3>, entrance: THREE.Vector3, exit: THREE.Vector3, buffetPoint: THREE.Vector3 | null): THREE.Vector3[] {
  const points: THREE.Vector3[] = [entrance.clone()];
  const target = visitor.targetArtworkId ? artworkPoints.get(visitor.targetArtworkId) : null;
  if (target) {
    points.push(target.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0, 1.1 + Math.random() * 0.8)));
  }
  if (visitor.buffet && buffetPoint) {
    points.push(buffetPoint.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.2, 0, (Math.random() - 0.5) * 1.4)));
  } else if (artworkPoints.size > 1) {
    const others = [...artworkPoints.values()].filter((point) => !target || point.distanceTo(target) > 0.5);
    if (others.length > 0) points.push(others[Math.floor(Math.random() * others.length)].clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0, 1.2)));
  }
  points.push(exit.clone());
  return points;
}

function samplePath(waypoints: THREE.Vector3[], t: number, target: THREE.Vector3): void {
  const segments = waypoints.length - 1;
  const scaled = Math.min(0.9999, Math.max(0, t)) * segments;
  const index = Math.floor(scaled);
  const local = scaled - index;
  target.copy(waypoints[index]).lerp(waypoints[Math.min(segments, index + 1)], local);
}

export function EventSimulationModal({ saveId, eventId, onClose }: { saveId: string; eventId: string; onClose: () => void }) {
  const [experience, setExperience] = useState<EventExperience | null>(null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [runId, setRunId] = useState(0);
  const [live, setLive] = useState({ phase: 0, nearTop: 0, elapsed: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  playingRef.current = playing;
  speedRef.current = speed;

  useEffect(() => {
    let active = true;
    api.eventExperience(saveId, eventId)
      .then((data) => { if (active) setExperience(data); })
      .catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [saveId, eventId]);

  const simulation = experience?.simulation ?? null;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !simulation) return;
    let disposed = false;
    let frame = 0;
    let raf = 0;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(container.clientWidth, Math.max(360, container.clientHeight));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#161a17');
    scene.fog = new THREE.Fog('#161a17', 26, 60);
    const camera = new THREE.PerspectiveCamera(46, container.clientWidth / Math.max(360, container.clientHeight), 0.1, 120);

    scene.add(new THREE.HemisphereLight('#fff4e0', '#2c3128', 1.15));
    const key = new THREE.DirectionalLight('#fff1d6', 1.5);
    key.position.set(8, 14, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#cfd8ff', 0.45);
    fill.position.set(-9, 8, -7);
    scene.add(fill);

    const floorGroup = new THREE.Group();
    scene.add(floorGroup);
    const roomById = new Map(simulation.rooms.map((room) => [room.id, room]));
    for (const room of simulation.rooms) {
      const floorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(room.width, 0.12, room.depth),
        new THREE.MeshStandardMaterial({ color: room.floorColor || '#b9b09f', roughness: 0.9 }),
      );
      floorMesh.position.set(room.x, -0.06, room.z);
      floorMesh.receiveShadow = true;
      floorGroup.add(floorMesh);
      const wallMaterial = new THREE.MeshStandardMaterial({ color: room.wallColor || '#eee9dd', roughness: 0.95, transparent: true, opacity: 0.92 });
      const wallHeight = Math.min(1.35, room.height);
      const walls: [number, number, number, number, number, number][] = [
        [room.width, wallHeight, 0.12, room.x, wallHeight / 2, room.z - room.depth / 2],
        [room.width, wallHeight, 0.12, room.x, wallHeight / 2, room.z + room.depth / 2],
        [0.12, wallHeight, room.depth, room.x - room.width / 2, wallHeight / 2, room.z],
        [0.12, wallHeight, room.depth, room.x + room.width / 2, wallHeight / 2, room.z],
      ];
      for (const [w, h, d, x, y, z] of walls) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMaterial);
        wall.position.set(x, y, z);
        wall.castShadow = true;
        wall.receiveShadow = true;
        floorGroup.add(wall);
      }
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.min(3.4, room.width * 0.7), 0.5),
        new THREE.MeshBasicMaterial({ color: '#f5efdf', transparent: true, opacity: 0.85 }),
      );
      label.position.set(room.x, 0.02, room.z);
      label.rotation.x = -Math.PI / 2;
      floorGroup.add(label);
    }

    const artworkPoints = new Map<string, THREE.Vector3>();
    const artworkTopId = simulation.report.artworks[0]?.artworkId ?? null;
    const roomArtworkCounts = new Map<string, number>();
    for (const artwork of simulation.artworks) roomArtworkCounts.set(artwork.roomId, (roomArtworkCounts.get(artwork.roomId) ?? 0) + 1);
    const artworkIndex = new Map<string, number>();
    for (const artwork of simulation.artworks) {
      const room = roomById.get(artwork.roomId);
      if (!room) continue;
      const index = artworkIndex.get(artwork.roomId) ?? 0;
      artworkIndex.set(artwork.roomId, index + 1);
      const point = placementPosition(
        { artwork: artwork as never, floor: simulation.floor as never, room: room as never, slot: index },
        roomArtworkCounts.get(artwork.roomId),
      );
      const size = artworkRealSize(artwork as never);
      const frameH = Math.max(0.35, Math.min(1.7, size.height));
      const frameW = Math.max(0.3, Math.min(1.9, size.width));
      const anchor = new THREE.Group();
      anchor.position.set(point.x, 0, point.z);
      anchor.rotation.y = point.rotationY;
      const isTop = artwork.artworkId === artworkTopId;
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(frameW + 0.12, frameH + 0.12, 0.08),
        new THREE.MeshStandardMaterial({ color: isTop ? '#c9a227' : '#3a332a', metalness: 0.4, roughness: 0.4, emissive: isTop ? '#4a3a10' : '#000000' }),
      );
      frame.position.set(0, Math.min(room.height - frameH / 2 - 0.1, Math.max(frameH / 2 + 0.3, 1.35)), 0);
      frame.castShadow = true;
      anchor.add(frame);
      const palette = ['#7d4f3a', '#3f5f8a', '#5f7a4a', '#8a6d3f', '#6a4a7a', '#4a7a7a'];
      const canvas = new THREE.Mesh(
        new THREE.PlaneGeometry(frameW, frameH),
        new THREE.MeshStandardMaterial({ color: palette[Math.abs(artwork.imageSeed) % palette.length], roughness: 0.85, emissive: isTop ? '#2c2410' : '#000000' }),
      );
      canvas.position.set(0, frame.position.y, 0.05);
      anchor.add(canvas);
      floorGroup.add(anchor);
      artworkPoints.set(artwork.artworkId, new THREE.Vector3(point.x, 0, point.z));
    }

    const firstRoom = simulation.rooms[0];
    const entryRoom = simulation.rooms.find((room) => room.name.toLowerCase().includes('reception')) ?? firstRoom;
    const entrance = entryRoom
      ? new THREE.Vector3(entryRoom.x, 0, entryRoom.z + entryRoom.depth / 2 + 0.9)
      : new THREE.Vector3(-6, 0, 0);
    const exit = entrance.clone().add(new THREE.Vector3(0, 0, 1.4));
    if (entryRoom) {
      const doorstep = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.08, 2),
        new THREE.MeshStandardMaterial({ color: entryRoom.floorColor || '#b9b09f', roughness: 0.9 }),
      );
      doorstep.position.set(entrance.x, -0.02, entrance.z - 0.5);
      doorstep.receiveShadow = true;
      floorGroup.add(doorstep);
    }
    if (simulation.floorLevel > 0 && entryRoom) {
      for (let step = 0; step < 8; step += 1) {
        const stair = new THREE.Mesh(
          new THREE.BoxGeometry(1.2, 0.14, 0.34),
          new THREE.MeshStandardMaterial({ color: '#8f8678', roughness: 0.9 }),
        );
        stair.position.set(entryRoom.x + entryRoom.width / 2 + 0.9, (step + 1) * 0.18, entryRoom.z + entryRoom.depth / 2 + 0.3 + step * 0.3);
        stair.castShadow = true;
        floorGroup.add(stair);
      }
    }

    const installationColors: Record<string, string> = {
      cafe: '#6b4a2f', 'vip-lounge': '#5f3f8a', alarm: '#8a8f98', cctv: '#6b7280', 'fire-protection': '#a03f3f',
      climate: '#3f7f8a', 'uv-filter': '#7a8a3f', 'restoration-lab': '#3f8a5f', 'special-lights': '#c9a227',
      'media-screens': '#262b27', filodiffusione: '#9b7b45', archive: '#8a6d3f', 'event-space': '#b79a67',
    };
    for (const installation of simulation.installations ?? []) {
      const room = roomById.get(installation.roomId);
      if (!room) continue;
      const height = Math.min(installation.height, 1.25);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(installation.width, height, installation.depth),
        new THREE.MeshStandardMaterial({ color: installationColors[installation.key] ?? '#8a8070', roughness: 0.7, metalness: 0.15 }),
      );
      mesh.position.set(room.x + installation.x, height / 2, room.z + installation.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      floorGroup.add(mesh);
    }
    let buffetPoint: THREE.Vector3 | null = null;
    if (simulation.buffet) {
      const buffetRoom = roomById.get(simulation.buffet.roomId) ?? firstRoom;
      if (buffetRoom) {
        buffetPoint = new THREE.Vector3(buffetRoom.x, 0, buffetRoom.z);
        const table = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(3.4, buffetRoom.width * 0.6), 0.75, 1.1),
          new THREE.MeshStandardMaterial({ color: '#6b4a2f', roughness: 0.7 }),
        );
        table.position.set(buffetRoom.x, 0.38, buffetRoom.z);
        table.castShadow = true;
        floorGroup.add(table);
        const itemColors: Record<string, string> = { buffet: '#d9a05b', finger: '#e0b37a', brunch: '#e8c48a', dinner: '#c98a4b', chardonnay: '#e8d98a', sauvignon: '#dfe8b0', 'pinot-grigio': '#e6e2c8', 'pinot-nero': '#7a2f3f', merlot: '#6e2438', nebbiolo: '#5e1f30', brut: '#e8d98a', rose: '#e8a0a8', blanc: '#f0e6b0', analcolico: '#7ac0d9', classico: '#d97a3f', signature: '#b05ac9', succhi: '#e89a3f', artigianali: '#c97a3f', bio: '#7abf5a' };
        simulation.buffet.items.forEach((item, itemIndex) => {
          const count = Math.min(10, Math.max(2, Math.round(item.count / 4)));
          for (let index = 0; index < count; index += 1) {
            const piece = new THREE.Mesh(
              new THREE.CylinderGeometry(0.07, 0.09, 0.22, 10),
              new THREE.MeshStandardMaterial({ color: itemColors[item.key] ?? '#d9c9a0', roughness: 0.5 }),
            );
            piece.position.set(
              buffetRoom.x - Math.min(1.5, buffetRoom.width * 0.25) + (itemIndex % 5) * 0.65 + (index % 2) * 0.18,
              0.86,
              buffetRoom.z - 0.35 + Math.floor(index / 2) * 0.28 + Math.floor(itemIndex / 5) * 0.5,
            );
            piece.castShadow = true;
            floorGroup.add(piece);
          }
        });
      }
    }

    const agents: VisitorAgent[] = simulation.visitors.map((visitor) => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.18, 0.52, 10),
        new THREE.MeshStandardMaterial({ color: visitor.color, roughness: 0.7 }),
      );
      body.position.y = 0.42;
      body.castShadow = true;
      group.add(body);
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 12, 12),
        new THREE.MeshStandardMaterial({ color: '#e8c9a0', roughness: 0.8 }),
      );
      head.position.y = 0.82;
      head.castShadow = true;
      group.add(head);
      floorGroup.add(group);
      return {
        mesh: group,
        waypoints: buildWaypoints(visitor, artworkPoints, entrance, exit, buffetPoint),
        speed: visitor.speed,
        phase: visitor.phase,
        targetArtworkId: visitor.targetArtworkId,
      };
    });

    const curatorAgents = Array.from({ length: simulation.curators }, (_, index) => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.2, 0.58, 10),
        new THREE.MeshStandardMaterial({ color: CURATOR_COLOR, metalness: 0.35, roughness: 0.45, emissive: '#3a2f0a' }),
      );
      body.position.y = 0.45;
      body.castShadow = true;
      group.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), new THREE.MeshStandardMaterial({ color: '#e8c9a0' }));
      head.position.y = 0.9;
      group.add(head);
      floorGroup.add(group);
      const ranked = simulation.report.artworks;
      const target = ranked.length > 0 ? artworkPoints.get(ranked[index % ranked.length].artworkId) : null;
      if (target) group.position.set(target.x + (index % 2 === 0 ? 0.9 : -0.9), 0, target.z + 1.4);
      else group.position.set(entrance.x + 1 + index * 0.6, 0, entrance.z);
      return { mesh: group, phase: index * 0.7 };
    });

    const center = new THREE.Vector3(0, 0, 0);
    if (simulation.rooms.length > 0) {
      center.set(
        simulation.rooms.reduce((total, room) => total + room.x, 0) / simulation.rooms.length,
        0,
        simulation.rooms.reduce((total, room) => total + room.z, 0) / simulation.rooms.length,
      );
    }
    let angle = Math.PI * 0.18;
    let dragging = false;
    let previousX = 0;
    const onPointerDown = (event: PointerEvent): void => { dragging = true; previousX = event.clientX; };
    const onPointerUp = (): void => { dragging = false; };
    const onPointerMove = (event: PointerEvent): void => {
      if (!dragging) return;
      angle += (event.clientX - previousX) * 0.005;
      previousX = event.clientX;
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointermove', onPointerMove);

    const radius = Math.max(9, simulation.floor.width * 0.72 + simulation.floor.depth * 0.35);
    const clock = new THREE.Clock();
    let elapsed = 0;
    let lastLive = 0;
    const temp = new THREE.Vector3();

    const animate = (): void => {
      if (disposed) return;
      raf = requestAnimationFrame(animate);
      const delta = Math.min(0.05, clock.getDelta());
      if (playingRef.current) elapsed += delta * speedRef.current * 2.2;
      const cycle = (elapsed % 46) / 46;
      for (const agent of agents) {
        const t = (cycle + agent.phase) % 1;
        samplePath(agent.waypoints, t, temp);
        agent.mesh.position.copy(temp);
        agent.mesh.position.y = Math.abs(Math.sin(elapsed * 6 * agent.speed + agent.phase * 10)) * 0.045;
        const ahead = agent.waypoints[Math.min(agent.waypoints.length - 1, Math.floor(t * (agent.waypoints.length - 1)) + 1)];
        if (ahead) agent.mesh.rotation.y = Math.atan2(ahead.x - temp.x, ahead.z - temp.z);
      }
      for (const curator of curatorAgents) {
        curator.mesh.rotation.y = Math.sin(elapsed * 0.6 + curator.phase) * 0.6;
      }
      camera.position.set(center.x + Math.sin(angle) * radius, radius * 0.72, center.z + Math.cos(angle) * radius);
      camera.lookAt(center.x, 0.4, center.z);
      renderer.render(scene, camera);
      frame += 1;
      if (frame % 30 === 0 && elapsed - lastLive > 0.4) {
        lastLive = elapsed;
        const phaseIndex = Math.min(3, Math.floor(cycle * 4));
        let nearTop = 0;
        if (artworkTopId) {
          const topPoint = artworkPoints.get(artworkTopId);
          if (topPoint) {
            for (const agent of agents) {
              if (agent.targetArtworkId === artworkTopId && agent.mesh.position.distanceTo(topPoint) < 2.6) nearTop += 1;
            }
          }
        }
        setLive({ phase: phaseIndex, nearTop, elapsed });
      }
    };
    animate();

    const onResize = (): void => {
      if (!container.clientWidth) return;
      camera.aspect = container.clientWidth / Math.max(360, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, Math.max(360, container.clientHeight));
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const material = object.material as THREE.Material | THREE.Material[];
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === container) container.removeChild(renderer.domElement);
    };
  }, [simulation, runId]);

  const report = simulation?.report ?? null;
  const topArtworks = report?.artworks.slice(0, 5) ?? [];

  return <Modal title={simulation?.title ?? 'Simulazione evento'} eyebrow={simulation ? `${simulation.predicted ? 'ANTEPRIMA 3D' : 'EVENTO SVOLTO'} · SETTIMANA ${simulation.week} · ${simulation.report.eventTypeLabel}` : 'Simulazione 3D'} onClose={onClose} wide>
    {error && <div className="form-error">{error}</div>}
    {!simulation && !error && <LoadingBlock label="Preparazione della simulazione 3D dell’evento" />}
    {simulation && report && <div className="event-experience">
      <div className="event-stage-wrap">
        <div ref={containerRef} className="event-stage" />
        <div className="event-stage-overlay">
          <div className="event-live-badge"><span className={live && 'pulse'} />{PHASES[live.phase]}</div>
          <div className="event-live-stats">
            <span><UsersRound size={14} /> {simulation.visitorsCount} ospiti{simulation.representedVisitors < simulation.visitorsCount ? ` (${simulation.representedVisitors} rappresentati)` : ''}</span>
            <span><Sparkles size={14} /> {simulation.curators} curatori</span>
            {report.artworks[0] && <span>Vicino a «{report.artworks[0].title}»: <strong>{live.nearTop}</strong></span>}
          </div>
        </div>
        <div className="event-stage-controls">
          <button className="button button-outline button-small" onClick={() => setPlaying((current) => !current)}>{playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pausa' : 'Riprendi'}</button>
          <button className="button button-outline button-small" onClick={() => setRunId((current) => current + 1)}><RotateCcw size={14} /> Ricomincia</button>
          <label>Velocità<select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value={0.5}>0,5×</option><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select></label>
          <span className="event-drag-hint">Trascina la scena per ruotare la visuale</span>
        </div>
      </div>

      <div className="event-report-grid">
        <section className="panel event-report-panel">
          <header className="panel-header"><div><span className="eyebrow">GRADIMENTO</span><h3>Com’è andato l’evento</h3></div><strong className="event-satisfaction">{report.satisfaction}/100</strong></header>
          <div className="potential-bar"><span style={{ width: `${report.satisfaction}%` }} /></div>
          <div className="event-metrics">
            <div><span>Ospiti</span><strong>{report.actualVisitors} / {report.expectedVisitors} attesi</strong></div>
            <div><span>Qualità percepita</span><strong>{report.qualityScore}/100</strong></div>
            <div><span>Ricavo biglietti</span><strong>{formatMoney(report.revenue)}</strong></div>
            <div><span>Costo evento</span><strong>{formatMoney(report.totalCost)}</strong></div>
            <div><span>Reputazione</span><strong>{report.reputationEffect >= 0 ? '+' : ''}{report.reputationEffect}</strong></div>
            <div><span>Bonus vendite</span><strong>+{Math.round(report.salesEffect * 100)}%</strong></div>
          </div>
          <ul className="event-highlights">{report.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>
        </section>

        <section className="panel event-report-panel">
          <header className="panel-header"><div><span className="eyebrow">INTERESSE DEL PUBBLICO</span><h3>Opere più apprezzate</h3></div></header>
          {topArtworks.length === 0 ? <p className="panel-note">Nessuna opera esposta sul piano dell’evento.</p> : <div className="event-artwork-ranking">{topArtworks.map((artwork, index) => <div key={artwork.artworkId} className="event-artwork-row">
            <span className="event-rank">#{index + 1}</span>
            <div className="event-artwork-info"><strong>{artwork.title}</strong><small>{artwork.artistName} · {artwork.category}</small><div className="potential-bar"><span style={{ width: `${artwork.interest}%` }} /></div></div>
            <div className="event-artwork-numbers"><strong>{artwork.visits} visite</strong><small>{artwork.avgSeconds}s attenzione · gradimento {artwork.satisfaction}/100</small></div>
          </div>)}</div>}
        </section>

        <section className="panel event-report-panel">
          <header className="panel-header"><div><span className="eyebrow">CATERING SIMULATO</span><h3>Cibo e bevande</h3></div><Wine size={17} /></header>
          {report.catering.length === 0 ? <p className="panel-note">Nessun catering programmato per questo evento.</p> : <div className="event-catering-list">{report.catering.map((line) => <div key={line.key} className="event-catering-row"><div><strong>{line.label}</strong><small>Qualità {line.quality}</small></div><div><strong>{line.consumed}/{line.servings}</strong><small>porzioni consumate</small></div></div>)}</div>}
        </section>
      </div>
    </div>}
  </Modal>;
}
