import type { Artwork } from '../shared/types.js';
import { createRandom, randomInt } from '../shared/rng.js';

const PALETTES = [
  ['#d8d0bf', '#1d2422', '#a68a56', '#7d3f32', '#ece7dc'],
  ['#c7d0cd', '#152d2a', '#c5a96b', '#e8e0d0', '#52645d'],
  ['#d9c7b8', '#292526', '#9b5c4a', '#d6a84d', '#f1e9dc'],
  ['#c5c9d2', '#1c2333', '#7f96b2', '#d7b56d', '#ececf0'],
  ['#d6d2c4', '#30352c', '#7d8b69', '#b47a50', '#f0ebdf'],
  ['#d8c9d2', '#2e2133', '#9b6c8f', '#c39a5f', '#f1e8ee'],
];

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
  })[character] ?? character);
}

export function artworkImageSvg(artwork: Artwork): string {
  const random = createRandom(`${artwork.imageSeed}:${artwork.category}:${artwork.themes.join('-')}`);
  const palette = PALETTES[artwork.imageSeed % PALETTES.length];
  const width = 900;
  const height = 1050;
  const shapes: string[] = [];
  const shapeCount = randomInt(random, 7, 13);

  if (artwork.category === 'Fotografia') {
    shapes.push(`<rect width="900" height="1050" fill="url(#mono)"/>`);
    for (let index = 0; index < shapeCount + 5; index += 1) {
      const x = randomInt(random, -30, 850);
      const buildingHeight = randomInt(random, 180, 760);
      const buildingWidth = randomInt(random, 45, 130);
      shapes.push(`<rect x="${x}" y="${1050 - buildingHeight}" width="${buildingWidth}" height="${buildingHeight}" fill="${palette[index % 2]}" opacity="${0.45 + random() * 0.45}"/>`);
      for (let floor = 0; floor < 5; floor += 1) {
        if (random() > 0.45) shapes.push(`<rect x="${x + 12}" y="${1020 - buildingHeight + floor * 65}" width="${Math.max(8, buildingWidth - 24)}" height="5" fill="#e8e2d5" opacity=".55"/>`);
      }
    }
  } else if (artwork.category === 'Scultura') {
    shapes.push(`<rect width="900" height="1050" fill="${palette[4]}"/><ellipse cx="450" cy="875" rx="300" ry="55" fill="#171916" opacity=".16"/>`);
    shapes.push(`<rect x="270" y="770" width="360" height="130" fill="${palette[1]}"/><rect x="245" y="750" width="410" height="28" fill="${palette[2]}"/>`);
    for (let index = 0; index < shapeCount - 3; index += 1) {
      const x = randomInt(random, 280, 580);
      const y = randomInt(random, 220, 680);
      const size = randomInt(random, 70, 230);
      if (index % 2 === 0) {
        shapes.push(`<circle cx="${x}" cy="${y}" r="${size / 2}" fill="${palette[index % palette.length]}" opacity=".92"/>`);
      } else {
        shapes.push(`<path d="M ${x} ${y + size / 2} L ${x + size / 2} ${y - size / 2} L ${x + size} ${y + size / 2} Z" fill="${palette[index % palette.length]}" opacity=".9"/>`);
      }
    }
  } else if (artwork.category === 'Arte digitale') {
    shapes.push(`<rect width="900" height="1050" fill="${palette[1]}"/>`);
    for (let index = 0; index <= 18; index += 1) {
      shapes.push(`<path d="M ${index * 50} 0 V 1050" stroke="${palette[2]}" stroke-opacity=".16"/><path d="M 0 ${index * 60} H 900" stroke="${palette[2]}" stroke-opacity=".16"/>`);
    }
    for (let index = 0; index < shapeCount + 4; index += 1) {
      const x = randomInt(random, 80, 820);
      const y = randomInt(random, 80, 970);
      const radius = randomInt(random, 25, 150);
      shapes.push(`<circle cx="${x}" cy="${y}" r="${radius}" fill="none" stroke="${palette[index % palette.length]}" stroke-width="${randomInt(random, 2, 9)}" opacity=".8"/>`);
    }
  } else if (artwork.category === 'Arte concettuale') {
    shapes.push(`<rect width="900" height="1050" fill="${palette[4]}"/>`);
    shapes.push(`<rect x="90" y="90" width="720" height="870" fill="none" stroke="${palette[1]}" stroke-width="2"/>`);
    for (let index = 0; index < 5; index += 1) {
      const x = randomInt(random, 150, 650);
      const y = randomInt(random, 180, 720);
      shapes.push(`<rect x="${x}" y="${y}" width="${randomInt(random, 40, 190)}" height="${randomInt(random, 40, 190)}" fill="${palette[index % palette.length]}" opacity="${0.35 + random() * 0.5}" transform="rotate(${randomInt(random, -18, 18)} ${x} ${y})"/>`);
    }
    shapes.push(`<text x="130" y="900" font-family="Arial, sans-serif" font-size="22" letter-spacing="5" fill="${palette[1]}">${escapeXml(artwork.themes[0]?.toUpperCase() ?? 'ARTE')}</text>`);
  } else {
    shapes.push(`<rect width="900" height="1050" fill="${palette[0]}"/>`);
    for (let index = 0; index < shapeCount; index += 1) {
      const x = randomInt(random, -100, 850);
      const y = randomInt(random, -80, 950);
      const size = randomInt(random, 90, 420);
      const color = palette[index % palette.length];
      if (artwork.category === 'Grafica' || index % 3 === 0) {
        shapes.push(`<rect x="${x}" y="${y}" width="${size}" height="${size * (0.35 + random())}" fill="${color}" opacity="${0.55 + random() * 0.4}" transform="rotate(${randomInt(random, -25, 25)} ${x} ${y})"/>`);
      } else if (index % 3 === 1) {
        shapes.push(`<circle cx="${x}" cy="${y}" r="${size / 2}" fill="${color}" opacity="${0.45 + random() * 0.45}"/>`);
      } else {
        shapes.push(`<path d="M ${x} ${y} Q ${x + size} ${y - size / 2} ${x + size / 2} ${y + size} T ${x + size} ${y + size / 2}" fill="none" stroke="${color}" stroke-width="${randomInt(random, 12, 42)}" opacity=".82"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">
    <title id="title">${escapeXml(artwork.title)}</title>
    <desc id="desc">Opera vettoriale originale generata per ${escapeXml(artwork.artistName)}, artista immaginario del mondo simulato.</desc>
    <defs>
      <linearGradient id="mono" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e5e0d7"/><stop offset="1" stop-color="#59605e"/></linearGradient>
      <radialGradient id="light"><stop stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <filter id="grain"><feTurbulence baseFrequency=".75" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .08"/></feComponentTransfer></filter>
    </defs>
    ${shapes.join('')}
    <rect width="900" height="1050" fill="url(#light)"/>
    <rect width="900" height="1050" filter="url(#grain)" opacity=".55"/>
  </svg>`;
}
