import type { DatabaseSync } from 'node:sqlite';
import type { ArtworkScene } from '../shared/types.js';
import { PRINT_CATEGORY } from '../shared/types.js';
import { createRandom, pick } from '../shared/rng.js';
import type { Row } from './db.js';

export { ARTWORK_SCENE_LABELS } from '../shared/types.js';

export const ARTWORK_PRESENTATION_VERSION = 4;

export interface ArtworkPresentationInput {
  id: string;
  imageSeed: number;
  category: string;
  movement: string;
  themes: string[];
  year: number;
}

const PEOPLE = ['Ada', 'Aisha', 'Alma', 'Amara', 'Dante', 'Elena', 'Elias', 'Esme', 'Freya', 'Gabriel', 'Hugo', 'Idris', 'Iris', 'Kenji', 'Kofi', 'Leona', 'Liam', 'Lucia', 'Malik', 'Mira', 'Nina', 'Noor', 'Nora', 'Rafael', 'Samuel', 'Selin', 'Sofia', 'Tariq', 'Theo', 'Zara'];
const PLACES = ['Chelsea', 'SoHo', 'Tribeca', 'Williamsburg', 'DUMBO', 'Bushwick', 'Greenpoint', 'Astoria', 'Long Island City', 'East River', 'Hudson River', 'Central Park', 'Governors Island', 'Coney Island', 'Red Hook', 'Battery Park', 'High Line', 'Grand Central', 'Atlantic Avenue', 'Lower East Side', 'Upper East Side', 'West Side', 'Harlem', 'Queens', 'Manhattan', 'Brooklyn', 'Rockaway', 'Staten Island', 'Canal Street', 'West 26th Street'];
const OBJECTS = ['sedia', 'lampada', 'mela', 'vaso', 'libro', 'chiave', 'scala', 'finestra', 'specchio', 'ombrello', 'orologio', 'uccello', 'fiore', 'bottiglia', 'scarpa', 'valigia', 'radio', 'maschera', 'corda', 'bicchiere', 'pietra', 'foglia', 'tazza', 'piatto', 'coltello', 'frutto', 'carte', 'fotografia', 'orologio da tasca', 'gabbia', 'conchiglia', 'seme'];
const NOUNS = ['memoria', 'assenza', 'frequenza', 'materia', 'traccia', 'geografia', 'architettura', 'dimora', 'luce', 'ombra', 'distanza', 'pausa', 'radice', 'superficie', 'voce', 'immagine', 'struttura', 'stagione', 'mappa', 'soglia', 'deriva', 'tensione', 'sequenza', 'eco', 'attesa', 'presenza', 'frattura', 'riserva', 'traiettoria', 'densità', 'prospettiva', 'interiorità'];
const ADJECTIVES = ['silenziosa', 'sospesa', 'nascosta', 'liquida', 'ortogonale', 'selvaggia', 'lunare', 'comune', 'interiore', 'elettrica', 'minerale', 'virtuale', 'invisibile', 'precaria', 'nomade', 'radicale', 'sensibile', 'imperfetta', 'mobile', 'notturna', 'condivisa', 'minima', 'aperta', 'sottile'];
const ACTIONS = ['attraversare la stanza', 'ricordare una voce', 'ascoltare la città', 'misurare il silenzio', 'abitare il vuoto', 'collezionare ombre', 'disegnare il vento', 'restituire un nome', 'attendere il ritorno', 'tradurre un segnale', 'osservare il traffico', 'conservare la pioggia', 'immaginare una casa', 'interrompere il gesto', 'ripetere la stessa porta', 'perdere il Nord', 'incontrare uno sconosciuto', 'lasciare una traccia'];
const TIMES = ['all’alba', 'a mezzogiorno', 'al crepuscolo', 'di notte', 'nella prima luce', 'nell’ora blu', 'dopo la pioggia', 'in inverno', 'in estate', 'al primo mattino', 'nella calma pomeridiana', 'prima dell’ultima metro'];
const EVENTS = ['la pioggia', 'l’ultima mostra', 'un trasloco', 'il ritorno', 'il silenzio', 'una partenza', 'la prima neve', 'una lunga assenza', 'l’apertura delle fabbriche', 'il passaggio del traghetto'];
const WEATHER = ['La pioggia', 'La nebbia', 'Il vento', 'La neve', 'Una calma improvvisa', 'Un temporale', 'La nebbia mattutina', 'Una luce lattiginosa'];
const LIGHTS = ['controluce', 'una luce radente', 'ombre lunghe', 'riflessi sull’acqua', 'una lampada accesa', 'la luce di una finestra', 'una penombra calda', 'riflessi verdi'];
const ANIMALS = ['L’airone', 'Il gatto', 'Il cavallo', 'La volpe', 'Il cervo', 'Il corvo', 'La lepre', 'Il cigno', 'Il cane', 'La tartaruga'];

const THEME_SCENES: [RegExp, ArtworkScene[]][] = [
  [/ritratto|identità|corpo|femminista|queer|autobiografia|psicologia/i, ['ritratto', 'figura']],
  [/animali|indigena|africana/i, ['animale', 'paesaggio']],
  [/natura|clima|ecologica|paesaggio|viaggio/i, ['paesaggio', 'animale', 'natura-morta']],
  [/natura morta|cibo/i, ['natura-morta']],
  [/architettura|spazio pubblico|cultura urbana|street|migrazione|politica|sociale|guerra|futurismo/i, ['citta', 'figura', 'interno']],
  [/memoria|archivio|tempo|religiosa|spirituale|mitologia/i, ['interno', 'concettuale', 'natura-morta']],
  [/tecnologia|new media/i, ['generativo', 'astratto', 'citta']],
  [/astrattismo|minimalismo/i, ['astratto']],
  [/surrealismo|sogno/i, ['figura', 'interno', 'concettuale', 'natura-morta']],
  [/musica/i, ['figura', 'interno', 'ritratto']],
];
const FALLBACK_SCENES: ArtworkScene[] = ['ritratto', 'paesaggio', 'citta', 'figura', 'interno', 'natura-morta', 'animale', 'astratto', 'concettuale', 'generativo'];

export function selectArtworkScene(input: Pick<ArtworkPresentationInput, 'imageSeed' | 'category' | 'movement' | 'themes'>): ArtworkScene {
  if (input.category === 'Scultura') return 'scultura';
  if (input.category === 'Fotografia') return 'fotografia';
  if (input.category === 'Design e arti applicate') return 'design';
  if (input.category === PRINT_CATEGORY) {
    const printRandom = createRandom(`${input.imageSeed}:scene:print`);
    return pick(printRandom, ['astratto', 'figura', 'generativo', 'paesaggio', 'concettuale'] as ArtworkScene[]);
  }
  const random = createRandom(`${input.imageSeed}:scene:v2`);
  const roll = random();
  if (input.category === 'Arte concettuale' && roll < 0.72) return 'concettuale';
  if (input.category === 'Arte digitale' && roll < 0.42) return 'generativo';
  if (/astratt|minimal/i.test(input.movement) && roll < 0.58) return 'astratto';
  const theme = input.themes.join(' ');
  const matching = THEME_SCENES.find(([pattern]) => pattern.test(theme));
  if (matching && roll < 0.82) return pick(random, matching[1]);
  return FALLBACK_SCENES[input.imageSeed % FALLBACK_SCENES.length];
}

const TITLE_TEMPLATES: Record<ArtworkScene, string[]> = {
  ritratto: [
    '{person} con {object}', '{person} e {nounWithArticle}', 'Ritratto di {person} con {object}',
    '{person}, {object} e {light}', 'Il volto di {person} nella stanza di {place}',
    'Studio per {person} e {nounWithArticle}', '{person} con {object2} e {light}',
    'L’immagine di {person} e {nounWithArticle}',
  ],
  figura: [
    '{person} attraversa {place} con {object}', '{person} nel paesaggio di {place}',
    'Gesto per {person} nella città di {place}', '{person}, {object}, {place}',
    'Due figure per {place} con {object} e {light}', '{person} dopo {event} con {object}',
    '{person}, {nounWithArticle}, {place}', 'Due figure, {object} e {light} per {place}',
  ],
  paesaggio: [
    '{place} dopo {event} con {object}', 'L’orizzonte di {place} con {object} e {light}',
    '{weather} su {place} con {object}', 'Dove finisce {place}: {nounWithArticle}',
    'Paesaggio per {person} con {object} e {light}', 'La stagione di {place} con {object}',
    '{place}, {weather} e {light}', 'Paesaggio per {person} e {nounWithArticle}',
  ],
  citta: [
    '{place}, {time} con {object}', 'La geometria di {place} e {object}',
    '{person} nella città di {place}, {time}', 'Finestre su {place} con {object} e {light}',
    '{place} dopo {event} con {object}', 'Passaggi: {place} e {nounWithArticle}',
    'Luci di {place} con {object}', '{person}, {object}, {place}, {time}',
  ],
  interno: [
    'La stanza di {person} con {object}', 'Interno con {object}, {light} e {nounWithArticle}',
    '{object} nella stanza di {person}', 'La finestra di {place} con {object}',
    'Camera per {nounWithArticle} e {object}', '{person} non è nella stanza con {object}',
    '{object} e {object2} nella stanza vuota', '{person}, {nounWithArticle}, {place}',
  ],
  'natura-morta': [
    'Natura morta con {object} e {object2}', '{object} e {object2} per {person}',
    'Tavola per {person} con {object}', 'Tre oggetti: {object}, {object2} e {light}',
    '{object}, {light} e {nounWithArticle}', 'Studio di {object} e {object2}',
    'Natura morta con {object}, {object2} e {light}', '{person} e {object} nella stanza',
  ],
  animale: [
    '{animal}, {place} con {object}', '{animal} nel paesaggio di {place} con {light}',
    'Studio per {animal} con {object} e {light}', '{animal}, {place}, dopo {event}',
    'La distanza: {animal}, {object}, {place}', '{animal} e {nounWithArticle} con {light}',
    '{animal}, {object} e {place}', 'Studio per {animal}, {nounWithArticle}, {place}',
  ],
  astratto: [
    '{noun} {adjective} e {noun2}', 'Variazione su {noun} e {noun2}',
    '{noun} e {noun2} con {object}', 'Composizione per {nounWithArticle} con {object}',
    'Senza titolo ({noun} e {noun2})', '{adjective} {noun} con {light}',
    '{noun}, {adjective}, {light}', 'Studio per {nounWithArticle} e {noun2WithArticle}',
  ],
  concettuale: [
    'Istruzioni per {action} con {object}', '{object} (non) {nounWithArticle}',
    'Archivio: {nounWithArticle} e {object}', '{action}: dimostrazione per {person}',
    'Documentazione di {action}, {place}', '{nounWithArticleCapitalized} non è qui con {object}',
    'Archivio di {person} e {nounWithArticle}', 'Istruzioni per {action} con {object}, {time}',
  ],
  generativo: [
    'Sistema per {nounWithArticle} {adjective} con {object}', '{noun} che immagina {noun2} e {object}',
    'Algoritmo per {nounWithArticle}, {object} e {light}', 'Input: {object}; output: {nounWithArticle}',
    'Una macchina per {action}, {place}', '{nounWithArticleCapitalized} calcola {noun2WithArticle} con {object}',
    'Input: {object2}; output: {noun} {adjective}', 'Una macchina per {action} con {object}',
  ],
  scultura: [
    'Forma per {person} con {object}', 'Sospensione: {object}, {light} e {nounWithArticle}',
    'Corpo per {nounWithArticle} e {place}', '{person} e {nounWithArticle} nella stanza',
    'Monumento: {place} e {object}', 'Materia per {nounWithArticle}, {object} e {light}',
    '{nounWithArticleCapitalized} occupa lo spazio di {place}', 'Forma per {person} e {nounWithArticle}',
  ],
  fotografia: [
    'Documento per {place}, {time}', 'Archivio fotografico: {person} e {object}',
  ],
  design: [
    'Oggetto per {nounWithArticle} e {object}', 'Progetto domestico: {object} e {light}',
    '{object} da collezione per {person}', 'Forma domestica: {nounWithArticle} e {object2}',
    'Progetto per abitare {place} con {object}', '{object}, {object2} e {light} per {person}',
    'Studio di {noun} applicato a {object}', 'Edizione di design per {place} e {nounWithArticle}',
    '{nounWithArticleCapitalized} diventa {object} con {light}', 'Mobile e oggetto per {person}, {place}',
  ],
  documento: [
    'Studio su carta per {person} e {object}', 'Documento: {nounWithArticle} e {place}',
    'Ricerca per {action}, {object} e {light}', 'Appunti per {nounWithArticle} e {object2}',
  ],
};

function nounWithArticle(noun: string, capitalize = false): string {
  const value = `${/^[aeiouàèéìòù]/i.test(noun) ? 'l’' : 'la '}${noun}`;
  return capitalize ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function createTitleQualifier(input: ArtworkPresentationInput, attempt: number): string {
  const random = createRandom(`${input.id}:${input.imageSeed}:qualifier:v2:${attempt}`);
  const noun = pick(random, NOUNS);
  const noun2 = pick(random, NOUNS);
  const formats = [
    `${noun} ${pick(random, ADJECTIVES)}`,
    `${pick(random, PEOPLE)}, ${pick(random, PLACES)}`,
    `${pick(random, OBJECTS)} e ${pick(random, LIGHTS)}`,
    pick(random, ACTIONS),
    pick(random, TIMES),
    pick(random, WEATHER),
    `${nounWithArticle(noun)} e ${nounWithArticle(noun2)}`,
    `${pick(random, OBJECTS)} / ${pick(random, OBJECTS)}`,
  ];
  return pick(random, formats);
}

export function createArtworkTitle(input: ArtworkPresentationInput, attempt = 0, forceQualifier?: boolean): string {
  const scene = selectArtworkScene(input);
  const random = createRandom(`${input.id}:${input.imageSeed}:${input.year}:title:v2:${attempt}`);
  const object = pick(random, OBJECTS);
  let object2 = pick(random, OBJECTS);
  if (object2 === object) object2 = OBJECTS[(OBJECTS.indexOf(object) + 7) % OBJECTS.length];
  const noun = pick(random, NOUNS);
  let noun2 = pick(random, NOUNS);
  if (noun2 === noun) noun2 = NOUNS[(NOUNS.indexOf(noun) + 5) % NOUNS.length];
  const values: Record<string, string> = {
    person: pick(random, PEOPLE), place: pick(random, PLACES), object, object2,
    noun, noun2, nounWithArticle: nounWithArticle(noun), noun2WithArticle: nounWithArticle(noun2),
    nounWithArticleCapitalized: nounWithArticle(noun, true), adjective: pick(random, ADJECTIVES), action: pick(random, ACTIONS),
    time: pick(random, TIMES), event: pick(random, EVENTS), weather: pick(random, WEATHER),
    light: pick(random, LIGHTS), animal: pick(random, ANIMALS),
  };
  const template = pick(random, TITLE_TEMPLATES[scene]);
  const qualifyRoll = random();
  const base = template.replace(/\{(\w+)\}/g, (_match, key: string) => values[key] ?? _match);
  const title = (forceQualifier ?? qualifyRoll > 0.72) ? `${base} — ${createTitleQualifier(input, attempt)}` : base;
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function reserveArtworkTitle(input: ArtworkPresentationInput, usedTitles: Set<string>): string {
  for (let attempt = 0; attempt < 4096; attempt += 1) {
    const title = createArtworkTitle(input, attempt, attempt >= 8 ? true : undefined);
    const baseTitle = title.split(' — ')[0];
    if (!usedTitles.has(title) && !usedTitles.has(baseTitle)) {
      usedTitles.add(title);
      usedTitles.add(baseTitle);
      return title;
    }
  }
  throw new Error(`Impossibile generare un titolo univoco per ${input.id}`);
}

function rowPresentationInput(row: Row): ArtworkPresentationInput {
  let themes: string[] = [];
  try { themes = JSON.parse(String(row.themes)) as string[]; } catch { themes = []; }
  return {
    id: String(row.id), imageSeed: Number(row.image_seed), category: String(row.category),
    movement: String(row.movement), themes, year: Number(row.year),
  };
}

export function migrateArtworkPresentations(database: DatabaseSync): void {
  const rows = database.prepare(`
    SELECT a.* FROM artworks a
    JOIN artists ar ON ar.id = a.artist_id
    WHERE ar.is_fictional = 1 AND a.category NOT IN ('Fotografia', 'Scultura')
      AND (a.presentation_version < ? OR a.image_scene = '')
    ORDER BY a.save_id, a.rowid
  `).all(ARTWORK_PRESENTATION_VERSION) as Row[];
  if (rows.length === 0) return;
  database.exec('BEGIN IMMEDIATE');
  try {
    const usedBySave = new Map<string, Set<string>>();
    const current = database.prepare(`
      SELECT a.save_id, a.title FROM artworks a
      JOIN artists ar ON ar.id = a.artist_id
      WHERE a.presentation_version >= ? OR ar.is_fictional = 0
    `).all(ARTWORK_PRESENTATION_VERSION) as Row[];
    current.forEach((row) => {
      const saveId = String(row.save_id);
      if (!usedBySave.has(saveId)) usedBySave.set(saveId, new Set());
      const title = String(row.title);
      usedBySave.get(saveId)!.add(title);
      usedBySave.get(saveId)!.add(title.split(' — ')[0]);
    });
    const update = database.prepare('UPDATE artworks SET title = ?, image_scene = ?, presentation_version = ? WHERE id = ?');
    rows.forEach((row) => {
      const saveId = String(row.save_id);
      if (!usedBySave.has(saveId)) usedBySave.set(saveId, new Set());
      const used = usedBySave.get(saveId)!;
      const input = rowPresentationInput(row);
      const scene = selectArtworkScene(input);
      const title = reserveArtworkTitle(input, used);
      update.run(title, scene, ARTWORK_PRESENTATION_VERSION, String(row.id));
    });
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
