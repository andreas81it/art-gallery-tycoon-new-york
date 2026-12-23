import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { WeeklyReport } from '../shared/types.js';
import { createRandom, pick, roundMoney } from '../shared/rng.js';
import { addWeeks, localId, type Row } from './db.js';
import { CATEGORIES } from './content.js';
import { clamp, money } from './format.js';
import { mapReport } from './mappers.js';
import { completeRestorations, processIncidents } from './conservation.js';
import { getOperationalEffects, openHoursPerWeek, scheduleFromRow } from './operations.js';
import { completeScheduledEvents } from './events.js';
import { insertNews, insertTransaction } from './ledger.js';
import { recordCollectorSale, simulateGalleryLife } from './life.js';
import { advanceExhibitions } from './exhibitions.js';
import { ensureActiveAuctions } from './auctions.js';
import { produceArtistWorks } from './production.js';

export { insertNews, insertTransaction } from './ledger.js';

export function advanceSimulation(database: DatabaseSync, saveId: string, weeks: number): WeeklyReport[] {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) throw new Error('SAVE_NOT_FOUND');
  const reports: WeeklyReport[] = [];
  database.exec('BEGIN IMMEDIATE');
  try {
    for (let index = 0; index < weeks; index += 1) {
      reports.push(simulateWeek(database, saveId));
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return reports;
}

function simulateWeek(database: DatabaseSync, saveId: string): WeeklyReport {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row;
  const previousWeek = Number(save.week);
  const week = previousWeek + 1;
  const gameDate = addWeeks(String(save.game_date), 1);
  const seed = String(save.seed);
  const startingCash = Number(save.cash);
  let cash = startingCash;
  let salesRevenue = 0;
  let servicesRevenue = 0;
  let ticketRevenue = 0;
  let eventsRevenue = 0;
  let visitorsCount = 0;
  let eventsCount = 0;
  let eventReputation = 0;
  let eventPopularity = 0;
  let eventSalesBonus = 0;
  let purchaseCosts = 0;
  let operatingCosts = 0;
  let salesCount = 0;
  let purchasesCount = 0;
  const headlines: string[] = [];
  const effects = getOperationalEffects(database, saveId);
  const completedRestorations = completeRestorations(database, saveId, week);
  for (const artwork of completedRestorations) {
    headlines.push(`Restauro completato: ${artwork.title}`);
    insertNews(database, saveId, week, gameDate, 'Conservazione', `Restauro completato: ${artwork.title}`, `L’opera torna disponibile in galleria con condizione ${artwork.restored_condition}/100.`, 'positive');
  }
  if (effects.serviceWeekly > 0) {
    servicesRevenue = effects.serviceWeekly;
    cash += servicesRevenue;
    insertTransaction(database, saveId, week, gameDate, 'services', servicesRevenue, 'Visitatori ed eventi', 'Ricavi da caffè, area VIP, spazio eventi e servizi digitali');
  }

  const categoryChanges = new Map<string, number>();
  const indexUpdate = database.prepare(`
    INSERT INTO market_indices (save_id, category, week, value, change)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(save_id, category, week) DO UPDATE SET value = excluded.value, change = excluded.change
  `);
  for (const category of CATEGORIES) {
    const previous = database.prepare(`
      SELECT value FROM market_indices WHERE save_id = ? AND category = ? ORDER BY week DESC LIMIT 1
    `).get(saveId, category.name) as Row | undefined;
    const random = createRandom(`${seed}:${week}:index:${category.name}`);
    const change = roundMoney((random() - 0.48) * 4.2);
    const value = roundMoney(Number(previous?.value ?? 100) * (1 + change / 100));
    indexUpdate.run(saveId, category.name, week, value, change);
    categoryChanges.set(category.name, change);
  }

  database.prepare("UPDATE artist_contracts SET status = 'expired' WHERE save_id = ? AND status = 'active' AND end_week < ?").run(saveId, week);
  const activeContracts = new Set<string>();
  for (const row of database.prepare("SELECT artist_id FROM artist_contracts WHERE save_id = ? AND status = 'active' AND end_week >= ?").all(saveId, week) as Row[]) {
    activeContracts.add(String(row.artist_id));
  }

  const artists = new Map<string, { reputation: number; popularity: number; potential: number }>();
  for (const row of database.prepare('SELECT id, reputation, popularity, potential FROM artists WHERE save_id = ? ORDER BY rowid').all(saveId) as Row[]) {
    artists.set(String(row.id), { reputation: Number(row.reputation), popularity: Number(row.popularity), potential: Number(row.potential ?? 50) });
  }
  const artworkRows = database.prepare(`
    SELECT id, artist_id, category, current_value, condition, owner, availability FROM artworks WHERE save_id = ? ORDER BY rowid
  `).all(saveId) as Row[];
  const valuationInsert = database.prepare(`
    INSERT INTO artwork_valuations (save_id, artwork_id, week, game_date, value, reason)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const artworkUpdate = database.prepare('UPDATE artworks SET current_value = ? WHERE id = ? AND save_id = ?');
  let changeSum = 0;

  for (const artwork of artworkRows) {
    const artist = artists.get(String(artwork.artist_id)) ?? { reputation: 50, popularity: 50, potential: 50 };
    const random = createRandom(`${seed}:${week}:valuation:${localId(saveId, String(artwork.id))}`);
    const indexChange = categoryChanges.get(String(artwork.category)) ?? 0;
    const noise = (random() - 0.495) * 3.4;
    const reputationEffect = (artist.reputation - 50) * 0.009;
    const conditionEffect = (Number(artwork.condition) - 85) * 0.006;
    const exclusivityEffect = activeContracts.has(String(artwork.artist_id)) && artwork.owner === 'player' && artwork.availability === 'gallery'
      ? 0.4 + artist.potential / 100
      : 0;
    const change = clamp(noise + reputationEffect + conditionEffect + indexChange * 0.32 + exclusivityEffect, -14, 18);
    const previousValue = Number(artwork.current_value);
    const value = roundMoney(Math.max(100, previousValue * (1 + change / 100)));
    const reason = Math.abs(change) >= 5
      ? `${change > 0 ? 'Domanda in crescita' : 'Vendite comparabili deboli'} e indice ${artwork.category} ${indexChange >= 0 ? '+' : ''}${indexChange}%`
      : 'Aggiustamento settimanale di domanda, offerta e condizioni';
    artworkUpdate.run(value, artwork.id, saveId);
    valuationInsert.run(saveId, artwork.id, week, gameDate, value, reason);
    changeSum += change;
  }

  const artistUpdate = database.prepare('UPDATE artists SET reputation = ?, popularity = ?, quotation = quotation * ? WHERE id = ? AND save_id = ?');
  for (const [artistId, artist] of artists) {
    const random = createRandom(`${seed}:${week}:artist:${localId(saveId, artistId)}`);
    const exclusive = activeContracts.has(artistId);
    const reputation = exclusive
      ? clamp(artist.reputation + 0.4 + artist.potential / 90 + (random() - 0.5) * 0.5, 0, 100)
      : clamp(artist.reputation + (random() - 0.49) * 1.8, 0, 100);
    const popularity = exclusive
      ? clamp(artist.popularity + 0.5 + artist.potential / 80 + (random() - 0.5) * 0.6, 0, 100)
      : clamp(artist.popularity + (random() - 0.48) * 2.4, 0, 100);
    artistUpdate.run(roundMoney(reputation), roundMoney(popularity), 1 + (reputation - artist.reputation) / 500, artistId, saveId);
  }

  const production = produceArtistWorks(database, saveId, week, gameDate);
  if (production.worksCount > 0) {
    headlines.push(`Nuove produzioni: ${production.worksCount} opere da ${production.artistsCount} artisti`);
    insertNews(
      database, saveId, week, gameDate, 'Artisti',
      `${production.worksCount} nuove opere entrano nel mondo dell’arte`,
      `${production.artistsCount} artisti viventi hanno completato nuovi lavori, inclusi ${production.emergingWorks} di artisti emergenti. Gli emergenti seguono un ciclo di 4 settimane, gli altri artisti di 8; le opere sono disponibili nel market o nei portfolio degli studi.`,
      'positive',
    );
  }

  const incidents = processIncidents(database, saveId, week, gameDate);
  for (const incident of incidents) {
    const isTheft = incident.type === 'theft';
    headlines.push(`${isTheft ? 'Furto' : 'Danno'}: ${incident.title}`);
    insertNews(
      database, saveId, week, gameDate, 'Sicurezza',
      `${isTheft ? 'Furto' : 'Danno'} — ${incident.title}`,
      isTheft
        ? 'L’opera è registrata come rubata, non è vendibile e costituisce un rischio reputazionale. Dalla scheda conservativa puoi finanziare un recupero.'
        : `Condizione scesa a ${incident.condition}/100 e valore aggiornato a ${money(incident.value)}. L’opera può ora essere restaurata.`,
      'negative',
    );
  }

  const properties = database.prepare(`
    SELECT pp.*, p.area, p.name FROM player_properties pp JOIN properties p ON p.id = pp.property_id
    WHERE pp.save_id = ? ORDER BY pp.acquired_week
  `).all(saveId) as Row[];
  for (const property of properties) {
    const schedule = scheduleFromRow(property);
    const dailyHours = openHoursPerWeek([1], schedule.openTime, schedule.closeTime);
    const random = createRandom(`${seed}:${week}:visitors:${localId(saveId, String(property.property_id))}`);
    const priceFactor = Math.min(1, Math.max(0.2, 1 - schedule.ticketPrice / 200));
    const potential = schedule.openDays.length * (3 + dailyHours * 1.4) * (0.55 + Number(save.reputation_commercial) / 100) * (1 + effects.salesBonus);
    const visitors = Math.max(0, Math.round(potential * priceFactor * (0.75 + random() * 0.5)));
    const revenue = roundMoney(visitors * schedule.ticketPrice);
    visitorsCount += visitors;
    ticketRevenue = roundMoney(ticketRevenue + revenue);
    if (revenue > 0) {
      cash += revenue;
      insertTransaction(database, saveId, week, gameDate, 'tickets', revenue, String(property.name), `Biglietti: ${visitors} visitatori`);
    }
  }
  servicesRevenue = roundMoney(servicesRevenue + ticketRevenue);
  if (ticketRevenue > 0) headlines.push(`Biglietti: ${visitorsCount} visitatori, ${money(ticketRevenue)}`);

  const completedEvents = completeScheduledEvents(database, saveId, week);
  for (const event of completedEvents) {
    cash += event.revenue;
    servicesRevenue = roundMoney(servicesRevenue + event.revenue);
    eventsRevenue = roundMoney(eventsRevenue + event.revenue);
    visitorsCount += event.actualVisitors;
    eventsCount += 1;
    eventReputation += event.reputationEffect;
    eventPopularity += event.popularityEffect;
    eventSalesBonus += event.salesEffect;
    headlines.push(`${event.title}: ${event.actualVisitors} ospiti, ${money(event.revenue)}`);
    insertTransaction(database, saveId, week, gameDate, 'event_revenue', event.revenue, 'Biglietteria eventi', `Evento: ${event.title}`);
    insertNews(database, saveId, week, gameDate, 'Eventi', `${event.title} si è concluso`, `${event.actualVisitors} partecipanti e ${money(event.revenue)} di bigliettazione. Reputazione +${event.reputationEffect}, popolarità +${event.popularityEffect}, bonus vendite +${Math.round(event.salesEffect * 100)}%.`, event.reputationEffect >= 0 ? 'positive' : 'negative');
  }

  if (week % 4 === 0) {
    const obligations = database.prepare(`
      SELECT pp.monthly_obligation, p.monthly_cost
      FROM player_properties pp JOIN properties p ON p.id = pp.property_id
      WHERE pp.save_id = ?
    `).all(saveId) as Row[];
    const fixedPropertyCosts = obligations.reduce((total, row) => total + Number(row.monthly_obligation), 0);
    const variablePropertyCosts = obligations.reduce((total, row) => total + Number(row.monthly_cost), 0);
    const propertyCosts = roundMoney(fixedPropertyCosts + variablePropertyCosts * effects.operatingMultiplier);
    operatingCosts = roundMoney(propertyCosts + effects.monthlySalaries + effects.monthlyInstallations);
    if (propertyCosts > 0) {
      cash -= propertyCosts;
      insertTransaction(database, saveId, week, gameDate, 'operating', -propertyCosts, 'Gestione immobili', 'Affitti, utenze e manutenzione mensile');
      headlines.push(`Costi immobili: ${money(propertyCosts)}`);
    }
    if (effects.monthlySalaries > 0) {
      cash -= effects.monthlySalaries;
      insertTransaction(database, saveId, week, gameDate, 'payroll', -effects.monthlySalaries, 'Personale', 'Stipendi mensili del team attivo');
      headlines.push(`Stipendi: ${money(effects.monthlySalaries)}`);
    }
    if (effects.monthlyInstallations > 0) {
      cash -= effects.monthlyInstallations;
      insertTransaction(database, saveId, week, gameDate, 'operating', -effects.monthlyInstallations, 'Servizi e sicurezza', 'Manutenzione mensile di aree e installazioni attive');
      headlines.push(`Installazioni: ${money(effects.monthlyInstallations)}`);
    }
  }

  const collectors = database.prepare('SELECT * FROM collectors WHERE save_id = ? ORDER BY rowid').all(saveId) as Row[];
  const listings = database.prepare(`
    SELECT * FROM artworks WHERE save_id = ? AND owner = 'player' AND availability = 'market'
      AND condition_status = 'ok' AND asking_price IS NOT NULL ORDER BY rowid
  `).all(saveId) as Row[];
  const reputationCommercial = Number(save.reputation_commercial);

  for (const artwork of listings) {
    const random = createRandom(`${seed}:${week}:sale:${localId(saveId, String(artwork.id))}`);
    const askingPrice = Number(artwork.asking_price);
    const value = Number(artwork.current_value);
    const ratio = askingPrice / Math.max(1, value);
    const baseProbability = ratio <= 1 ? 0.24 : ratio <= 1.2 ? 0.11 : ratio <= 1.5 ? 0.035 : 0.008;
    const probability = Math.min(0.92, baseProbability + reputationCommercial * 0.0008 + effects.salesBonus + eventSalesBonus);
    if (random() > probability || collectors.length === 0) continue;

    const start = Math.floor(random() * collectors.length);
    let collector: Row | undefined;
    for (let offset = 0; offset < collectors.length; offset += 1) {
      const candidate = collectors[(start + offset) % collectors.length];
      const affinity = candidate.preferred_category === artwork.category ? 1 : 0;
      if (Number(candidate.liquidity) >= askingPrice && (affinity || random() > 0.65)) {
        collector = candidate;
        break;
      }
    }
    if (!collector) continue;

    const collectorId = String(collector.id);
    const collectorName = String(collector.name);
    database.prepare(`
      UPDATE artworks SET owner = ?, availability = 'collection', location = 'Collezione privata', asking_price = NULL
      WHERE id = ? AND save_id = ?
    `).run(`collector:${collectorId}`, artwork.id, saveId);
    database.prepare('UPDATE collectors SET liquidity = liquidity - ?, relationship = relationship + 2 WHERE id = ?').run(askingPrice, collectorId);
    cash += askingPrice;
    salesRevenue += askingPrice;
    salesCount += 1;
    insertTransaction(database, saveId, week, gameDate, 'sale', askingPrice, collectorName, `Vendita: ${artwork.title}`, String(artwork.id));
    recordCollectorSale(database, saveId, collectorId, collectorName, week, String(artwork.title), askingPrice, String(collector.preferred_category));
    if (headlines.length < 5) headlines.push(`${artwork.title} venduta a ${collectorName} per ${money(askingPrice)}`);
  }

  const competitorRows = database.prepare('SELECT * FROM competitors WHERE save_id = ? ORDER BY rowid').all(saveId) as Row[];
  const availableMarket = database.prepare(`
    SELECT id, title, asking_price FROM artworks
    WHERE save_id = ? AND owner <> 'player' AND availability = 'market' AND asking_price IS NOT NULL
    ORDER BY rowid LIMIT 80
  `).all(saveId) as Row[];
  for (const artwork of availableMarket) {
    const random = createRandom(`${seed}:${week}:competitor-purchase:${localId(saveId, String(artwork.id))}`);
    if (random() > 0.08 || competitorRows.length === 0) continue;
    const competitor = pick(random, competitorRows);
    const price = Number(artwork.asking_price);
    const liquidity = database.prepare('SELECT cash FROM competitors WHERE id = ?').get(competitor.id) as Row;
    if (Number(liquidity.cash) < price) continue;
    database.prepare(`
      UPDATE artworks SET owner = ?, availability = 'collection', location = ?, asking_price = NULL
      WHERE id = ? AND save_id = ?
    `).run(String(competitor.name), String(competitor.name), artwork.id, saveId);
    database.prepare('UPDATE competitors SET cash = cash - ? WHERE id = ?').run(price, competitor.id);
  }

  const auctions = database.prepare(`
    SELECT * FROM auctions WHERE save_id = ? AND status = 'active' ORDER BY ends_week, rowid
  `).all(saveId) as Row[];
  for (const auction of auctions) {
    const artwork = database.prepare('SELECT * FROM artworks WHERE id = ? AND save_id = ?').get(auction.artwork_id, saveId) as Row;
    const random = createRandom(`${seed}:${week}:auction:${localId(saveId, String(auction.id))}`);
    const ends = Number(auction.ends_week) <= week;

    if (!ends && random() < 0.24 && competitorRows.length > 0) {
      const competitor = pick(random, competitorRows);
      const nextBid = Number(auction.current_bid) === 0
        ? Number(auction.starting_bid)
        : Number(auction.current_bid) + Number(auction.minimum_increment);
      const liquidity = database.prepare('SELECT cash FROM competitors WHERE id = ?').get(competitor.id) as Row;
      if (Number(liquidity.cash) >= nextBid) {
        const previousBidder = String(auction.bidder);
        database.prepare('UPDATE auctions SET current_bid = ?, bidder = ? WHERE id = ?').run(nextBid, competitor.name, auction.id);
        if (previousBidder === 'player') headlines.push(`Offerta superata su ${artwork.title}: ora ${money(nextBid)}`);
      }
    }

    const current = database.prepare('SELECT * FROM auctions WHERE id = ?').get(auction.id) as Row;
    if (!ends) continue;
    const bidder = String(current.bidder);
    const finalBid = Number(current.current_bid);

    if (bidder === 'player' && cash >= finalBid) {
      cash -= finalBid;
      purchaseCosts += finalBid;
      purchasesCount += 1;
      database.prepare(`
        UPDATE artworks SET owner = 'player', availability = 'gallery', location = ?, purchase_price = ?, asking_price = NULL
        WHERE id = ? AND save_id = ?
      `).run(String(save.gallery_name), finalBid, artwork.id, saveId);
      database.prepare("UPDATE auctions SET status = 'won' WHERE id = ?").run(auction.id);
      insertTransaction(database, saveId, week, gameDate, 'auction_purchase', -finalBid, 'Casa d’aste', `Aggiudicazione: ${artwork.title}`, String(artwork.id));
      headlines.push(`Aggiudicata ${artwork.title} per ${money(finalBid)}`);
      insertNews(database, saveId, week, gameDate, 'Aste', `Tua l’opera ${artwork.title}`, `Aggiudicazione di ${money(finalBid)}. L’opera è ora nel tuo inventario.`, 'positive');
    } else if (bidder && bidder !== 'player') {
      const competitor = database.prepare('SELECT * FROM competitors WHERE save_id = ? AND name = ?').get(saveId, bidder) as Row | undefined;
      if (competitor && Number(competitor.cash) >= finalBid) {
        database.prepare('UPDATE competitors SET cash = cash - ? WHERE id = ?').run(finalBid, competitor.id);
        database.prepare(`
          UPDATE artworks SET owner = ?, availability = 'collection', location = ?, asking_price = NULL
          WHERE id = ? AND save_id = ?
        `).run(bidder, bidder, artwork.id, saveId);
        database.prepare("UPDATE auctions SET status = 'sold' WHERE id = ?").run(auction.id);
      }
    } else {
      database.prepare("UPDATE auctions SET status = ? WHERE id = ?").run(bidder === 'player' ? 'lost' : 'expired', auction.id);
      database.prepare(`
        UPDATE artworks SET owner = 'Art dealer', availability = 'market', location = 'Market desk', asking_price = ROUND(current_value * 1.15, 2)
        WHERE id = ? AND save_id = ?
      `).run(artwork.id, saveId);
      if (bidder === 'player') headlines.push(`Aggiudicazione non completata per ${artwork.title}: liquidità insufficiente`);
    }
    const unresolved = database.prepare('SELECT status FROM auctions WHERE id = ?').get(auction.id) as Row;
    if (unresolved.status === 'active') {
      database.prepare("UPDATE auctions SET status = 'expired' WHERE id = ?").run(auction.id);
      database.prepare(`
        UPDATE artworks SET owner = 'Art dealer', availability = 'market', location = 'Market desk', asking_price = ROUND(current_value * 1.15, 2)
        WHERE id = ? AND save_id = ?
      `).run(artwork.id, saveId);
    }
  }

  const restockedAuctions = ensureActiveAuctions(database, saveId, week);
  if (restockedAuctions > 0) {
    headlines.push(`${restockedAuctions} nuovi lotti pubblicati nella sala aste`);
  }

  const averageMarketChange = artworkRows.length > 0 ? changeSum / artworkRows.length : 0;
  const incidentPenalty = incidents.length * 0.55;
  let commercial = clamp(reputationCommercial + salesCount * 0.16 + effects.reputationBonus + eventReputation - incidentPenalty, 0, 100);
  let collectorReputation = clamp(Number(save.reputation_collectors) + salesCount * 0.22 + effects.reputationBonus * 0.5 + eventReputation * 0.7 - incidentPenalty, 0, 100);
  let artisticReputation = clamp(Number(save.reputation_artistic) + effects.reputationBonus * 0.8 + eventReputation * 0.6 - incidents.filter((incident) => incident.type === 'damage').length * 0.2, 0, 100);
  const internationalReputation = clamp(Number(save.reputation_international) + eventPopularity * 0.5, 0, 100);

  const lifeSales = simulateGalleryLife(database, saveId, previousWeek, week, gameDate, { commercial, artistic: artisticReputation });
  if (lifeSales.salesCount > 0) {
    cash += lifeSales.salesRevenue;
    salesRevenue = roundMoney(salesRevenue + lifeSales.salesRevenue);
    salesCount += lifeSales.salesCount;
    commercial = clamp(commercial + lifeSales.salesCount * 0.16, 0, 100);
    collectorReputation = clamp(collectorReputation + lifeSales.salesCount * 0.22, 0, 100);
    headlines.push(`Visite e trattative: ${lifeSales.salesCount} ${lifeSales.salesCount === 1 ? 'vendita diretta' : 'vendite dirette'} per ${money(lifeSales.salesRevenue)}`);
  }

  const exhibitionResult = advanceExhibitions(database, saveId, week, gameDate);
  visitorsCount += exhibitionResult.visitors;
  if (exhibitionResult.visitors > 0) {
    headlines.push(`Mostre curatoriali: ${exhibitionResult.visitors} visite`);
  }
  if (exhibitionResult.salesCount > 0) {
    cash += exhibitionResult.salesRevenue;
    salesRevenue = roundMoney(salesRevenue + exhibitionResult.salesRevenue);
    salesCount += exhibitionResult.salesCount;
    commercial = clamp(commercial + exhibitionResult.salesCount * 0.16, 0, 100);
    headlines.push(`Vendite durante le mostre: ${money(exhibitionResult.salesRevenue)}`);
  }
  if (exhibitionResult.reputationEffect > 0) {
    commercial = clamp(commercial + exhibitionResult.reputationEffect * 0.5, 0, 100);
    artisticReputation = clamp(artisticReputation + exhibitionResult.reputationEffect, 0, 100);
  }
  collectorReputation = clamp(collectorReputation + exhibitionResult.salesCount * 0.22, 0, 100);

  if (salesCount > 0) {
    insertNews(
      database, saveId, week, gameDate, 'Vendite',
      `${salesCount} ${salesCount === 1 ? 'vendita conclusa' : 'vendite concluse'} questa settimana`,
      `Ricavo lordo di ${money(salesRevenue)}. Le relazioni con i collezionisti alimentano la domanda futura.`,
      'positive',
    );
  }

  database.prepare(`
    UPDATE saves SET week = ?, game_date = ?, city_time_minutes = 540, city_day_offset = 0, cash = ?, reputation_commercial = ?,
      reputation_collectors = ?, reputation_artistic = ?, reputation_international = ?, updated_at = ? WHERE id = ?
  `).run(week, gameDate, roundMoney(cash), roundMoney(commercial), roundMoney(collectorReputation), roundMoney(artisticReputation), roundMoney(internationalReputation), new Date().toISOString(), saveId);

  const marketHeadline = `Indice d’arte ${averageMarketChange >= 0 ? 'in crescita' : 'in calo'} del ${Math.abs(averageMarketChange).toFixed(2)}%`;
  if (headlines.length === 0) headlines.push(marketHeadline);
  insertNews(
    database, saveId, week, gameDate, 'Mercato', marketHeadline,
    `Media delle ${artworkRows.length} opere monitorate. Le variazioni derivano da domanda, reputazione, condizioni e indici di categoria.`,
    averageMarketChange >= 0 ? 'positive' : 'negative',
  );

  const reportId = randomUUID();
  database.prepare(`
    INSERT INTO weekly_reports (
      id, save_id, week, game_date, starting_cash, ending_cash, sales_revenue, services_revenue,
      ticket_revenue, events_revenue, visitors_count, events_count,
      purchase_costs, operating_costs, incidents_count, restorations_count,
      sales_count, purchases_count, average_market_change, headlines
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    reportId, saveId, week, gameDate, startingCash, roundMoney(cash), roundMoney(salesRevenue), roundMoney(servicesRevenue),
    roundMoney(ticketRevenue), roundMoney(eventsRevenue), visitorsCount, eventsCount,
    roundMoney(purchaseCosts), roundMoney(operatingCosts), incidents.length, completedRestorations.length,
    salesCount, purchasesCount, roundMoney(averageMarketChange), JSON.stringify(headlines),
  );
  const report = database.prepare('SELECT * FROM weekly_reports WHERE id = ?').get(reportId) as Row;
  return mapReport(report);
}
