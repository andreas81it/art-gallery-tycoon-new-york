import type { Artwork } from '../shared/types.js';
import { ARTWORK_PRESENTATION_VERSION, ARTWORK_SCENE_LABELS, selectArtworkScene } from './artwork-presentation.js';
import { commonDefs, createSceneContext, escapeXml, group, renderFinish } from './artwork-svg.js';
import { SCENE_RENDERERS } from './artwork-scenes.js';

export function artworkImageSvg(artwork: Artwork): string {
  const requested = artwork.imageScene || selectArtworkScene(artwork);
  const scene = SCENE_RENDERERS[requested] ? requested : 'documento';
  const context = createSceneContext(artwork, scene);
  const rendered = SCENE_RENDERERS[scene](context);
  const textured = context.style.rough && scene !== 'concettuale' && scene !== 'generativo'
    ? group(rendered, 'filter="url(#rough)"')
    : rendered;
  const body = context.style.monochrome ? group(textured, 'filter="url(#mono)"') : textured;
  const description = `${ARTWORK_SCENE_LABELS[scene]}, ${artwork.movement}. Illustrazione vettoriale procedurale originale per ${artwork.artistName}, artista immaginario del mondo simulato; non è una fotografia né una riproduzione di un’opera reale.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1050" viewBox="0 0 900 1050" role="img" aria-labelledby="title desc" data-scene="${scene}" data-presentation="${ARTWORK_PRESENTATION_VERSION}">
    <title id="title">${escapeXml(artwork.title)}</title>
    <desc id="desc">${escapeXml(description)}</desc>
    ${commonDefs(context)}
    ${body}
    ${renderFinish(context)}
  </svg>`;
}
