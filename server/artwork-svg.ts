import type { Artwork, ArtworkScene } from '../shared/types.js';
import { createRandom, pick, randomInt } from '../shared/rng.js';

export interface Palette {
  background: string;
  light: string;
  mid: string;
  dark: string;
  accent: string;
  secondary: string;
  skin: string;
  skinLight: string;
  ground: string;
}

export interface RenderStyle {
  photographic: boolean;
  print: boolean;
  digital: boolean;
  monochrome: boolean;
  rough: boolean;
  detail: number;
}

export interface SceneContext {
  artwork: Artwork;
  scene: ArtworkScene;
  random: () => number;
  palette: Palette;
  style: RenderStyle;
}

const PALETTES: Palette[] = [
  { background: '#b8c4c2', light: '#f1dfbd', mid: '#71877d', dark: '#23352f', accent: '#b66a45', secondary: '#d5a94f', skin: '#9a6247', skinLight: '#d7a37d', ground: '#5c6147' },
  { background: '#d7c9b4', light: '#f5ead5', mid: '#9b8264', dark: '#332d27', accent: '#7d3f32', secondary: '#b8924f', skin: '#6f4234', skinLight: '#b97d5c', ground: '#6f6852' },
  { background: '#b9c9d8', light: '#f4e5cf', mid: '#7d96b2', dark: '#1c2333', accent: '#c36f4a', secondary: '#e0b85c', skin: '#c88f6a', skinLight: '#edbd96', ground: '#59677a' },
  { background: '#c8d0bd', light: '#f3e8c8', mid: '#7d8b69', dark: '#28352b', accent: '#a55e45', secondary: '#d0a24d', skin: '#8c5a41', skinLight: '#c98f6c', ground: '#4f6247' },
  { background: '#d5bec0', light: '#f4e2d5', mid: '#9b6c7f', dark: '#2e2133', accent: '#587a72', secondary: '#d0a35f', skin: '#5f3b32', skinLight: '#a96f55', ground: '#65566b' },
  { background: '#c4d2d2', light: '#f4e9d8', mid: '#52645d', dark: '#152d2a', accent: '#c5a96b', secondary: '#a65f49', skin: '#d0a07d', skinLight: '#f0c8a5', ground: '#405d55' },
  { background: '#e2d4b8', light: '#fff1d2', mid: '#b69a62', dark: '#3c3428', accent: '#785b3f', secondary: '#8a9b72', skin: '#a86f4e', skinLight: '#dfaf83', ground: '#7b7654' },
  { background: '#aeb9c9', light: '#e8e5df', mid: '#66788e', dark: '#20242d', accent: '#9b4f46', secondary: '#c5a46d', skin: '#754b3a', skinLight: '#b77c5e', ground: '#4d5665' },
  { background: '#f2c94c', light: '#fff3b0', mid: '#ef6a5b', dark: '#17253d', accent: '#1c8b8a', secondary: '#f7f1df', skin: '#b97855', skinLight: '#e5ae83', ground: '#e85d75' },
  { background: '#ef6a5b', light: '#ffd166', mid: '#1c8b8a', dark: '#17253d', accent: '#f7f1df', secondary: '#7b4ab5', skin: '#8c5a41', skinLight: '#c98f6c', ground: '#233d4d' },
  { background: '#d8d5cf', light: '#f5f3ee', mid: '#8b8d89', dark: '#252825', accent: '#5f6461', secondary: '#b5b1a8', skin: '#777773', skinLight: '#b9b7b0', ground: '#555854' },
  { background: '#27343b', light: '#d5c49a', mid: '#587075', dark: '#101a20', accent: '#d27a45', secondary: '#79a6a1', skin: '#9a6247', skinLight: '#d7a37d', ground: '#1c292d' },
  { background: '#d9b8a5', light: '#f7e7cf', mid: '#b87562', dark: '#3b2d35', accent: '#596c8a', secondary: '#d6a84d', skin: '#6f4234', skinLight: '#bd8262', ground: '#765d5c' },
  { background: '#b7c9b1', light: '#eef0cf', mid: '#668c72', dark: '#1f3b32', accent: '#d47c54', secondary: '#e4c865', skin: '#c88f6a', skinLight: '#edbd96', ground: '#3f6651' },
];

export const n = (value: number): number => Math.round(value * 100) / 100;
export const escapeXml = (value: string): string => value.replace(/[<>&"']/g, (character) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[character] ?? character);
export const rect = (x: number, y: number, width: number, height: number, fill: string, extra = ''): string => `<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" fill="${fill}" ${extra}/>`;
export const circle = (cx: number, cy: number, radius: number, fill: string, extra = ''): string => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(radius)}" fill="${fill}" ${extra}/>`;
export const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = ''): string => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" ${extra}/>`;
export const path = (d: string, fill: string, extra = ''): string => `<path d="${d}" fill="${fill}" ${extra}/>`;
export const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, width: number, extra = ''): string => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${stroke}" stroke-width="${n(width)}" ${extra}/>`;
export const polygon = (points: [number, number][], fill: string, extra = ''): string => `<polygon points="${points.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="${fill}" ${extra}/>`;
export const text = (x: number, y: number, value: string, size: number, fill: string, extra = ''): string => `<text x="${n(x)}" y="${n(y)}" ${extra.includes('font-family=') ? '' : 'font-family="Arial, Helvetica, sans-serif"'} font-size="${n(size)}" fill="${fill}" ${extra}>${escapeXml(value)}</text>`;
export const group = (content: string, extra = ''): string => `<g ${extra}>${content}</g>`;

export function createSceneContext(artwork: Artwork, scene: ArtworkScene): SceneContext {
  const random = createRandom(`${artwork.imageSeed}:${scene}:${artwork.movement}:render-v2`);
  let pool = PALETTES;
  if (/pop|street/i.test(artwork.movement)) pool = PALETTES.slice(8, 10);
  else if (artwork.category === 'Fotografia' && artwork.imageSeed % 3 === 0) pool = PALETTES.slice(10, 12);
  else if (/classico|realismo|impressionismo/i.test(artwork.movement)) pool = PALETTES.slice(0, 8);
  else if (/new media|digitale|cinetica/i.test(`${artwork.movement} ${artwork.category}`)) pool = [PALETTES[2], PALETTES[5], PALETTES[11]];
  const palette = pick(random, pool);
  return {
    artwork, scene, random, palette,
    style: {
      photographic: artwork.category === 'Fotografia',
      print: artwork.category === 'Grafica',
      digital: artwork.category === 'Arte digitale' || /new media/i.test(artwork.movement),
      monochrome: artwork.category === 'Fotografia' && artwork.imageSeed % 3 === 0,
      rough: /espressionismo|impressionismo|street/i.test(artwork.movement),
      detail: /minimalismo/i.test(artwork.movement) ? 0.45 : /realismo|classico|fotografia/i.test(`${artwork.movement} ${artwork.category}`) ? 1.35 : 1,
    },
  };
}

export function commonDefs(context: SceneContext): string {
  const { palette: p, artwork, style } = context;
  return `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.8" y2="1"><stop stop-color="${p.light}"/><stop offset=".52" stop-color="${p.background}"/><stop offset="1" stop-color="${p.mid}"/></linearGradient>
    <linearGradient id="skin" x1="0" y1="0" x2="1" y2=".8"><stop stop-color="${p.skinLight}"/><stop offset=".55" stop-color="${p.skin}"/><stop offset="1" stop-color="${p.dark}" stop-opacity=".72"/></linearGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${p.dark}"/><stop offset=".28" stop-color="${p.light}"/><stop offset=".5" stop-color="${p.mid}"/><stop offset=".78" stop-color="${p.accent}"/><stop offset="1" stop-color="${p.dark}"/></linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${p.light}" stop-opacity=".8"/><stop offset=".45" stop-color="${p.secondary}" stop-opacity=".25"/><stop offset="1" stop-color="${p.dark}" stop-opacity=".65"/></linearGradient>
    <radialGradient id="light"><stop stop-color="${p.light}" stop-opacity=".75"/><stop offset="1" stop-color="${p.light}" stop-opacity="0"/></radialGradient>
    <radialGradient id="vignette"><stop offset=".52" stop-color="${p.dark}" stop-opacity="0"/><stop offset="1" stop-color="${p.dark}" stop-opacity=".5"/></radialGradient>
    <pattern id="halftone" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.2" fill="${p.dark}" opacity=".34"/></pattern>
    <pattern id="scanlines" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 1H8" stroke="${p.light}" stroke-opacity=".13" stroke-width="1"/></pattern>
    <pattern id="grid" width="54" height="54" patternUnits="userSpaceOnUse"><path d="M54 0H0V54" fill="none" stroke="${p.light}" stroke-opacity=".18" stroke-width="1"/></pattern>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="3" seed="${artwork.imageSeed % 97}" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .16"/></feComponentTransfer></filter>
    <filter id="rough"><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="2" seed="${artwork.imageSeed % 89}" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="${style.rough ? 7 : 2}"/></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="7"/></filter>
    <filter id="shadow"><feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="${p.dark}" flood-opacity=".35"/></filter>
    <filter id="glow"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="mono"><feColorMatrix type="saturate" values="0"/></filter>
  </defs>`;
}

export function renderFinish(context: SceneContext): string {
  const { random, palette: p, artwork, style } = context;
  const shapes: string[] = [];
  const movement = artwork.movement;
  if (/impressionismo/i.test(movement)) {
    const colors = [p.light, p.mid, p.accent, p.secondary, p.background];
    for (let index = 0; index < 95; index += 1) {
      const x = randomInt(random, -30, 880);
      const y = randomInt(random, -20, 1030);
      const length = randomInt(random, 12, 55);
      shapes.push(path(`M${x} ${y}q${length / 2} ${randomInt(random, -9, 9)} ${length} ${randomInt(random, -4, 4)}`, 'none', `stroke="${pick(random, colors)}" stroke-width="${randomInt(random, 3, 10)}" stroke-linecap="round" opacity="${n(0.1 + random() * 0.2)}"`));
    }
  }
  if (/espressionismo/i.test(movement) && !/astratto/i.test(movement)) {
    for (let index = 0; index < 13; index += 1) {
      const x = randomInt(random, -100, 850);
      const y = randomInt(random, 0, 1000);
      shapes.push(path(`M${x} ${y}L${x + randomInt(random, 90, 330)} ${y + randomInt(random, -170, 170)}`, 'none', `stroke="${pick(random, [p.accent, p.dark, p.secondary])}" stroke-width="${randomInt(random, 5, 18)}" opacity=".2"`));
    }
  }
  if (/pop/i.test(movement) || style.print) {
    shapes.push(rect(0, 0, 900, 1050, 'url(#halftone)', 'opacity=".32"'));
    shapes.push(rect(18, 18, 864, 1014, 'none', `stroke="${p.dark}" stroke-width="${style.print ? 3 : 8}" opacity=".65"`));
  }
  if (/street/i.test(movement)) {
    for (let index = 0; index < 85; index += 1) shapes.push(circle(randomInt(random, 0, 900), randomInt(random, 0, 1050), randomInt(random, 1, 5), pick(random, [p.accent, p.light, p.secondary]), `opacity="${n(0.12 + random() * 0.35)}"`));
  }
  if (style.digital) shapes.push(rect(0, 0, 900, 1050, 'url(#scanlines)', 'opacity=".65"'));
  if (/classico|realismo/i.test(movement) || style.photographic) {
    shapes.push(rect(0, 0, 900, 1050, 'url(#vignette)'));
    for (let index = 0; index < 14 * style.detail; index += 1) {
      const x = randomInt(random, 30, 870);
      const y = randomInt(random, 30, 1020);
      shapes.push(path(`M${x} ${y}l${randomInt(random, -18, 18)} ${randomInt(random, 8, 28)} ${randomInt(random, -12, 12)} ${randomInt(random, 8, 25)}`, 'none', `stroke="${p.dark}" stroke-width=".7" opacity=".13"`));
    }
  }
  shapes.push(rect(0, 0, 900, 1050, 'url(#light)', 'opacity=".16"'));
  shapes.push(rect(0, 0, 900, 1050, '#000000', `filter="url(#grain)" opacity="${style.photographic ? 0.72 : 0.42}"`));
  return shapes.join('');
}
