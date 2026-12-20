import type { WeeklyReport } from '../../shared/types';
import { formatDate, formatMoney, formatPercent } from '../lib/format';
import { Modal } from './ui';

export function ReportModal({ reports, onClose }: { reports: WeeklyReport[]; onClose: () => void }) {
  const latest = reports[reports.length - 1];
  if (!latest) return null;
  const totals = reports.reduce((accumulator, report) => ({
    revenue: accumulator.revenue + report.salesRevenue + report.servicesRevenue,
    costs: accumulator.costs + report.purchaseCosts + report.operatingCosts,
    sales: accumulator.sales + report.salesCount,
    incidents: accumulator.incidents + report.incidentsCount,
    restorations: accumulator.restorations + report.restorationsCount,
  }), { revenue: 0, costs: 0, sales: 0, incidents: 0, restorations: 0 });
  return (
    <Modal title={reports.length === 1 ? `Report · settimana ${latest.week}` : `Report · ${reports.length} settimane`} eyebrow={formatDate(latest.gameDate, true)} onClose={onClose} wide>
      <div className="report-hero"><span>Liquidità finale</span><strong>{formatMoney(latest.endingCash)}</strong><small className={latest.endingCash - latest.startingCash >= 0 ? 'positive' : 'negative'}>{formatMoney(latest.endingCash - latest.startingCash)} nell’ultima settimana</small></div>
      {reports.length > 1 && <div className="metric-grid metric-grid-3 report-totals"><div><span>Ricavi del periodo</span><strong>{formatMoney(totals.revenue)}</strong></div><div><span>Costi e acquisizioni</span><strong>{formatMoney(totals.costs)}</strong></div><div><span>Opere vendute</span><strong>{totals.sales}</strong></div></div>}
      <div className="metric-grid metric-grid-4">
        <div><span>Ricavi vendite</span><strong>{formatMoney(latest.salesRevenue)}</strong></div>
        <div><span>Ricavi servizi</span><strong>{formatMoney(latest.servicesRevenue)}</strong></div>
        <div><span>Acquisizioni</span><strong>{formatMoney(latest.purchaseCosts)}</strong></div>
        <div><span>Costi operativi</span><strong>{formatMoney(latest.operatingCosts)}</strong></div>
        <div><span>Mercato medio</span><strong className={latest.averageMarketChange >= 0 ? 'positive' : 'negative'}>{formatPercent(latest.averageMarketChange)}</strong></div>
      </div>
      <div className="report-incident-summary"><span>Visitatori: <strong>{latest.visitorsCount}</strong> · Biglietti: <strong>{formatMoney(latest.ticketRevenue)}</strong></span><span>Eventi: <strong>{latest.eventsCount}</strong> · Ricavi: <strong>{formatMoney(latest.eventsRevenue)}</strong></span><span>Incidenti: <strong>{latest.incidentsCount}</strong></span><span>Restauri completati: <strong>{latest.restorationsCount}</strong></span>{reports.length > 1 && <span>Periodo: {totals.incidents} incidenti · {totals.restorations} restauri</span>}</div>
      <div className="report-headlines"><h3>Avvenimenti rilevanti</h3>{latest.headlines.map((headline, index) => <div key={`${headline}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span><p>{headline}</p></div>)}</div>
      <div className="modal-actions"><button className="button button-primary" onClick={onClose}>Continua a giocare</button></div>
    </Modal>
  );
}
