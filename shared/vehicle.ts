import type { CityDistrictId } from './city.js';

export type VehicleCatalogKey = 'executive' | 'luxury' | 'suv' | 'coupe' | 'sport' | 'electric' | 'classic';
export type VehicleDrivetrain = 'RWD' | 'AWD' | 'FWD';

export interface VehicleCatalogItem {
  key: VehicleCatalogKey;
  brand: string;
  name: string;
  body: string;
  bodyLabel: string;
  description: string;
  price: number;
  residualRate: number;
  topSpeedKmh: number;
  acceleration: number;
  braking: number;
  steering: number;
  mass: number;
  drivetrain: VehicleDrivetrain;
  consumption: string;
  length: number;
  width: number;
  height: number;
  wheelBase: number;
  wheelRadius: number;
}

export const VEHICLE_COLORS = [
  { name: 'Nero inchiostro', value: '#20242a' },
  { name: 'Avorio', value: '#e7e0d2' },
  { name: 'Grigio titanio', value: '#777d82' },
  { name: 'Blu notte', value: '#243b53' },
  { name: 'Verde galleria', value: '#294c3d' },
  { name: 'Bordeaux', value: '#63313a' },
  { name: 'Champagne', value: '#b79a67' },
] as const;

export const VEHICLE_CATALOG: VehicleCatalogItem[] = [
  {
    key: 'executive', brand: 'Mercer', name: 'Executive 500', body: 'sedan', bodyLabel: 'Berlina executive',
    description: 'Berlina sobria a tre volumi, pensata per gli spostamenti quotidiani tra galleria e appuntamenti.',
    price: 32000, residualRate: 0.62, topSpeedKmh: 210, acceleration: 3.4, braking: 8.2, steering: 0.54,
    mass: 1780, drivetrain: 'RWD', consumption: '8,4 l/100 km', length: 4.88, width: 1.86, height: 1.46, wheelBase: 2.91, wheelRadius: 0.34,
  },
  {
    key: 'luxury', brand: 'Aurelia', name: 'Lunga Vitesse', body: 'luxury', bodyLabel: 'Berlina di lusso',
    description: 'Berlina lunga con abitacolo silenzioso, sospensioni morbide e finiture da rappresentanza.',
    price: 78000, residualRate: 0.66, topSpeedKmh: 240, acceleration: 4.1, braking: 9.1, steering: 0.5,
    mass: 2110, drivetrain: 'AWD', consumption: '10,2 l/100 km', length: 5.18, width: 1.94, height: 1.5, wheelBase: 3.12, wheelRadius: 0.36,
  },
  {
    key: 'suv', brand: 'Hudson', name: 'Atelier X', body: 'suv', bodyLabel: 'SUV premium',
    description: 'SUV dalla posizione di guida rialzata, con portellone ampio e trazione integrale.',
    price: 65000, residualRate: 0.68, topSpeedKmh: 220, acceleration: 3.8, braking: 8.8, steering: 0.52,
    mass: 2240, drivetrain: 'AWD', consumption: '9,8 l/100 km', length: 4.92, width: 1.98, height: 1.78, wheelBase: 2.98, wheelRadius: 0.39,
  },
  {
    key: 'coupe', brand: 'Sterling', name: 'Gran Tourer', body: 'coupe', bodyLabel: 'Coupé sportiva',
    description: 'Coupé a due porte con padiglione filante e proporzioni da gran turismo.',
    price: 92000, residualRate: 0.64, topSpeedKmh: 255, acceleration: 4.8, braking: 9.8, steering: 0.5,
    mass: 1740, drivetrain: 'RWD', consumption: '10,6 l/100 km', length: 4.72, width: 1.92, height: 1.34, wheelBase: 2.82, wheelRadius: 0.35,
  },
  {
    key: 'sport', brand: 'Veloce', name: 'Corsa SS', body: 'sport', bodyLabel: 'Auto sportiva',
    description: 'Sportiva bassa e larga, con muso corto, appendici aerodinamiche e risposta immediata.',
    price: 148000, residualRate: 0.7, topSpeedKmh: 290, acceleration: 6.2, braking: 11.4, steering: 0.47,
    mass: 1390, drivetrain: 'RWD', consumption: '13,1 l/100 km', length: 4.51, width: 1.98, height: 1.19, wheelBase: 2.66, wheelRadius: 0.34,
  },
  {
    key: 'electric', brand: 'Volta', name: 'E-Lume', body: 'electric', bodyLabel: 'Auto elettrica',
    description: 'Berlina elettrica dal frontale chiuso, con barra luminosa e coppia progressiva.',
    price: 58000, residualRate: 0.61, topSpeedKmh: 200, acceleration: 4.6, braking: 9.2, steering: 0.55,
    mass: 1960, drivetrain: 'AWD', consumption: '17,8 kWh/100 km', length: 4.84, width: 1.9, height: 1.5, wheelBase: 2.94, wheelRadius: 0.36,
  },
  {
    key: 'classic', brand: 'Regent', name: 'Heritage 62', body: 'classic', bodyLabel: 'Auto classica',
    description: 'Classica con parafanghi arrotondati, cromature e abitacolo verticale.',
    price: 110000, residualRate: 0.82, topSpeedKmh: 170, acceleration: 2.8, braking: 6.8, steering: 0.58,
    mass: 1620, drivetrain: 'RWD', consumption: '14,2 l/100 km', length: 4.96, width: 1.82, height: 1.55, wheelBase: 2.88, wheelRadius: 0.37,
  },
];

export const VEHICLE_CATALOG_BY_KEY = Object.fromEntries(VEHICLE_CATALOG.map((item) => [item.key, item])) as Record<VehicleCatalogKey, VehicleCatalogItem>;

export function isVehicleCatalogKey(value: string): value is VehicleCatalogKey {
  return value in VEHICLE_CATALOG_BY_KEY;
}

export function isVehicleColor(value: string): boolean {
  return VEHICLE_COLORS.some((color) => color.value.toLowerCase() === value.toLowerCase());
}

export interface CityVehiclePosition {
  districtId: CityDistrictId;
  x: number;
  z: number;
  heading: number;
  parked: boolean;
}

export interface CityVehicle extends CityVehiclePosition {
  id: string;
  catalogKey: VehicleCatalogKey;
  color: string;
  active: boolean;
  positionInitialized: boolean;
  purchasePrice: number;
  purchasedWeek: number;
  residualValue: number;
}

export interface CityGarage {
  vehicles: CityVehicle[];
  activeVehicleId: string | null;
}

export type VehicleCollisionKind = 'building' | 'road' | 'bounds' | 'vehicle' | 'pedestrian' | null;

export interface CityVehicleTelemetry {
  vehicleId: string | null;
  districtId: CityDistrictId | null;
  driving: boolean;
  speedKmh: number;
  gear: 'P' | 'R' | 'N' | 'D';
  x: number;
  z: number;
  heading: number;
  parked: boolean;
  parkingAllowed: boolean;
  parkingLabel: string;
  collision: VehicleCollisionKind;
}

export const EMPTY_VEHICLE_TELEMETRY: CityVehicleTelemetry = {
  vehicleId: null,
  districtId: null,
  driving: false,
  speedKmh: 0,
  gear: 'P',
  x: 0,
  z: 0,
  heading: 0,
  parked: true,
  parkingAllowed: false,
  parkingLabel: 'Nessun veicolo selezionato',
  collision: null,
};
