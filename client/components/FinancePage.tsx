import { useEffect, useState } from 'react';
import { Download, Landmark, Scale, WalletCards } from 'lucide-react';
import type { Paginated, Transaction } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatPercent } from '../lib/format';
import { LoadingBlock, Pagination, Sparkline } from './ui';

export function FinancePage({ dashboard }: GamePageProps) {
  const [transactions, setTransactions] = useState<Paginated<Transaction> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const saveId = dashboard.save.id;

  useEffect(() => {
    let active = true;
    setTransactions(null);
    api.transactions(saveId, page).then((result) => { if (active) setTransactions(result); }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [saveId, page, dashboard.save.updatedAt]);

  const cashValues = dashboard.reports.length > 0 ? [dashboard.reports[0].startingCash, ...dashboard.reports.map((report) => report.endingCash)] : [];
  return (
    <div>
      <section className="metric-grid metric-grid-4">
        <article className="metric-card"><WalletCards size={19} /><span>Liquidità</span><strong>{formatMoney(dashboard.metrics.cash)}</strong><small>Disponibile per nuove operazioni</small></article>
        <article className="metric-card"><Scale size={19} /><span>Patrimonio netto</span><strong>{formatMoney(dashboard.metrics.netWorth)}</strong><small>Liquidità + opere + immobili + veicoli</small></article>
        <article className="metric-card"><Landmark size={19} /><span>Valore teorico opere</span><strong>{formatMoney(dashboard.metrics.inventoryValue)}</strong><small>Non confondibile con liquidità</small></article>
        <article className="metric-card"><Download size={19} /><span>Debiti</span><strong>{formatMoney(dashboard.metrics.debt)}</strong><small>{dashboard.metrics.debt > 0 ? 'Scoperto da rientrare' : 'Nessun finanziamento attivo'}</small></article>
      </section>
      <div className="finance-grid">
        <section className="panel"><header className="panel-header"><div><span className="eyebrow">CASH FLOW</span><h3>Liquidità storica</h3></div></header><Sparkline values={cashValues} /><div className="report-table-wrap"><table><thead><tr><th>Settimana</th><th>Data</th><th>Ricavi</th><th>Costi</th><th>Mercato</th><th>Cassa finale</th></tr></thead><tbody>{[...dashboard.reports].reverse().map((report) => <tr key={report.week}><td>#{report.week}</td><td>{formatDate(report.gameDate)}</td><td className="positive">{formatMoney(report.salesRevenue + report.servicesRevenue)}</td><td>{formatMoney(report.purchaseCosts + report.operatingCosts)}</td><td className={report.averageMarketChange >= 0 ? 'positive' : 'negative'}>{formatPercent(report.averageMarketChange)}</td><td><strong>{formatMoney(report.endingCash)}</strong></td></tr>)}</tbody></table>{dashboard.reports.length === 0 && <p className="panel-note">Nessuna settimana chiusa. Usa i controlli temporali per generare il primo bilancio.</p>}</div></section>
        <section className="panel obligations-panel"><span className="eyebrow">OBBLIGHI RICORRENTI</span><h3>Costi ogni quattro settimane</h3><strong>{formatMoney(dashboard.metrics.monthlyObligations)}</strong><p>Affitti, utenze, stipendi e manutenzione delle installazioni. Acquisti di opere e vendite sono registrati separatamente.</p><div><span>Immobili propri</span><strong>{formatMoney(dashboard.metrics.realEstateValue)}</strong></div><div><span>Opere in inventario</span><strong>{dashboard.metrics.artworkCount}</strong></div><div><span>Valore residuo veicoli</span><strong>{formatMoney(dashboard.metrics.vehicleValue)}</strong></div></section>
      </div>
      <section className="panel ledger-panel"><header className="panel-header"><div><span className="eyebrow">GENERAL LEDGER</span><h3>Registro delle transazioni</h3></div><span>{transactions?.total ?? 0} operazioni</span></header>{error && <div className="form-error">{error}</div>}{!transactions ? <LoadingBlock label="Lettura del registro" /> : <><div className="table-scroll"><table><thead><tr><th>Data</th><th>Operazione</th><th>Controparte</th><th>Settimana</th><th className="align-right">Importo</th></tr></thead><tbody>{transactions.items.map((transaction) => <tr key={transaction.id}><td>{formatDate(transaction.gameDate)}</td><td><strong>{transaction.description}</strong><small className="table-subtitle">{transaction.type}</small></td><td>{transaction.counterparty}</td><td>#{transaction.week}</td><td className={`align-right ${transaction.amount >= 0 ? 'positive' : 'negative'}`}><strong>{transaction.amount >= 0 ? '+' : ''}{formatMoney(transaction.amount)}</strong></td></tr>)}</tbody></table>{transactions.items.length === 0 && <p className="panel-note">Il registro è vuoto.</p>}</div><Pagination page={transactions.page} totalPages={transactions.totalPages} onPage={setPage} /></>}</section>
    </div>
  );
}
