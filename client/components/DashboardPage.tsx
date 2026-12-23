import { ArrowRight, ArrowUpRight, Building2, Images, MapPin, TrendingUp, WalletCards } from 'lucide-react';
import type { GamePageProps } from '../lib/page';
import { formatDate, formatMoney, formatPercent } from '../lib/format';
import { EmptyState, Sparkline } from './ui';
import { GalleryLifePanel } from './GalleryLifePanel';

export function DashboardPage({ dashboard, navigate, selectedPropertyId, onSelectProperty }: GamePageProps) {
  const { metrics, save, reputation } = dashboard;
  const cashValues = dashboard.reports.length > 0
    ? [dashboard.reports[0].startingCash, ...dashboard.reports.map((report) => report.endingCash)]
    : [];
  const primaryProperty = dashboard.properties.find((property) => property.id === selectedPropertyId) ?? dashboard.properties[0];
  const reputationRows = [
    ['Commerciale', reputation.commercial],
    ['Artistica', reputation.artistic],
    ['Collezionisti', reputation.collectors],
    ['Critica', reputation.critics],
    ['Internazionale', reputation.international],
  ] as const;

  return (
    <div className="dashboard-page">
      <section className="welcome-row"><div><span className="eyebrow">Buongiorno, {save.ownerName.split(' ')[0]}</span><h2>La tua presenza nel mondo dell’arte.</h2><p>{save.philosophy} · Specializzazione {save.specialization.toLowerCase()}</p></div><button className="button button-primary" onClick={() => navigate('market')}>Esplora il market desk <ArrowUpRight size={17} /></button></section>
      <GalleryLifePanel life={dashboard.life} navigate={navigate} />
      <section className="metric-grid metric-grid-4">
        <article className="metric-card"><div className="metric-icon"><WalletCards size={19} /></div><span>Liquidità disponibile</span><strong>{formatMoney(metrics.cash)}</strong><small>Patrimonio netto {formatMoney(metrics.netWorth, true)}</small></article>
        <article className="metric-card"><div className="metric-icon"><Images size={19} /></div><span>Valore inventario</span><strong>{formatMoney(metrics.inventoryValue)}</strong><small>{metrics.artworkCount} {metrics.artworkCount === 1 ? 'opera posseduta' : 'opere possedute'}</small></article>
        <article className="metric-card"><div className="metric-icon"><Building2 size={19} /></div><span>Patrimonio immobiliare</span><strong>{formatMoney(metrics.realEstateValue)}</strong><small>{dashboard.properties.length} {dashboard.properties.length === 1 ? 'sede registrata' : 'sedi registrate'}</small></article>
        <article className="metric-card"><div className="metric-icon"><TrendingUp size={19} /></div><span>Flusso ultima settimana</span><strong className={metrics.weeklyCashFlow < 0 ? 'negative' : 'positive'}>{formatMoney(metrics.weeklyCashFlow)}</strong><small>Oneri mensili {formatMoney(metrics.monthlyObligations, true)}</small></article>
      </section>

      <div className="dashboard-grid">
        <section className="panel cash-panel"><header className="panel-header"><div><span className="eyebrow">CASH POSITION</span><h3>Andamento della liquidità</h3></div><button className="text-button" onClick={() => navigate('finance')}>Dettaglio finanze <ArrowRight size={15} /></button></header><div className="cash-chart-value"><strong>{formatMoney(metrics.cash)}</strong><span>Valore teorico delle opere non incluso</span></div><Sparkline values={cashValues} positive={metrics.weeklyCashFlow >= 0} />{cashValues.length < 2 && <p className="panel-note">Il grafico si attiverà dopo la prima simulazione settimanale.</p>}</section>
        <section className="panel reputation-panel"><header className="panel-header"><div><span className="eyebrow">BRAND EQUITY</span><h3>Reputazione</h3></div><strong className="reputation-total">{Math.round(reputation.commercial)}<small>/100</small></strong></header><div className="reputation-list">{reputationRows.map(([label, value]) => <div key={label}><span>{label}</span><div className="reputation-track"><i style={{ width: `${value}%` }} /></div><strong>{Math.round(value)}</strong></div>)}</div></section>
      </div>

      <div className="dashboard-grid dashboard-grid-secondary">
        <section className="panel"><header className="panel-header"><div><span className="eyebrow">MARKET INDICES</span><h3>Indici per categoria</h3></div><button className="text-button" onClick={() => navigate('valuations')}>Analisi quotazioni <ArrowRight size={15} /></button></header><div className="index-list">{dashboard.marketIndices.map((index) => <div className="index-row" key={index.category}><span>{index.category}</span><div className="index-track"><i style={{ width: `${Math.max(4, Math.min(100, index.value / 2))}%` }} /></div><strong>{index.value.toFixed(1)}</strong><span className={index.change >= 0 ? 'positive' : 'negative'}>{formatPercent(index.change)}</span></div>)}</div></section>
        <section className="panel property-panel">
          <header className="panel-header"><div><span className="eyebrow">HEADQUARTERS</span><h3>La tua sede</h3></div><button className="text-button" onClick={() => navigate('map')}>Mappa <ArrowRight size={15} /></button></header>
          {dashboard.properties.length > 1 && <label className="property-selector"><span>Sede da visualizzare</span><select aria-label="Sede da visualizzare" value={primaryProperty.id} onChange={(event) => onSelectProperty(event.target.value)}>{dashboard.properties.map((property) => <option key={property.id} value={property.id}>{property.property.name} · {property.property.neighborhood}</option>)}</select></label>}
          {primaryProperty ? <div className="property-summary"><div className="property-visual"><Building2 size={30} /><span>{primaryProperty.property.borough}</span></div><h3>{primaryProperty.property.name}</h3><p><MapPin size={14} /> {primaryProperty.property.address}</p><div><span>{primaryProperty.tenure === 'purchase' ? 'Proprietà' : 'Affitto'}</span><strong>{primaryProperty.property.area} m² · {primaryProperty.property.rooms} sale</strong></div><button className="button button-outline button-full" onClick={() => navigate('gallery')}>Apri il viewer 3D</button></div> : <EmptyState icon={<Building2 size={25} />} title="Nessuna sede selezionata" description="Esplora gli annunci simulati sulla mappa reale e scegli tra acquisto e affitto." action={<button className="button button-primary" onClick={() => navigate('map')}>Trova la tua galleria</button>} />}
        </section>
      </div>

      <div className="dashboard-grid dashboard-grid-secondary">
        <section className="panel"><header className="panel-header"><div><span className="eyebrow">CITY DESK</span><h3>Ultime dal mondo dell’arte</h3></div><button className="text-button" onClick={() => navigate('news')}>Giornale <ArrowRight size={15} /></button></header><div className="news-compact-list">{dashboard.recentNews.slice(0, 4).map((news) => <article key={news.id}><span className={`news-tone ${news.tone}`} /><div><span>{news.category} · {formatDate(news.gameDate)}</span><h4>{news.headline}</h4></div></article>)}</div></section>
        <section className="panel"><header className="panel-header"><div><span className="eyebrow">LEDGER</span><h3>Ultime operazioni</h3></div><button className="text-button" onClick={() => navigate('finance')}>Registro <ArrowRight size={15} /></button></header>{dashboard.recentTransactions.length === 0 ? <EmptyState title="Nessuna operazione" description="Acquista un immobile o un’opera per aprire il tuo registro contabile." /> : <div className="transaction-compact">{dashboard.recentTransactions.slice(0, 5).map((transaction) => <div key={transaction.id}><span><strong>{transaction.description}</strong><small>Settimana {transaction.week} · {transaction.counterparty}</small></span><strong className={transaction.amount >= 0 ? 'positive' : ''}>{formatMoney(transaction.amount)}</strong></div>)}</div>}</section>
      </div>
    </div>
  );
}
