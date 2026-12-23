import { useEffect, useMemo, useState } from 'react';
import { Building2, Images, MapPin, Music2, Move, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { Artwork, GalleryInstallation, GalleryPlan, GalleryRoom, MusicGenre, Paginated } from '../../shared/types';
import { MUSIC_GENRES, MUSIC_GENRE_LABELS } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { cx } from '../lib/format';
import { artworkSpaceCost, type FloorSelection } from '../lib/gallery-placement';
import { GalleryScene } from './GalleryScene';
import { FloorPlanPanel } from './FloorPlan';
import { ConfirmDialog, EmptyState, LoadingBlock } from './ui';
import { ArtworkImage } from './ArtworkImage';
import { audioEngine } from '../lib/audio';

interface RoomDestination {
  floorLevel: number;
  floorName: string;
  room: GalleryRoom;
  freeSlots: number;
}

function destinationKey(floorLevel: number, roomId: string): string {
  return `${floorLevel}:${roomId}`;
}

export function GalleryPage({ dashboard, onDashboard, navigate, openArtwork, notify, selectedPropertyId, onSelectProperty }: GamePageProps) {
  const [inventory, setInventory] = useState<Paginated<Artwork> | null>(null);
  const [plan, setPlan] = useState<GalleryPlan | null>(null);
  const [selectedFloor, setSelectedFloor] = useState<FloorSelection>('all');
  const [destinations, setDestinations] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [musicBusy, setMusicBusy] = useState(false);
  const [confirmUnlistAll, setConfirmUnlistAll] = useState(false);
  const playerProperty = dashboard.properties.find((item) => item.id === selectedPropertyId) ?? dashboard.properties[0];
  const saveId = dashboard.save.id;
  const playerPropertyId = playerProperty?.id;

  useEffect(() => {
    setDestinations({});
  }, [playerPropertyId]);

  useEffect(() => {
    if (!playerPropertyId) return;
    let active = true;
    setPlan(null);
    setInventory(null);
    setSelectedFloor('all');
    setError('');
    Promise.all([
      api.galleryPlan(saveId, playerPropertyId),
      api.artworks(saveId, { owner: 'player', page: 1, pageSize: 48, sort: 'title' }),
    ]).then(([planData, inventoryData]) => {
      if (!active) return;
      setPlan(planData);
      setInventory(inventoryData);
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Caricamento della galleria non riuscito'); });
    return () => { active = false; };
  }, [saveId, playerPropertyId, dashboard.save.updatedAt]);

  const musicSystem = plan?.installations.find((installation) => installation.key === 'filodiffusione');
  const musicAvailable = Boolean(musicSystem?.active && musicSystem.roomId);
  const musicGenre = plan?.playerProperty.musicGenre ?? 'classical';
  const musicEnabled = Boolean(musicAvailable && plan?.playerProperty.musicEnabled);

  useEffect(() => {
    audioEngine.configureGallery(musicEnabled, musicGenre);
    return () => audioEngine.configureGallery(false, musicGenre);
  }, [saveId, playerPropertyId, musicEnabled, musicGenre]);

  const placements = useMemo(() => plan?.placements
    .filter((placement) => selectedFloor === 'all' || placement.floor.level === selectedFloor) ?? [], [plan, selectedFloor]);

  const roomDestinations = useMemo<RoomDestination[]>(() => {
    if (!plan) return [];
    return plan.floors.flatMap((floor) => floor.rooms.map((room) => ({
      floorLevel: floor.level,
      floorName: floor.name,
      room,
      freeSlots: room.freeSlots ?? Math.max(0, room.exhibitionCapacity - plan.placements.filter((placement) => placement.room.id === room.id).length),
    })));
  }, [plan]);

  function destinationFor(key: string, current?: { floorLevel: number; roomId: string }, requiredSlots = 1): string {
    const stored = destinations[key];
    if (stored) return stored;
    if (current) return destinationKey(current.floorLevel, current.roomId);
    const first = roomDestinations.find((item) => item.freeSlots >= requiredSlots)
      ?? roomDestinations.find((item) => item.room.exhibitionCapacity > 0)
      ?? roomDestinations[0];
    return first ? destinationKey(first.floorLevel, first.room.id) : '';
  }

  function parseDestination(value: string): { floorLevel: number; roomId: string } | null {
    const [floor, roomId] = value.split(':');
    const floorLevel = Number(floor);
    if (!Number.isInteger(floorLevel) || !roomId) return null;
    return { floorLevel, roomId };
  }

  async function move(artwork: Artwork) {
    if (!playerPropertyId || !plan) return;
    const current = plan.placements.find((placement) => placement.artwork.id === artwork.id);
    const target = parseDestination(destinationFor(`artwork:${artwork.id}`, current ? { floorLevel: current.floor.level, roomId: current.room.id } : undefined, artworkSpaceCost(artwork)));
    if (!target) { notify('Seleziona una sala di destinazione', 'error'); return; }
    setBusyId(artwork.id);
    try {
      const updated = await api.moveArtwork(saveId, playerPropertyId, artwork.id, target.floorLevel, target.roomId);
      setPlan(updated);
      const room = roomDestinations.find((item) => item.room.id === target.roomId);
      const unlisted = artwork.availability === 'market' ? 'Inserzione ritirata dal market. ' : '';
      notify(`${unlisted}«${artwork.title}» ${current ? 'spostata' : 'collocata'}: ${room?.floorName ?? `Piano ${target.floorLevel}`} · ${room?.room.name ?? 'sala'}.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Spostamento non riuscito', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function unplace(artwork: Artwork) {
    if (!playerPropertyId) return;
    setBusyId(artwork.id);
    try {
      const updated = await api.unplaceArtwork(saveId, playerPropertyId, artwork.id);
      setPlan(updated);
      notify(`«${artwork.title}» rimossa dall’allestimento: ora è in inventario.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Rimozione non riuscita', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function locateInstallation(installation: GalleryInstallation) {
    if (!playerPropertyId) return;
    const target = parseDestination(destinationFor(`installation:${installation.id}`, installation.floorLevel !== null && installation.roomId ? { floorLevel: installation.floorLevel, roomId: installation.roomId } : undefined, Math.max(1, installation.capacityCost)));
    if (!target) { notify('Seleziona una sala di destinazione', 'error'); return; }
    setBusyId(installation.id);
    try {
      const result = await api.setInstallationFloor(saveId, installation.id, target.floorLevel, target.roomId);
      onDashboard(result.dashboard);
      setPlan(await api.galleryPlan(saveId, playerPropertyId));
      const room = roomDestinations.find((item) => item.room.id === target.roomId);
      notify(`${installation.name} collocata: ${room?.floorName ?? `Piano ${target.floorLevel}`} · ${room?.room.name ?? 'sala'}.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Collocamento non riuscito', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function unlistAll() {
    setBusyId('unlist-all');
    try {
      const result = await api.unlistAllArtworks(saveId);
      onDashboard(result.dashboard);
      setConfirmUnlistAll(false);
      notify('Inserzioni ritirate: le opere tornano in galleria e vengono collocate automaticamente dove c’è spazio.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Operazione non riuscita', 'error');
    } finally {
      setBusyId('');
    }
  }

  async function changeMusic(input: { genre?: MusicGenre; enabled?: boolean }) {
    if (!playerPropertyId || !plan || !musicAvailable) return;
    const genre = input.genre ?? musicGenre;
    const enabled = input.enabled ?? musicEnabled;
    setMusicBusy(true);
    try {
      if (enabled) await audioEngine.setGallery(true, genre);
      else audioEngine.configureGallery(false, genre);
      const updated = await api.updateGalleryMusic(saveId, playerPropertyId, { genre, enabled });
      setPlan(updated);
      notify(enabled ? `${MUSIC_GENRE_LABELS[genre]} in diffusione in ${plan.playerProperty.property.name}.` : 'Diffusione musicale disattivata.');
    } catch (reason) {
      audioEngine.configureGallery(musicEnabled, musicGenre);
      notify(reason instanceof Error ? reason.message : 'Impostazione musicale non riuscita', 'error');
    } finally {
      setMusicBusy(false);
    }
  }

  function roomSelect(key: string, value: string, disabled: boolean, onChange: (value: string) => void, currentRoomId?: string, requiredSlots = 1) {
    return <select aria-label={`Sala di destinazione ${key}`} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>{plan?.floors.map((floor) => {
      const rooms = roomDestinations.filter((item) => item.floorLevel === floor.level);
      if (rooms.length === 0) return null;
      return <optgroup key={floor.id} label={floor.name}>{rooms.map((item) => {
        const isCurrent = item.room.id === currentRoomId;
        const available = item.freeSlots + (isCurrent ? requiredSlots : 0);
        const full = available < requiredSlots && item.room.exhibitionCapacity > 0;
        const noSpace = item.room.exhibitionCapacity <= 0;
        return <option key={item.room.id} value={destinationKey(item.floorLevel, item.room.id)} disabled={full || noSpace}>{item.room.name} · {noSpace ? 'nessuno slot espositivo' : `${item.freeSlots} slot liber${item.freeSlots === 1 ? 'o' : 'i'}`}{full ? ` · servono ${requiredSlots} slot` : ''}</option>;
      })}</optgroup>;
    })}</select>;
  }

  if (!playerProperty) return <EmptyState icon={<Building2 size={28} />} title="Prima serve uno spazio" description="Acquista o affitta un immobile dalla mappa. Una planimetria dedicata sarà creata per la nuova sede." action={<button className="button button-primary" onClick={() => navigate('map')}>Scegli una sede</button>} />;
  const property = playerProperty.property;

  return (
    <div className="gallery-page">
      <section className="gallery-heading"><div><span className="eyebrow">DIGITAL TWIN · PLANIMETRIA PERSISTENTE</span><h2>{property.name}</h2><p><MapPin size={14} /> {property.address} · {property.neighborhood}</p></div><div><span>{playerProperty.tenure === 'purchase' ? 'Proprietà' : 'Sede in affitto'}</span><strong>{plan?.floors.length ?? property.floors} piani · {plan?.floors.flatMap((floor) => floor.rooms).length ?? property.rooms} sale · {property.area} m²</strong></div></section>
      {dashboard.properties.length > 1 && <section className="panel gallery-property-picker"><header className="panel-header"><div><span className="eyebrow">HAI PIÙ SEDI</span><h3>Quale galleria visualizzare nel render 3D</h3></div><span>{dashboard.properties.length} sedi</span></header><div className="gallery-property-options">{dashboard.properties.map((item) => <button key={item.id} type="button" className={`gallery-property-option${item.id === playerProperty.id ? ' active' : ''}`} onClick={() => onSelectProperty(item.id)}><strong>{item.property.name}</strong><span>{item.property.neighborhood} · {item.property.area} m² · {item.tenure === 'purchase' ? 'Proprietà' : 'Affitto'}</span></button>)}</div></section>}
      {error && <div className="form-error">{error}</div>}
      {!plan || !inventory ? <LoadingBlock label="Lettura della planimetria e allestimento della scena 3D" /> : <>
        <section className="panel gallery-music-panel">
          <div className="gallery-music-copy"><span className="installation-icon"><Music2 size={21} /></span><div><span className="eyebrow">GALLERY AUDIO</span><h3>Musica in galleria</h3><p>Colonna sonora procedurale originale, diversa per ogni sede e genere scelto.</p></div></div>
          {!musicSystem ? <div className="gallery-music-lock"><span>Installa il servizio <strong>Filodiffusione</strong> in Operations per sbloccare la musica in questa sede.</span><button className="button button-outline button-small" onClick={() => navigate('operations')}>Acquista filodiffusione</button></div> : !musicAvailable ? <div className="gallery-music-lock"><span>La filodiffusione è installata ma sospesa. Riattivala in Operations per diffondere musica.</span><button className="button button-outline button-small" onClick={() => navigate('operations')}>Gestisci servizio</button></div> : <div className="gallery-music-controls"><label className="compact-filter">Genere musicale<select aria-label="Genere musicale della galleria" value={musicGenre} disabled={musicBusy} onChange={(event) => void changeMusic({ genre: event.target.value as MusicGenre })}>{MUSIC_GENRES.map((genre) => <option key={genre} value={genre}>{MUSIC_GENRE_LABELS[genre]}</option>)}</select></label><button className={cx('button', musicEnabled ? 'button-outline' : 'button-primary')} aria-label={musicEnabled ? 'Disattiva musica in galleria' : 'Attiva musica in galleria'} aria-pressed={musicEnabled} data-audio-context={audioEngine.contextState} disabled={musicBusy} onClick={() => void changeMusic({ enabled: !musicEnabled })}>{musicEnabled ? <VolumeX size={15} /> : <Volume2 size={15} />}{musicEnabled ? 'Disattiva musica' : 'Attiva musica'}</button><span className={cx('gallery-music-status', musicEnabled && 'active')} role="status">{musicEnabled ? `In diffusione · ${MUSIC_GENRE_LABELS[musicGenre]}` : 'Diffusione spenta'}</span></div>}
        </section>
        <div className="gallery-workspace">
          <GalleryScene plan={plan} placements={placements} selectedFloor={selectedFloor} saveId={saveId} quality={dashboard.save.settings.quality} />
          <FloorPlanPanel plan={plan} placements={placements} selectedFloor={selectedFloor} onSelect={setSelectedFloor} />
        </div>
        <section className="panel gallery-installation-list"><header className="panel-header"><div><span className="eyebrow">INGOMBRI REALI</span><h3>Strutture e collocamento</h3></div><span>{plan.installations.length} installazioni</span></header>{plan.installations.length === 0 ? <p className="panel-note">Nessuna struttura acquistata. Le trovi in Operations → Aree & strumenti: caffè letterari, salotti VIP, sicurezza e conservazione.</p> : <div>{plan.installations.map((installation) => {
          const current = installation.floorLevel !== null && installation.roomId ? { floorLevel: installation.floorLevel, roomId: installation.roomId } : undefined;
          const key = `installation:${installation.id}`;
          const value = destinationFor(key, current, Math.max(1, installation.capacityCost));
          return <article key={installation.id}><strong>{installation.name}</strong><span>{current ? `Piano ${installation.floorLevel} · ${installation.roomName}` : 'Da collocare'}</span><small>{installation.width} × {installation.depth} m · −{installation.capacityCost} slot</small><div className="artwork-move-controls">{roomSelect(key, value, busyId === installation.id, (next) => setDestinations((currentDestinations) => ({ ...currentDestinations, [key]: next })), current?.roomId, Math.max(1, installation.capacityCost))}<button className="button button-outline button-small" disabled={busyId === installation.id || !value} onClick={() => void locateInstallation(installation)}><Move size={13} /> {current ? 'Sposta' : 'Colloca'}</button></div></article>;
        })}</div>}</section>
        <section className="panel gallery-inventory"><header className="panel-header"><div><span className="eyebrow">INSTALLAZIONE CORRENTE</span><h3>Opere e assegnazioni</h3></div><span>{placements.length} nella vista · {inventory.total} in inventario · posti liberi totali {roomDestinations.reduce((total, item) => total + item.freeSlots, 0)}</span></header>{inventory.items.some((artwork) => artwork.availability === 'market') && <div className="gallery-bulk-actions"><p>Alcune tue opere risultano in vendita sul market: per questo non compaiono nel render 3D. Puoi ritirarle tutte e tornarle a esporre in galleria.</p><button className="button button-primary button-small" disabled={busyId === 'unlist-all'} onClick={() => setConfirmUnlistAll(true)}>Ritira tutte le inserzioni ed esponi in galleria</button></div>}{inventory.items.length === 0 ? <EmptyState icon={<Images size={24} />} title="Le sale sono ancora vuote" description="Le opere acquistate saranno distribuite nelle sale espositive secondo la capienza della planimetria." action={<button className="button button-primary" onClick={() => navigate('market')}>Acquista la prima opera</button>} /> : <>
          <div className="gallery-artwork-strip">{inventory.items.map((artwork) => {
            const placement = plan.placements.find((item) => item.artwork.id === artwork.id);
            const key = `artwork:${artwork.id}`;
            const current = placement ? { floorLevel: placement.floor.level, roomId: placement.room.id } : undefined;
            const spaceCost = artworkSpaceCost(artwork);
            const value = destinationFor(key, current, spaceCost);
            const blockedReason = artwork.conditionStatus === 'under_restoration' || artwork.availability === 'restoration'
              ? 'In restauro: non esponibile'
              : artwork.conditionStatus === 'stolen' || artwork.availability === 'stolen'
                ? 'Rubata: non esponibile'
                : artwork.availability === 'auction'
                  ? 'In asta: non esponibile'
                  : !['ok', 'damaged'].includes(artwork.conditionStatus)
                    ? 'Non disponibile per l’esposizione'
                    : '';
            const unavailable = blockedReason !== '';
            return <article className="gallery-artwork-item" key={artwork.id}>
              <button className="gallery-artwork-open" onClick={() => openArtwork(artwork.id)}><ArtworkImage saveId={saveId} artworkId={artwork.id} alt={artwork.title} loading="lazy" /><span>{artwork.title}</span></button>
              <small>{placement ? `${placement.floor.name} · ${placement.room.name} · occupa ${spaceCost} slot` : unavailable ? blockedReason : artwork.availability === 'market' ? 'Tua inserzione sul market: premi Colloca per ritirarla ed esporla in sala' : artwork.availability === 'collection' ? 'In collezione: scegli una sala e premi Colloca per esporla' : `Non collocata · occupa ${spaceCost} slot: scegli una sala e premi Colloca`}</small>
              <div className="artwork-move-controls">{roomSelect(key, value, unavailable || busyId === artwork.id, (next) => setDestinations((currentDestinations) => ({ ...currentDestinations, [key]: next })), current?.roomId, spaceCost)}<button className="button button-outline button-small" disabled={unavailable || busyId === artwork.id || !value} onClick={() => void move(artwork)}><Move size={13} /> {placement ? 'Sposta' : 'Colloca'}</button>{placement && <button className="button button-ghost button-small" aria-label={`Rimuovi ${artwork.title} dall’allestimento`} disabled={busyId === artwork.id} onClick={() => void unplace(artwork)}><Trash2 size={13} /> Rimuovi</button>}</div>
            </article>;
          })}</div>
          {placements.length < inventory.items.length && <p className="panel-note">Le opere senza slot restano in inventario. Scegli piano e sala dalla lista di ogni opera e premi Colloca o Sposta; con Rimuovi l’opera torna in inventario liberando lo slot. Vendita, restauro e furto liberano automaticamente l’assegnazione.</p>}
        </>}</section>
      </>}
      {confirmUnlistAll && <ConfirmDialog title="Ritirare tutte le inserzioni dal market?" description={<p>Tutte le tue opere attualmente in vendita sul market torneranno in galleria con prezzo richiesto azzerato e verranno collocate automaticamente nelle sale, fino alla capienza disponibile. Potrai rimetterle in vendita in seguito dalla scheda di ogni opera.</p>} confirmLabel="Ritira tutto ed esponi" busy={busyId === 'unlist-all'} onClose={() => { if (busyId !== 'unlist-all') setConfirmUnlistAll(false); }} onConfirm={() => void unlistAll()} />}
    </div>
  );
}
