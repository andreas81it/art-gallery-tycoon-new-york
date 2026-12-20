import type { EventConfiguration, EventQuote } from './types.js';

export interface EventOption {
  key: string;
  label: string;
  costPerGuest: number;
  score: number;
}

export interface QualityOption {
  key: string;
  label: string;
  multiplier: number;
  score: number;
}

export interface EventTypeOption {
  key: string;
  label: string;
  baseCost: number;
  baseGuests: number;
  staffPerGuest: number;
  reputation: number;
  sales: number;
}

export const EVENT_TYPES: EventTypeOption[] = [
  { key: 'vernissage', label: 'Vernissage professionale', baseCost: 2500, baseGuests: 40, staffPerGuest: 4, reputation: 2, sales: 0.08 },
  { key: 'vip', label: 'Evento VIP e trattative', baseCost: 5000, baseGuests: 20, staffPerGuest: 7, reputation: 3, sales: 0.12 },
  { key: 'dinner', label: 'Cena tra collezionisti', baseCost: 4000, baseGuests: 24, staffPerGuest: 6, reputation: 2.4, sales: 0.07 },
  { key: 'presentation', label: 'Presentazione e talk', baseCost: 1800, baseGuests: 30, staffPerGuest: 3, reputation: 1.5, sales: 0.04 },
  { key: 'workshop', label: 'Workshop e visita curatoriale', baseCost: 1200, baseGuests: 16, staffPerGuest: 2.5, reputation: 1.2, sales: 0.03 },
];

export const FOOD_OPTIONS: EventOption[] = [
  { key: 'none', label: 'Nessun cibo', costPerGuest: 0, score: 0 },
  { key: 'buffet', label: 'Buffet freddo', costPerGuest: 12, score: 45 },
  { key: 'finger', label: 'Finger food curatoriale', costPerGuest: 18, score: 60 },
  { key: 'brunch', label: 'Brunch', costPerGuest: 24, score: 65 },
  { key: 'dinner', label: 'Cena seduta', costPerGuest: 32, score: 78 },
];

export const FOOD_QUALITIES: QualityOption[] = [
  { key: 'base', label: 'Base', multiplier: 1, score: 40 },
  { key: 'media', label: 'Media', multiplier: 1.35, score: 62 },
  { key: 'alta', label: 'Alta', multiplier: 1.8, score: 80 },
  { key: 'gourmet', label: 'Gourmet', multiplier: 2.4, score: 95 },
];

export const WINE_TYPES: EventOption[] = [
  { key: 'none', label: 'Senza vino', costPerGuest: 0, score: 0 },
  { key: 'bianco', label: 'Solo bianco', costPerGuest: 0, score: 0 },
  { key: 'rosso', label: 'Solo rosso', costPerGuest: 0, score: 0 },
  { key: 'entrambi', label: 'Bianco e rosso', costPerGuest: 0, score: 0 },
];

export const WHITE_WINES: EventOption[] = [
  { key: 'chardonnay', label: 'Chardonnay', costPerGuest: 8, score: 72 },
  { key: 'sauvignon', label: 'Sauvignon Blanc', costPerGuest: 7, score: 68 },
  { key: 'pinot-grigio', label: 'Pinot Grigio', costPerGuest: 6, score: 62 },
];

export const RED_WINES: EventOption[] = [
  { key: 'pinot-nero', label: 'Pinot Nero', costPerGuest: 9, score: 74 },
  { key: 'merlot', label: 'Merlot', costPerGuest: 8, score: 68 },
  { key: 'nebbiolo', label: 'Nebbiolo', costPerGuest: 12, score: 86 },
];

export const BEVERAGE_QUALITIES: QualityOption[] = [
  { key: 'base', label: 'Base', multiplier: 1, score: 40 },
  { key: 'media', label: 'Media', multiplier: 1.35, score: 62 },
  { key: 'alta', label: 'Alta', multiplier: 1.8, score: 80 },
  { key: 'riserva', label: 'Riserva', multiplier: 2.4, score: 92 },
  { key: 'grand-cru', label: 'Grand Cru', multiplier: 3.2, score: 100 },
];

export const COCKTAIL_TYPES: EventOption[] = [
  { key: 'none', label: 'Senza cocktail', costPerGuest: 0, score: 0 },
  { key: 'analcolico', label: 'Cocktail analcolici', costPerGuest: 5, score: 52 },
  { key: 'classico', label: 'Cocktail classico', costPerGuest: 10, score: 68 },
  { key: 'signature', label: 'Signature della galleria', costPerGuest: 16, score: 88 },
];

export const CHAMPAGNE_TYPES: EventOption[] = [
  { key: 'none', label: 'Senza champagne', costPerGuest: 0, score: 0 },
  { key: 'brut', label: 'Brut', costPerGuest: 14, score: 76 },
  { key: 'rose', label: 'Rosé', costPerGuest: 18, score: 84 },
  { key: 'blanc', label: 'Blanc de Blancs', costPerGuest: 20, score: 92 },
];

export const SOFT_DRINK_TYPES: EventOption[] = [
  { key: 'none', label: 'Senza analcolici', costPerGuest: 0, score: 0 },
  { key: 'succhi', label: 'Succhi di frutta', costPerGuest: 4, score: 50 },
  { key: 'artigianali', label: 'Bibite artigianali', costPerGuest: 6, score: 66 },
  { key: 'bio', label: 'Succhi bio e premium', costPerGuest: 8, score: 78 },
];

export const EVENT_CATALOG = {
  types: EVENT_TYPES,
  foods: FOOD_OPTIONS,
  foodQualities: FOOD_QUALITIES,
  wineTypes: WINE_TYPES,
  whiteWines: WHITE_WINES,
  redWines: RED_WINES,
  beverageQualities: BEVERAGE_QUALITIES,
  cocktails: COCKTAIL_TYPES,
  champagne: CHAMPAGNE_TYPES,
  softDrinks: SOFT_DRINK_TYPES,
};

export function defaultEventConfiguration(week: number): EventConfiguration {
  return {
    eventType: 'vernissage', title: '', eventWeek: week + 1, floorLevel: 0, ticketPrice: 20,
    foodType: 'finger', foodQuality: 'media', wineType: 'entrambi', whiteWine: 'chardonnay', redWine: 'merlot', wineQuality: 'media',
    cocktailType: 'classico', cocktailQuality: 'media', champagneType: 'brut', champagneQuality: 'riserva',
    softDrinkType: 'succhi', softDrinkQuality: 'base',
  };
}

function option<T extends { key: string; label: string }>(options: T[], key: string, label: string): T {
  const result = options.find((item) => item.key === key);
  if (!result) throw new Error(`${label} non valido`);
  return result;
}

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeEventQuote(
  configuration: EventConfiguration,
  context: { reputation: number; securityScore: number; salesBonus: number; area: number },
): EventQuote {
  const type = option(EVENT_TYPES, configuration.eventType, 'Tipo di evento');
  const food = option(FOOD_OPTIONS, configuration.foodType, 'Cibo');
  const foodQuality = option(FOOD_QUALITIES, configuration.foodQuality, 'Qualità del cibo');
  const wineType = option(WINE_TYPES, configuration.wineType, 'Selezione vini');
  const whiteWine = option(WHITE_WINES, configuration.whiteWine, 'Vino bianco');
  const redWine = option(RED_WINES, configuration.redWine, 'Vino rosso');
  const wineQuality = option(BEVERAGE_QUALITIES, configuration.wineQuality, 'Qualità del vino');
  const cocktail = option(COCKTAIL_TYPES, configuration.cocktailType, 'Cocktail');
  const cocktailQuality = option(BEVERAGE_QUALITIES, configuration.cocktailQuality, 'Qualità cocktail');
  const champagne = option(CHAMPAGNE_TYPES, configuration.champagneType, 'Champagne');
  const champagneQuality = option(BEVERAGE_QUALITIES, configuration.champagneQuality, 'Qualità champagne');
  const softDrink = option(SOFT_DRINK_TYPES, configuration.softDrinkType, 'Analcolici');
  const softDrinkQuality = option(BEVERAGE_QUALITIES, configuration.softDrinkQuality, 'Qualità analcolici');
  const title = configuration.title.trim();
  if (title.length < 2 || title.length > 100) throw new Error('Il titolo dell’evento deve contenere da 2 a 100 caratteri');
  if (!Number.isInteger(configuration.eventWeek) || configuration.eventWeek < 1) throw new Error('Settimana dell’evento non valida');
  if (!Number.isInteger(configuration.floorLevel) || configuration.floorLevel < 0) throw new Error('Piano dell’evento non valido');
  if (!Number.isFinite(configuration.ticketPrice) || configuration.ticketPrice < 0 || configuration.ticketPrice > 1000) throw new Error('Biglietto evento non valido');

  const areaFactor = Math.min(1.8, Math.max(0.6, context.area / 250));
  const priceFactor = Math.min(1, Math.max(0.3, 1 - configuration.ticketPrice / 250));
  const expectedVisitors = Math.max(1, Math.round(type.baseGuests * (0.65 + context.reputation / 120) * (1 + context.salesBonus) * areaFactor * priceFactor));
  const foodCost = expectedVisitors * food.costPerGuest * foodQuality.multiplier;
  let winePerGuest = 0;
  const qualityScores = [food.score, foodQuality.score];
  if (wineType.key === 'bianco' || wineType.key === 'entrambi') {
    winePerGuest += whiteWine.costPerGuest;
    qualityScores.push(whiteWine.score, wineQuality.score);
  }
  if (wineType.key === 'rosso' || wineType.key === 'entrambi') {
    winePerGuest += redWine.costPerGuest;
    qualityScores.push(redWine.score, wineQuality.score);
  }
  const beverageCost = expectedVisitors * (
    winePerGuest * wineQuality.multiplier
    + cocktail.costPerGuest * cocktailQuality.multiplier
    + champagne.costPerGuest * champagneQuality.multiplier
    + softDrink.costPerGuest * softDrinkQuality.multiplier
  );
  if (cocktail.key !== 'none') qualityScores.push(cocktail.score, cocktailQuality.score);
  if (champagne.key !== 'none') qualityScores.push(champagne.score, champagneQuality.score);
  if (softDrink.key !== 'none') qualityScores.push(softDrink.score, softDrinkQuality.score);
  const staffCost = expectedVisitors * type.staffPerGuest * Math.max(0.65, 1.15 - context.securityScore / 250);
  const qualityScore = Math.round(qualityScores.reduce((total, score) => total + score, 0) / qualityScores.length);
  return {
    baseCost: type.baseCost,
    foodCost: money(foodCost),
    beverageCost: money(beverageCost),
    staffCost: money(staffCost),
    totalCost: money(type.baseCost + foodCost + beverageCost + staffCost),
    expectedVisitors,
    potentialRevenue: money(expectedVisitors * configuration.ticketPrice),
    reputationEffect: money(type.reputation + qualityScore / 35),
    popularityEffect: money(type.reputation + qualityScore / 25),
    salesEffect: money(type.sales + qualityScore / 500),
    qualityScore,
  };
}
