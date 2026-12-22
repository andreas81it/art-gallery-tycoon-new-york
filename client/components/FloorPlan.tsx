import { Layers3 } from 'lucide-react';
import type { ArtworkPlacement, GalleryFloor, GalleryInstallation, GalleryPlan, GalleryRoomType } from '../../shared/types';
import { cx } from '../lib/format';
import { placementPosition, type FloorSelection } from '../lib/gallery-placement';

const SHORT_NAMES: Record<GalleryRoomType, string> = {
  reception: 'Reception', exhibition: 'Sala', vip: 'VIP', office: 'Ufficio', storage: 'Deposito',
  restoration: 'Restauro', archive: 'Archivio', events: 'Eventi', media: 'Media', meeting: 'Riunioni',
};

export function FloorPlanSvg({ floor, placements, installations }: { floor: GalleryFloor; placements: ArtworkPlacement[]; installations: GalleryInstallation[] }) {
  const padding = 0.8;
  const minX = -floor.width / 2 - padding;
  const minZ = -floor.depth / 2 - padding;
  return (
    <svg className="floor-plan-svg" viewBox={`${minX} ${minZ} ${floor.width + padding * 2} ${floor.depth + padding * 2}`} style={{ aspectRatio: `${floor.width + padding * 2} / ${floor.depth + padding * 2}` }} role="img" aria-label={`${floor.name}: ${floor.rooms.length} sale`}>
      <rect x={-floor.width / 2} y={-floor.depth / 2} width={floor.width} height={floor.depth} className="floor-plan-base" />
      {floor.rooms.map((room) => {
        const doorWidth = Math.min(0.9, room.width * 0.3);
        return (
          <g key={room.id} className="floor-plan-room" data-room-id={room.id} data-room-type={room.type}>
            <rect x={room.x - room.width / 2} y={room.z - room.depth / 2} width={room.width} height={room.depth} fill={room.floorColor} className="floor-plan-room-shape" />
            <line x1={room.x - doorWidth / 2} x2={room.x + doorWidth / 2} y1={room.z + room.depth / 2} y2={room.z + room.depth / 2} className="floor-plan-door" />
            <text x={room.x} y={room.z - 0.12} textAnchor="middle" className="floor-plan-room-name">{room.type === 'exhibition' ? room.name : SHORT_NAMES[room.type]}</text>
            <text x={room.x} y={room.z + 0.35} textAnchor="middle" className="floor-plan-room-meta">{(room.width * room.depth).toFixed(1)} m²</text>
          </g>
        );
      })}
      {installations.filter((installation) => installation.floorLevel === floor.level && installation.roomId).map((installation) => {
        const room = floor.rooms.find((item) => item.id === installation.roomId);
        if (!room) return null;
        return <rect key={installation.id} x={room.x + installation.x - installation.width / 2} y={room.z + installation.z - installation.depth / 2} width={installation.width} height={installation.depth} className={cx('floor-plan-installation', !installation.active && 'inactive')}><title>{installation.name} · {installation.width} × {installation.depth} m · −{installation.capacityCost} slot</title></rect>;
      })}
      {placements.filter((placement) => placement.floor.id === floor.id).map((placement) => {
        const roomPlacements = placements.filter((item) => item.room.id === placement.room.id);
        const index = Math.max(0, roomPlacements.findIndex((item) => item.artwork.id === placement.artwork.id));
        const point = placementPosition({ ...placement, slot: index }, roomPlacements.length);
        return <circle key={placement.artwork.id} cx={point.x} cy={point.z} r="0.13" className="floor-plan-artwork-dot"><title>{placement.artwork.title} · {placement.room.name}</title></circle>;
      })}
    </svg>
  );
}

export function FloorPlanPanel({ plan, placements, selectedFloor, onSelect }: {
  plan: GalleryPlan;
  placements: ArtworkPlacement[];
  selectedFloor: FloorSelection;
  onSelect: (floor: FloorSelection) => void;
}) {
  const visibleFloors = plan.floors.filter((floor) => selectedFloor === 'all' || floor.level === selectedFloor);
  return (
    <aside className="panel floor-plan-panel">
      <header className="panel-header"><div><span className="eyebrow">PLANIMETRIA DEDICATA</span><h3>Sale e piani</h3></div><Layers3 size={19} /></header>
      <div className="floor-tabs" role="tablist" aria-label="Seleziona piano">
        <button type="button" role="tab" aria-selected={selectedFloor === 'all'} data-floor="all" className={cx('floor-tab', selectedFloor === 'all' && 'active')} onClick={() => onSelect('all')}>Tutti</button>
        {plan.floors.map((floor) => <button type="button" role="tab" aria-selected={selectedFloor === floor.level} data-floor={floor.level} key={floor.id} className={cx('floor-tab', selectedFloor === floor.level && 'active')} onClick={() => onSelect(floor.level)}>{floor.level === 0 ? 'Terra' : `P${floor.level}`}</button>)}
      </div>
      <div className="floor-plan-scroll">
        {visibleFloors.map((floor) => (
          <button type="button" className="floor-plan-card" key={floor.id} onClick={() => onSelect(floor.level)} aria-label={`Isola ${floor.name}`}>
            <span className="floor-plan-card-header"><strong>{floor.name}</strong><span>{floor.rooms.length} {floor.rooms.length === 1 ? 'sala' : 'sale'} · {floor.width} × {floor.depth} m</span></span>
            <FloorPlanSvg floor={floor} placements={placements} installations={plan.installations} />
            <span className="floor-plan-caption">{floor.rooms.map((room) => room.name).join(' · ')}</span>
          </button>
        ))}
      </div>
      <p className="floor-plan-note">Pianta e modello 3D condividono lo stesso modello salvato. Le pareti 3D sono tagliate per rendere visibili gli interni.</p>
    </aside>
  );
}
