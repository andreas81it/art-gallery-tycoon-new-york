import { useCallback, useEffect, useState } from 'react';
import { Palette, Sparkles } from 'lucide-react';
import { api, type ArtistDetail } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { ArtworkImage } from '../ArtworkImage';
import { LoadingBlock } from '../ui';
import { CityAppointmentForm } from './CityAppointmentForm';
import { CityArrivalNotice } from './CityArrivalNotice';
import { CityInteriorScene } from './CityInteriorScene';
import type { CityDestinationExperienceProps } from './experience-shared';

export function CityStudioExperience(props: CityDestinationExperienceProps) {
  const { saveId, destination, dashboard, quality, arrived, onDashboard, notify, onChanged } = props;
  const artistId = destination.entityId ?? '';
  const [detail, setDetail] = useState<ArtistDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyArtwork, setBusyArtwork] = useState('');

  const load = useCallback(async () => {
    if (!artistId) {
      setError('Studio non collegato a un artista del salvataggio.');
      return;
    }
    try {
      setDetail(await api.artist(saveId, artistId));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Studio non disponibile');
    }
  }, [saveId, artistId]);

  useEffect(() => { void load(); }, [load]);

  async function visit() {
    if (!arrived) return;
    setBusy(true);
    try {
      const result = await api.visitArtistStudio(saveId, artistId);
      setDetail(await api.artist(saveId, artistId));
      onDashboard(await api.dashboard(saveId));
      onChanged?.();
      notify(result.message);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Visita in studio non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function buy(artworkId: string) {
    if (!arrived) return;
    setBusyArtwork(artworkId);
    try {
      const result = await api.buyPortfolioArtwork(saveId, artistId, artworkId);
      setDetail(await api.artist(saveId, artistId));
      onDashboard(result.dashboard);
      onChanged?.();
      notify(`Opera acquisita dal portfolio per ${formatMoney(result.price)}: ora è nella tua collezione.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Acquisto dal portfolio non riuscito', 'error');
    } finally {
      setBusyArtwork('');
    }
  }

  const artist = detail?.artist;
  const portfolio = detail?.studio.portfolio ?? [];
  return <div className="city-studio-experience">
    <CityArrivalNotice arrived={arrived} destinationName={destination.name} />
    <CityInteriorScene saveId={saveId} destination={destination} interior="studio" artworks={portfolio} quality={quality} occupantName={artist?.name} occupantRole="Artista" />
    {error && <div className="form-error">{error}</div>}
    {!detail && !error && <LoadingBlock label="Apertura dello studio e del portfolio privato" />}
    {detail && artist && <>
      <section className="city-experience-summary">
        <div><span className="eyebrow">{artist.movement} · {artist.city || artist.nationality}</span><h3>{artist.name}</h3><p>{artist.artStyle || artist.biography}</p></div>
        <div className="city-experience-stat"><Palette size={18} /><strong>{detail.studio.visits}</strong><span>visite registrate</span></div>
        <div className="city-experience-stat"><Sparkles size={18} /><strong>{portfolio.length}</strong><span>opere nel portfolio</span></div>
      </section>
      <button className="button button-primary button-full" disabled={!arrived || busy || detail.studio.lastVisitWeek === dashboard.save.week} onClick={() => void visit()}>
        {!arrived ? 'Raggiungi lo studio per registrare la visita' : detail.studio.lastVisitWeek === dashboard.save.week ? 'Studio già visitato questa settimana' : busy ? 'Visita in corso…' : 'Visita lo studio e aggiorna la relazione'}
      </button>
      <p className="city-action-note">La visita è limitata a una volta per settimana dal server, rafforza la memoria del rapporto e può rivelare nuovi lavori. Non viene duplicata riaprendo l’interno.</p>
      <section className="city-portfolio-section">
        <header><div><span className="eyebrow">PORTFOLIO REALE</span><h4>Opere disponibili nello studio</h4></div><span>{portfolio.length}</span></header>
        {portfolio.length === 0 ? <p className="panel-note">Il portfolio è vuoto. Una visita effettiva o le prossime produzioni potranno aggiungere lavori.</p> : <div className="city-portfolio-grid">{portfolio.map((artwork) => <article key={artwork.id} className="city-portfolio-card" data-artwork-id={artwork.id}>
          <ArtworkImage saveId={saveId} artworkId={artwork.id} alt={artwork.title} loading="lazy" />
          <div><strong>{artwork.title}</strong><small>{artwork.year} · {artwork.technique}</small><span>{formatMoney(artwork.askingPrice ?? artwork.currentValue)}</span></div>
          <button className="button button-primary button-small" disabled={!arrived || busyArtwork === artwork.id || dashboard.metrics.cash < (artwork.askingPrice ?? 0)} onClick={() => void buy(artwork.id)}>{busyArtwork === artwork.id ? 'Acquisto…' : arrived ? 'Acquista dal portfolio' : 'Acquisto dopo l’arrivo'}</button>
        </article>)}</div>}
      </section>
      <CityAppointmentForm {...props} npcName={artist.name} />
    </>}
  </div>;
}
