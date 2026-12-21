import { PRINT_CATEGORY } from '../shared/types.js';

export const CATEGORIES = [
  { name: 'Pittura', techniques: ['Olio su tela', 'Acrilico su tela', 'Tecnica mista', 'Acquerello su carta'], materials: ['Pigmenti e lino', 'Acrilico e tela di lino', 'Pigmenti minerali'] },
  { name: 'Scultura', techniques: ['Bronzo patinato', 'Marmo scolpito', 'Resina e metallo', 'Ceramica smaltata'], materials: ['Bronzo', 'Marmo di Carrara', 'Acciaio e resina', 'Gres smaltato'] },
  { name: 'Fotografia', techniques: ['Stampa ai sali d’argento', 'Stampa pigmentica', 'C-print', 'Stampa digitale fine art'], materials: ['Carta baritata', 'Carta cotone', 'Alluminio e stampa pigmentica'] },
  { name: 'Arte digitale', techniques: ['Generative art', 'Video art', 'Installazione interattiva', 'Digital painting'], materials: ['LED e software-generative', 'Video e supporto digitale', 'Proiezione e sensori'] },
  { name: 'Grafica', techniques: ['Serigrafia', 'Litografia', 'Acquaforte', 'Xilografia'], materials: ['Inchiostri su carta', 'Carta da incisione', 'Matrice e inchiostro'] },
  { name: 'Arte concettuale', techniques: ['Assemblage', 'Installazione', 'Performance documentata', 'Arte relazionale'], materials: ['Oggetti recuperati e legno', 'Materiali misti', 'Documentazione e archivio'] },
  { name: 'Design e arti applicate', techniques: ['Design da collezione', 'Ceramica artistica', 'Vetro artistico', 'Gioielleria d’autore', 'Arazzo contemporaneo'], materials: ['Legno e ottone', 'Gres e smalto', 'Vetro soffiato', 'Fibra tessile e lana'] },
  { name: PRINT_CATEGORY, techniques: ['Serigrafia', 'Litografia'], materials: ['Inchiostri su carta da serigrafia', 'Carta velina e inchiostro litografico', 'Carta cotone e pigmenti'] },
] as const;

export const THEMES = [
  'Identità', 'Memoria', 'Cultura urbana', 'Tecnologia', 'Migrazione', 'Natura e clima',
  'Psicologia', 'Guerra e pace', 'Astrattismo', 'Corpo e rappresentazione', 'Archivio', 'Spazio pubblico',
  'LGBTQ+ e queer art', 'Arte femminista', 'Arte politica', 'Arte sociale', 'Arte afroamericana',
  'Arte africana', 'Arte indigena', 'Arte asiatica', 'Arte latinoamericana', 'Arte religiosa',
  'Arte spirituale', 'Arte ecologica', 'Cambiamento climatico', 'Street art', 'Autobiografia',
  'Pop art', 'Surrealismo', 'Minimalismo', 'Futurismo', 'Ritratto', 'Paesaggio', 'Natura morta',
  'Architettura', 'Animali', 'Mitologia', 'Musica', 'Sogno', 'Viaggio', 'Tempo e durata',
] as const;

export const MOVEMENTS = [
  'Contemporaneo', 'Minimalismo', 'Espressionismo astratto', 'Arte concettuale',
  'Pop art', 'Arte relazionale', 'New media', 'Realismo poetico', 'Impressionismo',
  'Realismo', 'Surrealismo', 'Classico', 'Espressionismo', 'Astrattismo geometrico',
  'Street art', 'Arte cinetica',
] as const;

export const NATIONALITIES = [
  'Statunitense', 'Italiana', 'Francese', 'Britannica', 'Tedesca', 'Giapponese',
  'Brasiliana', 'Messicana', 'Nigeriana', 'Sudafricana', 'Indiana', 'Coreana',
  'Argentina', 'Spagnola', 'Olandese', 'Canadese',
] as const;

export const FIRST_NAMES = [
  'Ava', 'Liam', 'Sofia', 'Noah', 'Mira', 'Elias', 'Leona', 'Jonas', 'Amara', 'Theo',
  'Nora', 'Malik', 'Iris', 'Dante', 'Zara', 'Luca', 'Maya', 'Owen', 'Ada', 'Kofi',
  'Elena', 'Mateo', 'Freya', 'Idris', 'Clara', 'Rafael', 'Aisha', 'Hugo', 'Nina', 'Samuel',
  'Alma', 'Kenji', 'Lucia', 'Gabriel', 'Esme', 'Tariq', 'Bianca', 'Arlo', 'Selin', 'Marco',
] as const;

export const LAST_NAMES = [
  'Bennett', 'Moretti', 'Laurent', 'Okafor', 'Tanaka', 'Silva', 'Novak', 'Haddad',
  'Rossi', 'Walker', 'Kovac', 'Mbeki', 'Dubois', 'Santos', 'Kim', 'Müller',
  'Romano', 'Hayes', 'Petrov', 'Costa', 'Nakamura', 'Diop', 'Larsen', 'Reyes', 'Gray',
] as const;

export const NEIGHBORHOODS = [
  { name: 'Chelsea', borough: 'Manhattan', latitude: 40.7465, longitude: -74.0014, multiplier: 1.35, culture: 92, street: 'West 26th Street' },
  { name: 'SoHo', borough: 'Manhattan', latitude: 40.7233, longitude: -74.0030, multiplier: 1.55, culture: 90, street: 'Greene Street' },
  { name: 'Tribeca', borough: 'Manhattan', latitude: 40.7163, longitude: -74.0086, multiplier: 1.60, culture: 84, street: 'Hudson Street' },
  { name: 'Lower East Side', borough: 'Manhattan', latitude: 40.7150, longitude: -73.9843, multiplier: 0.95, culture: 86, street: 'Orchard Street' },
  { name: 'Upper East Side', borough: 'Manhattan', latitude: 40.7736, longitude: -73.9566, multiplier: 1.70, culture: 88, street: 'Madison Avenue' },
  { name: 'Midtown', borough: 'Manhattan', latitude: 40.7549, longitude: -73.9840, multiplier: 1.65, culture: 76, street: 'West 57th Street' },
  { name: 'Flatiron', borough: 'Manhattan', latitude: 40.7411, longitude: -73.9897, multiplier: 1.30, culture: 74, street: '5th Avenue' },
  { name: 'NoMad', borough: 'Manhattan', latitude: 40.7455, longitude: -73.9875, multiplier: 1.25, culture: 78, street: 'Park Avenue South' },
  { name: 'Williamsburg', borough: 'Brooklyn', latitude: 40.7081, longitude: -73.9571, multiplier: 1.05, culture: 88, street: 'Bedford Avenue' },
  { name: 'DUMBO', borough: 'Brooklyn', latitude: 40.7033, longitude: -73.9881, multiplier: 1.25, culture: 82, street: 'Washington Street' },
  { name: 'Bushwick', borough: 'Brooklyn', latitude: 40.6944, longitude: -73.9213, multiplier: 0.72, culture: 84, street: 'Knickerbocker Avenue' },
  { name: 'Greenpoint', borough: 'Brooklyn', latitude: 40.7312, longitude: -73.9541, multiplier: 0.88, culture: 72, street: 'Franklin Street' },
  { name: 'Downtown Brooklyn', borough: 'Brooklyn', latitude: 40.6932, longitude: -73.9871, multiplier: 1.00, culture: 68, street: 'Fulton Street' },
  { name: 'Long Island City', borough: 'Queens', latitude: 40.7447, longitude: -73.9485, multiplier: 0.90, culture: 80, street: 'Vernon Boulevard' },
  { name: 'Astoria', borough: 'Queens', latitude: 40.7644, longitude: -73.9235, multiplier: 0.78, culture: 70, street: '31st Street' },
] as const;

export const COMPETITOR_PREFIXES = [
  'Haus', 'Galleria', 'Atlas', 'Crown', 'Mercer', 'Hudson', 'Vantage', 'Form', 'North', 'Pace',
  'Canal', 'Bridge', 'Aster', 'Monument', 'Caviar', 'Standard', 'Folio', 'Granite', 'Studio', 'Common',
] as const;
