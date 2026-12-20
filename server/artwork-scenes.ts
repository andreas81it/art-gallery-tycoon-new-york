import type { ArtworkScene } from '../shared/types.js';
import { pick, randomInt } from '../shared/rng.js';
import { circle, ellipse, group, line, path, polygon, rect, text, n, type SceneContext } from './artwork-svg.js';

const W = 900;
const H = 1050;

function background(context: SceneContext, fill?: string): string {
  return rect(0, 0, W, H, fill ?? (context.style.digital ? context.palette.dark : 'url(#bg)'));
}

function drawTree(context: SceneContext, x: number, y: number, scale: number): string {
  const { palette: p, random } = context;
  const crown = pick(random, [p.mid, p.ground, p.secondary]);
  return group([
    ellipse(0, 4, 48, 12, p.dark, 'opacity=".2"'),
    path('M-8 0L-3-150H8L14 0Z', p.dark),
    circle(-25, -155, 55 * scale, crown, 'opacity=".94"'),
    circle(28, -170, 62 * scale, crown, 'opacity=".9"'),
    circle(0, -215, 58 * scale, p.mid, 'opacity=".88"'),
  ].join(''), `transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})"`);
}

function drawSmallFigure(context: SceneContext, x: number, y: number, scale: number, pose: number, color: string): string {
  const { palette: p, random } = context;
  const stride = pose % 3 === 0 ? 58 : pose % 3 === 1 ? 30 : -45;
  const arm = pose % 2 === 0 ? 65 : -55;
  const skin = pick(random, [p.skin, p.skinLight, p.dark]);
  return group([
    ellipse(0, 4, 55, 12, p.dark, 'opacity=".22"'),
    line(-18, -125, -25 - stride, 0, p.dark, 24, 'stroke-linecap="round"'),
    line(18, -125, 25 + stride, 0, p.dark, 24, 'stroke-linecap="round"'),
    path('M-48-285Q0-310 48-285L35-120Q0-100-35-120Z', color),
    line(-38, -265, -65 - arm, -145, skin, 18, 'stroke-linecap="round"'),
    line(38, -265, 65 + arm, -150, skin, 18, 'stroke-linecap="round"'),
    rect(-13, -325, 26, 45, skin, 'rx="8"'),
    circle(0, -355, 38, 'url(#skin)'),
    path('M-38-365Q-25-410 15-392Q45-385 38-350Q15-375-38-365Z', p.dark),
    circle(-13, -355, 3, p.dark), circle(13, -355, 3, p.dark),
  ].join(''), `transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})"`);
}

function portrait(context: SceneContext): string {
  const { palette: p, random, artwork, style } = context;
  const shapes = [background(context)];
  const cx = 450 + randomInt(random, -65, 65);
  const cy = 410 + randomInt(random, -35, 45);
  const rx = randomInt(random, 112, 145);
  const ry = randomInt(random, 155, 185);
  const windowLeft = random() > 0.5;
  const wx = windowLeft ? 65 : 650;
  shapes.push(rect(wx, 90, 190, 430, p.dark, 'opacity=".82"'));
  shapes.push(rect(wx + 14, 104, 162, 402, p.light, 'opacity=".72"'));
  shapes.push(line(wx + 95, 104, wx + 95, 506, p.dark, 8), line(wx + 14, 300, wx + 176, 300, p.dark, 8));
  shapes.push(polygon([[wx + 14, 506], [wx + 176, 506], [windowLeft ? 650 : 250, 1050], [windowLeft ? 250 : 650, 1050]], p.light, 'opacity=".12"'));
  shapes.push(rect(randomInt(random, 40, 700), randomInt(random, 570, 690), randomInt(random, 90, 180), randomInt(random, 110, 190), 'none', `stroke="${p.dark}" stroke-width="12" opacity=".45"`));
  const hairStyle = randomInt(random, 0, 3);
  if (hairStyle === 2) shapes.push(path(`M${cx - rx - 25} ${cy - 80}Q${cx} ${cy - ry - 90} ${cx + rx + 25} ${cy - 80}L${cx + rx + 55} ${cy + 350}L${cx - rx - 55} ${cy + 350}Z`, p.dark));
  shapes.push(path(`M110 1050Q145 760 ${cx - 105} 690L${cx + 105} 690Q755 760 790 1050Z`, pick(random, [p.dark, p.accent, p.mid])));
  shapes.push(path(`M${cx - 48} ${cy + 105}L${cx - 55} ${cy + 255}Q${cx} ${cy + 300} ${cx + 55} ${cy + 255}L${cx + 48} ${cy + 105}Z`, 'url(#skin)'));
  shapes.push(ellipse(cx - rx + 5, cy + 15, 25, 42, p.skin), ellipse(cx + rx - 5, cy + 15, 25, 42, p.skin));
  shapes.push(ellipse(cx, cy, rx, ry, 'url(#skin)', style.rough ? 'filter="url(#rough)"' : ''));
  shapes.push(path(`M${cx + rx * 0.45} ${cy - ry * 0.75}Q${cx + rx * 1.05} ${cy} ${cx + rx * 0.35} ${cy + ry * 0.72}Q${cx + rx * 0.7} ${cy} ${cx + rx * 0.45} ${cy - ry * 0.75}Z`, p.dark, 'opacity=".13"'));
  if (hairStyle === 0) shapes.push(path(`M${cx - rx} ${cy - 35}Q${cx - rx * 0.9} ${cy - ry - 55} ${cx + 15} ${cy - ry - 25}Q${cx + rx} ${cy - ry} ${cx + rx} ${cy - 20}Q${cx + 40} ${cy - ry * 0.65} ${cx - rx} ${cy - 35}Z`, p.dark));
  if (hairStyle === 1) {
    for (let index = 0; index < 12; index += 1) {
      const angle = Math.PI + (index / 11) * Math.PI;
      shapes.push(circle(cx + Math.cos(angle) * rx * 0.85, cy + Math.sin(angle) * ry * 0.82, randomInt(random, 28, 48), p.dark));
    }
  }
  if (hairStyle === 3) shapes.push(path(`M${cx - rx - 10} ${cy - 30}Q${cx - 50} ${cy - ry - 70} ${cx + rx + 15} ${cy - 45}L${cx + rx - 5} ${cy + 80}Q${cx + 30} ${cy - 100} ${cx - rx - 10} ${cy - 30}Z`, p.dark));
  const featureShift = randomInt(random, -28, 28);
  const eyeY = cy - 25;
  const eyeGap = rx * 0.42;
  shapes.push(path(`M${cx - eyeGap - 28 + featureShift} ${eyeY}Q${cx - eyeGap + featureShift} ${eyeY - 18} ${cx - eyeGap + 28 + featureShift} ${eyeY}Q${cx - eyeGap + featureShift} ${eyeY + 14} ${cx - eyeGap - 28 + featureShift} ${eyeY}Z`, p.light));
  shapes.push(path(`M${cx + eyeGap - 28 + featureShift} ${eyeY}Q${cx + eyeGap + featureShift} ${eyeY - 18} ${cx + eyeGap + 28 + featureShift} ${eyeY}Q${cx + eyeGap + featureShift} ${eyeY + 14} ${cx + eyeGap - 28 + featureShift} ${eyeY}Z`, p.light));
  shapes.push(circle(cx - eyeGap + featureShift, eyeY, 9, p.dark), circle(cx + eyeGap + featureShift, eyeY, 9, p.dark));
  shapes.push(circle(cx - eyeGap + featureShift - 2, eyeY - 2, 2, p.light), circle(cx + eyeGap + featureShift - 2, eyeY - 2, 2, p.light));
  shapes.push(path(`M${cx - eyeGap - 32 + featureShift} ${eyeY - 38}Q${cx - eyeGap + featureShift} ${eyeY - 52} ${cx - eyeGap + 30 + featureShift} ${eyeY - 35}M${cx + eyeGap - 30 + featureShift} ${eyeY - 35}Q${cx + eyeGap + featureShift} ${eyeY - 52} ${cx + eyeGap + 32 + featureShift} ${eyeY - 38}`, 'none', `stroke="${p.dark}" stroke-width="8" stroke-linecap="round"`));
  shapes.push(path(`M${cx + featureShift} ${eyeY + 5}Q${cx - 18 + featureShift} ${cy + 65} ${cx + 12 + featureShift} ${cy + 70}L${cx + 30 + featureShift} ${cy + 62}`, 'none', `stroke="${p.dark}" stroke-width="5" opacity=".55" stroke-linecap="round"`));
  shapes.push(path(`M${cx - 42 + featureShift} ${cy + 105}Q${cx + featureShift} ${cy + randomInt(random, 82, 125)} ${cx + 45 + featureShift} ${cy + 100}Q${cx + featureShift} ${cy + 140} ${cx - 42 + featureShift} ${cy + 105}Z`, p.accent, 'opacity=".85"'));
  shapes.push(ellipse(cx - rx * 0.55, cy + 55, 35, 18, p.accent, 'opacity=".12"'), ellipse(cx + rx * 0.55, cy + 55, 35, 18, p.accent, 'opacity=".12"'));
  if (random() > 0.68) {
    shapes.push(rect(cx - eyeGap - 48 + featureShift, eyeY - 28, 96, 58, 'none', `stroke="${p.dark}" stroke-width="7" rx="18"`), rect(cx + eyeGap - 48 + featureShift, eyeY - 28, 96, 58, 'none', `stroke="${p.dark}" stroke-width="7" rx="18"`), line(cx - eyeGap + 48 + featureShift, eyeY, cx + eyeGap - 48 + featureShift, eyeY, p.dark, 7));
  }
  if (/classico/i.test(artwork.movement)) shapes.push(path(`M${cx - 110} ${cy + 245}L${cx} ${cy + 340}L${cx + 110} ${cy + 245}L${cx + 75} ${cy + 420}L${cx - 75} ${cy + 420}Z`, p.light, 'opacity=".8"'));
  if (style.detail > 1.2) shapes.push(path(`M${cx - rx * 0.7} ${cy + 150}Q${cx} ${cy + 185} ${cx + rx * 0.65} ${cy + 145}`, 'none', `stroke="${p.light}" stroke-width="3" opacity=".28"`));
  return shapes.join('');
}

function figure(context: SceneContext): string {
  const { palette: p, random, artwork } = context;
  const shapes = [background(context)];
  const horizon = randomInt(random, 480, 650);
  shapes.push(rect(0, horizon, W, H - horizon, p.ground));
  shapes.push(circle(randomInt(random, 100, 800), randomInt(random, 100, 330), randomInt(random, 45, 95), p.light, 'opacity=".65" filter="url(#soft)"'));
  if (random() > 0.45) {
    for (let index = 0; index < 7; index += 1) {
      const x = index * 150 - 40;
      const height = randomInt(random, 130, 360);
      shapes.push(rect(x, horizon - height, randomInt(random, 80, 140), height, p.dark, `opacity="${n(0.25 + random() * 0.35)}"`));
    }
  } else {
    shapes.push(path(`M0 ${horizon}Q180 ${horizon - 170} 390 ${horizon}Q650 ${horizon - 210} 900 ${horizon - 20}V${horizon + 80}H0Z`, p.mid, 'opacity=".72"'));
  }
  for (let index = 0; index < 9; index += 1) shapes.push(line(450, horizon, randomInt(random, -200, 1100), 1050, p.light, 2, 'opacity=".13"'));
  const count = randomInt(random, 1, 3);
  for (let index = 0; index < count; index += 1) {
    const scale = randomInt(random, 75, 115) / 100;
    shapes.push(drawSmallFigure(context, 250 + index * (330 / Math.max(1, count - 1)) + randomInt(random, -45, 45), 930 - index * 65, scale, randomInt(random, 0, 5), pick(random, [p.accent, p.dark, p.secondary, p.light])));
  }
  if (/surrealismo/i.test(artwork.movement)) {
    shapes.push(ellipse(690, 260, 85, 35, p.secondary, 'filter="url(#shadow)"'), path('M690 260v170', 'none', `stroke="${p.dark}" stroke-width="5"`), path('M610 430q80-120 160 0Z', p.accent));
    shapes.push(circle(160, 300, 45, 'none', `stroke="${p.light}" stroke-width="8" opacity=".7"`));
  }
  return shapes.join('');
}

function landscape(context: SceneContext): string {
  const { palette: p, random, style } = context;
  const shapes = [background(context)];
  const horizon = randomInt(random, 480, 610);
  const variant = randomInt(random, 0, 2);
  shapes.push(circle(randomInt(random, 130, 770), randomInt(random, 130, 330), randomInt(random, 45, 85), p.light, 'opacity=".82" filter="url(#glow)"'));
  for (let index = 0; index < 5; index += 1) {
    const x = randomInt(random, -80, 780);
    const y = randomInt(random, 90, 390);
    shapes.push(group([ellipse(0, 0, 95, 24, p.light), ellipse(55, 5, 80, 20, p.light), ellipse(-45, 8, 65, 18, p.light)].join(''), `opacity="${n(0.18 + random() * 0.3)}" filter="url(#soft)" transform="translate(${x} ${y})"`));
  }
  if (variant === 0) {
    shapes.push(path(`M0 ${horizon}L170 ${horizon - 230}L310 ${horizon - 80}L500 ${horizon - 330}L700 ${horizon - 90}L820 ${horizon - 240}L900 ${horizon - 120}V${horizon + 90}H0Z`, p.mid));
    shapes.push(path(`M110 ${horizon - 185}L170 ${horizon - 230}L225 ${horizon - 165}L185 ${horizon - 180}L160 ${horizon - 145}Z`, p.light, 'opacity=".8"'));
    shapes.push(path(`M410 ${horizon - 250}L500 ${horizon - 330}L590 ${horizon - 220}L530 ${horizon - 250}L495 ${horizon - 205}L460 ${horizon - 255}Z`, p.light, 'opacity=".85"'));
    shapes.push(path(`M0 ${horizon + 20}Q220 ${horizon - 90} 420 ${horizon + 35}Q680 ${horizon - 100} 900 ${horizon + 10}V1050H0Z`, p.ground));
  } else if (variant === 1) {
    shapes.push(rect(0, horizon, W, H - horizon, p.mid));
    shapes.push(path(`M0 ${horizon - 80}Q170 ${horizon - 210} 360 ${horizon - 30}L300 ${horizon + 80}L0 ${horizon + 140}Z`, p.ground));
    for (let index = 0; index < 28 * style.detail; index += 1) {
      const y = horizon + index * 15 + randomInt(random, -5, 5);
      shapes.push(line(randomInt(random, 0, 250), y, randomInt(random, 550, 900), y + randomInt(random, -3, 3), pick(random, [p.light, p.secondary, p.background]), randomInt(random, 2, 6), 'opacity=".35"'));
    }
    shapes.push(path(`M570 ${horizon + 160}q90-55 180 0l-35 35H605Z`, p.dark), line(660, horizon + 155, 660, horizon + 40, p.dark, 5), path(`M665 ${horizon + 45}l85 100h-85Z`, p.light, 'opacity=".8"'));
  } else {
    shapes.push(path(`M0 ${horizon - 40}Q250 ${horizon - 130} 480 ${horizon - 20}Q700 ${horizon - 120} 900 ${horizon - 30}V1050H0Z`, p.mid));
    shapes.push(path(`M0 ${horizon + 130}Q260 ${horizon + 20} 900 ${horizon + 150}V1050H0Z`, p.ground));
    shapes.push(path(`M0 ${horizon + 300}Q300 ${horizon + 170} 900 ${horizon + 280}V1050H0Z`, p.secondary, 'opacity=".55"'));
    shapes.push(path(`M390 1050Q430 850 600 ${horizon + 90}Q670 ${horizon + 60} 710 ${horizon + 80}Q540 830 570 1050Z`, p.light, 'opacity=".55"'));
    shapes.push(rect(610, horizon - 85, 150, 110, p.light), polygon([[580, horizon - 85], [685, horizon - 175], [790, horizon - 85]], p.accent), rect(665, horizon - 35, 35, 60, p.dark));
  }
  const treeCount = Math.round(randomInt(random, 2, 6) * style.detail);
  for (let index = 0; index < treeCount; index += 1) shapes.push(drawTree(context, randomInt(random, 30, 870), randomInt(random, horizon + 90, 1000), randomInt(random, 45, 95) / 100));
  for (let index = 0; index < 4; index += 1) {
    const x = randomInt(random, 100, 800);
    const y = randomInt(random, 180, 420);
    shapes.push(path(`M${x - 18} ${y}q18-18 36 0q18-18 36 0`, 'none', `stroke="${p.dark}" stroke-width="4" opacity=".55"`));
  }
  return shapes.join('');
}

function city(context: SceneContext): string {
  const { palette: p, random, style } = context;
  const shapes = [background(context)];
  const variant = randomInt(random, 0, 2);
  const horizon = 650;
  shapes.push(circle(720, 170, 75, p.light, 'opacity=".55" filter="url(#glow)"'));
  if (variant === 1) {
    const vx = 450;
    const vy = 390;
    shapes.push(polygon([[0, 0], [vx - 65, vy - 80], [vx - 65, vy + 170], [0, 1050]], p.dark));
    shapes.push(polygon([[900, 0], [vx + 65, vy - 80], [vx + 65, vy + 170], [900, 1050]], p.mid));
    shapes.push(rect(vx - 65, vy - 80, 130, 250, p.background));
    shapes.push(polygon([[vx - 65, vy + 170], [vx + 65, vy + 170], [900, 1050], [0, 1050]], p.ground));
    for (let side = 0; side < 2; side += 1) {
      for (let floor = 0; floor < 7; floor += 1) {
        for (let column = 0; column < 4; column += 1) {
          const t = (column + 1) / 5;
          const y = 110 + floor * 115;
          const x = side === 0 ? 800 * (1 - t) : 900 - 800 * (1 - t);
          const width = 95 * (1 - t * 0.75);
          shapes.push(polygon([[x, y], [x + (side === 0 ? width : -width), y + 25 * t], [x + (side === 0 ? width : -width), y + 75 * (1 - t * 0.5)], [x, y + 95]], p.light, `opacity="${n(0.25 + random() * 0.5)}"`));
        }
      }
    }
    shapes.push(line(vx, vy + 190, vx, 1050, p.light, 7, 'stroke-dasharray="35 30" opacity=".65"'));
    for (let index = 0; index < 4; index += 1) {
      const y = 720 + index * 85;
      const x = index % 2 === 0 ? 300 - index * 35 : 570 + index * 35;
      shapes.push(rect(x, y, 100 + index * 15, 45 + index * 5, pick(random, [p.accent, p.secondary, p.dark]), 'rx="10"'), circle(x + 25, y + 48 + index * 5, 12, p.dark), circle(x + 80 + index * 15, y + 48 + index * 5, 12, p.dark));
    }
    shapes.push(drawSmallFigure(context, 390, 850, 0.42, 1, p.accent), drawSmallFigure(context, 540, 760, 0.3, 2, p.dark));
  } else {
    let x = -20;
    while (x < W) {
      const width = randomInt(random, 65, 145);
      const height = randomInt(random, 180, variant === 2 ? 400 : 570);
      const y = horizon - height;
      const color = pick(random, [p.dark, p.mid, p.background]);
      shapes.push(rect(x, y, width, height, color));
      if (random() > 0.6) shapes.push(polygon([[x, y], [x + width / 2, y - randomInt(random, 25, 80)], [x + width, y]], color));
      const columns = Math.max(2, Math.floor(width / 30));
      const floors = Math.floor(height / 48);
      for (let row = 0; row < floors; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          if (random() > 0.42) shapes.push(rect(x + 12 + column * ((width - 20) / columns), y + 18 + row * 45, Math.max(7, width / columns - 15), 18, pick(random, [p.light, p.secondary]), `opacity="${n(0.25 + random() * 0.55)}"`));
        }
      }
      if (random() > 0.7) shapes.push(line(x + width / 2, y, x + width / 2, y - 85, p.dark, 4));
      x += width + randomInt(random, 5, 20);
    }
    shapes.push(rect(0, horizon, W, H - horizon, variant === 2 ? p.mid : p.ground));
    if (variant === 2) {
      shapes.push(rect(120, horizon - 250, 55, 330, p.dark), rect(725, horizon - 250, 55, 330, p.dark));
      shapes.push(path(`M0 ${horizon - 80}Q450 ${horizon + 240} 900 ${horizon - 80}`, 'none', `stroke="${p.dark}" stroke-width="12"`));
      shapes.push(path(`M148 ${horizon - 240}Q450 ${horizon + 80} 752 ${horizon - 240}`, 'none', `stroke="${p.light}" stroke-width="5" opacity=".75"`));
      for (let index = 0; index < 13; index += 1) {
        const bx = 150 + index * 50;
        const by = horizon - 240 + Math.sin((index / 12) * Math.PI) * 250;
        shapes.push(line(bx, by, bx, horizon - 65, p.light, 2, 'opacity=".55"'));
      }
      shapes.push(rect(0, horizon - 70, W, 35, p.dark));
      for (let index = 0; index < 20; index += 1) shapes.push(line(randomInt(random, 0, 850), horizon + randomInt(random, 60, 330), randomInt(random, 50, 900), horizon + randomInt(random, 60, 330), p.light, 3, 'opacity=".25"'));
    } else {
      shapes.push(path('M0 850Q450 780 900 850V1050H0Z', p.dark, 'opacity=".45"'));
      shapes.push(drawSmallFigure(context, 230, 960, 0.5, 0, p.accent), drawSmallFigure(context, 690, 920, 0.42, 1, p.secondary));
    }
  }
  if (style.detail > 1.2) shapes.push(rect(0, 0, W, H, 'url(#vignette)', 'opacity=".35"'));
  return shapes.join('');
}

function interior(context: SceneContext): string {
  const { palette: p, random, artwork } = context;
  const shapes = [background(context, p.background)];
  const back = { x: 245, y: 170, w: 410, h: 540 };
  shapes.push(polygon([[0, 0], [back.x, back.y], [back.x, back.y + back.h], [0, 1050]], p.mid));
  shapes.push(polygon([[900, 0], [back.x + back.w, back.y], [back.x + back.w, back.y + back.h], [900, 1050]], p.dark, 'opacity=".82"'));
  shapes.push(rect(back.x, back.y, back.w, back.h, p.light));
  shapes.push(polygon([[0, 1050], [back.x, back.y + back.h], [back.x + back.w, back.y + back.h], [900, 1050]], p.ground));
  for (let index = 0; index < 11; index += 1) shapes.push(line(450, 710, index * 90, 1050, p.dark, 2, 'opacity=".22"'));
  for (let index = 0; index < 5; index += 1) shapes.push(line(0, 790 + index * 65, 900, 790 + index * 65, p.dark, 2, 'opacity=".18"'));
  const windowX = random() > 0.5 ? 285 : 475;
  shapes.push(rect(windowX, 235, 140, 260, p.dark), rect(windowX + 12, 247, 116, 236, p.background));
  shapes.push(circle(windowX + 85, 300, 35, p.secondary, 'opacity=".75"'), path(`M${windowX + 12} 430l45-80 35 45 36-70v158h-116Z`, p.mid));
  shapes.push(line(windowX + 70, 247, windowX + 70, 483, p.dark, 6), line(windowX + 12, 365, windowX + 128, 365, p.dark, 6));
  shapes.push(polygon([[windowX + 12, 483], [windowX + 128, 483], [windowX + 260, 980], [windowX - 160, 980]], p.light, 'opacity=".16"'));
  shapes.push(rect(300, 245, 85, 115, 'none', `stroke="${p.accent}" stroke-width="10"`), rect(315, 260, 55, 85, p.secondary, 'opacity=".65"'));
  shapes.push(rect(515, 270, 85, 140, 'none', `stroke="${p.dark}" stroke-width="9"`), circle(557, 325, 28, p.accent, 'opacity=".7"'));
  const tableX = randomInt(random, 330, 520);
  shapes.push(ellipse(tableX + 70, 945, 190, 28, p.dark, 'opacity=".22"'));
  shapes.push(ellipse(tableX, 760, 150, 42, p.accent), rect(tableX - 130, 760, 260, 35, p.accent), line(tableX - 95, 790, tableX - 115, 960, p.dark, 16), line(tableX + 95, 790, tableX + 115, 960, p.dark, 16));
  shapes.push(rect(tableX - 45, 690, 70, 70, p.light, 'rx="5"'), ellipse(tableX - 10, 690, 35, 10, p.secondary));
  shapes.push(path(`M${tableX + 45} 745q-35-85 15-130q50 45 15 130Z`, 'url(#glass)'), line(tableX + 60, 615, tableX + 35, 540, p.ground, 5), circle(tableX + 30, 535, 24, p.secondary), circle(tableX + 65, 555, 28, p.accent));
  const chairX = tableX > 450 ? 220 : 680;
  shapes.push(rect(chairX, 720, 115, 35, p.dark, 'rx="8"'), rect(chairX + 8, 610, 25, 130, p.dark), rect(chairX + 82, 610, 25, 130, p.dark), rect(chairX + 8, 610, 99, 28, p.dark), line(chairX + 15, 755, chairX, 930, p.dark, 13), line(chairX + 100, 755, chairX + 115, 930, p.dark, 13));
  shapes.push(line(110, 420, 110, 850, p.dark, 10), path('M40 420Q110 330 180 420Z', p.secondary), ellipse(110, 855, 65, 18, p.dark));
  if (random() > 0.55) shapes.push(drawSmallFigure(context, randomInt(random, 350, 580), 900, 0.55, randomInt(random, 0, 2), p.dark));
  if (/surrealismo/i.test(artwork.movement)) shapes.push(group([rect(650, 180, 90, 25, p.accent), rect(660, 90, 18, 100, p.accent), rect(712, 90, 18, 100, p.accent)].join(''), 'transform="rotate(18 695 180)" filter="url(#shadow)"'));
  return shapes.join('');
}

function stillLife(context: SceneContext): string {
  const { palette: p, random, style } = context;
  const shapes = [background(context)];
  shapes.push(rect(0, 0, W, 690, p.background));
  shapes.push(ellipse(220, 220, 330, 300, 'url(#light)'));
  shapes.push(path('M0 690Q230 640 450 690Q680 740 900 670V1050H0Z', p.ground));
  shapes.push(path('M0 720Q180 670 330 760Q220 900 0 960Z', p.light, 'opacity=".32"'));
  shapes.push(path('M900 700Q720 680 590 790Q730 900 900 920Z', p.dark, 'opacity=".22"'));
  const objectCount = Math.round(randomInt(random, 3, 5) * Math.min(1.2, style.detail));
  for (let index = 0; index < objectCount; index += 1) {
    const x = 170 + index * (560 / Math.max(1, objectCount - 1)) + randomInt(random, -35, 35);
    const baseY = randomInt(random, 790, 900);
    const kind = (index + randomInt(random, 0, 3)) % 4;
    shapes.push(ellipse(x, baseY + 15, randomInt(random, 65, 105), 20, p.dark, 'opacity=".25"'));
    if (kind === 0) {
      shapes.push(path(`M${x - 55} ${baseY}Q${x - 80} ${baseY - 150} ${x - 35} ${baseY - 210}L${x + 35} ${baseY - 210}Q${x + 80} ${baseY - 150} ${x + 55} ${baseY}Z`, 'url(#glass)', `stroke="${p.dark}" stroke-width="4"`));
      shapes.push(ellipse(x, baseY - 210, 38, 12, p.dark));
      for (let flower = 0; flower < 5; flower += 1) {
        const fx = x + randomInt(random, -85, 85);
        const fy = baseY - randomInt(random, 260, 390);
        shapes.push(line(x, baseY - 210, fx, fy, p.ground, 5), circle(fx, fy, randomInt(random, 18, 32), pick(random, [p.accent, p.secondary, p.light])), circle(fx, fy, 8, p.dark, 'opacity=".55"'));
      }
    } else if (kind === 1) {
      shapes.push(path(`M${x - 35} ${baseY}L${x - 45} ${baseY - 190}Q${x - 40} ${baseY - 230} ${x - 18} ${baseY - 250}V${baseY - 330}H${x + 18}V${baseY - 250}Q${x + 40} ${baseY - 230} ${x + 45} ${baseY - 190}L${x + 35} ${baseY}Z`, pick(random, [p.dark, p.accent, p.mid])));
      shapes.push(rect(x - 18, baseY - 345, 36, 25, p.secondary), rect(x - 32, baseY - 180, 64, 85, p.light, 'opacity=".65"'));
    } else if (kind === 2) {
      shapes.push(path(`M${x - 100} ${baseY - 45}Q${x} ${baseY + 75} ${x + 100} ${baseY - 45}Z`, p.secondary, `stroke="${p.dark}" stroke-width="4"`));
      for (let fruit = 0; fruit < 6; fruit += 1) {
        const fx = x + randomInt(random, -70, 70);
        const fy = baseY - randomInt(random, 55, 115);
        shapes.push(circle(fx, fy, randomInt(random, 25, 38), pick(random, [p.accent, p.secondary, p.mid])), circle(fx - 8, fy - 10, 7, p.light, 'opacity=".45"'));
      }
    } else {
      for (let book = 0; book < 4; book += 1) shapes.push(rect(x - 85 + book * 8, baseY - 35 - book * 35, 170 - book * 16, 30, pick(random, [p.accent, p.dark, p.secondary, p.light]), `stroke="${p.dark}" stroke-width="2"`));
      shapes.push(circle(x, baseY - 190, 45, 'url(#metal)'), circle(x, baseY - 190, 32, p.background), line(x, baseY - 190, x + 20, baseY - 215, p.dark, 4), line(x, baseY - 190, x - 5, baseY - 215, p.dark, 4));
    }
  }
  return shapes.join('');
}

function animal(context: SceneContext): string {
  const { palette: p, random } = context;
  const shapes = [background(context)];
  const variant = randomInt(random, 0, 3);
  if (variant === 3) {
    shapes.push(rect(0, 0, W, H, p.mid));
    for (let index = 0; index < 18; index += 1) shapes.push(circle(randomInt(random, 30, 870), randomInt(random, 30, 1000), randomInt(random, 5, 22), 'none', `stroke="${p.light}" stroke-width="3" opacity=".45"`));
    const x = randomInt(random, 330, 570);
    const y = randomInt(random, 400, 650);
    shapes.push(ellipse(x, y, 190, 105, p.secondary, 'filter="url(#shadow)"'), polygon([[x - 170, y], [x - 300, y - 110], [x - 275, y + 105]], p.accent), polygon([[x + 20, y - 75], [x + 90, y - 170], [x + 105, y - 55]], p.accent, 'opacity=".8"'), circle(x + 115, y - 30, 12, p.dark), circle(x + 118, y - 34, 3, p.light), path(`M${x - 80} ${y}q80 65 160 0`, 'none', `stroke="${p.dark}" stroke-width="5" opacity=".45"`));
    for (let index = 0; index < 7; index += 1) shapes.push(path(`M${index * 150} 1050q${randomInt(random, -80, 80)}-220 ${randomInt(random, -40, 40)}-420`, 'none', `stroke="${p.ground}" stroke-width="${randomInt(random, 12, 28)}" opacity=".7"`));
    return shapes.join('');
  }
  shapes.push(circle(700, 190, 85, p.light, 'opacity=".6" filter="url(#glow)"'));
  shapes.push(path('M0 650Q220 520 430 660Q680 500 900 620V1050H0Z', p.mid));
  shapes.push(rect(0, 760, W, 290, p.ground));
  if (variant === 0) {
    shapes.push(path('M80 850Q450 780 830 840', 'none', `stroke="${p.dark}" stroke-width="28" stroke-linecap="round"`));
    const x = randomInt(random, 380, 540);
    const y = randomInt(random, 540, 650);
    shapes.push(ellipse(x, y, 125, 85, p.dark), circle(x + 95, y - 85, 58, p.mid), polygon([[x + 145, y - 95], [x + 225, y - 75], [x + 145, y - 55]], p.secondary), path(`M${x - 90} ${y - 20}q100-100 175 10q-90 85-175-10Z`, p.accent), circle(x + 112, y - 100, 8, p.light), circle(x + 114, y - 100, 3, p.dark), line(x + 20, y + 65, x + 5, y + 190, p.dark, 7), line(x + 70, y + 60, x + 85, y + 185, p.dark, 7));
  } else if (variant === 1) {
    const x = 450;
    const y = 720;
    shapes.push(ellipse(x, 920, 180, 30, p.dark, 'opacity=".25"'));
    shapes.push(path(`M${x - 105} ${y + 180}Q${x - 150} ${y - 40} ${x - 65} ${y - 150}Q${x} ${y - 210} ${x + 65} ${y - 150}Q${x + 150} ${y - 40} ${x + 105} ${y + 180}Z`, p.accent));
    shapes.push(circle(x, y - 205, 105, p.secondary), polygon([[x - 90, y - 260], [x - 75, y - 390], [x - 15, y - 285]], p.secondary), polygon([[x + 90, y - 260], [x + 75, y - 390], [x + 15, y - 285]], p.secondary));
    shapes.push(path(`M${x + 85} ${y + 120}Q${x + 280} ${y + 40} ${x + 210} ${y - 130}`, 'none', `stroke="${p.accent}" stroke-width="38" stroke-linecap="round"`));
    shapes.push(ellipse(x - 38, y - 215, 18, 10, p.dark), ellipse(x + 38, y - 215, 18, 10, p.dark), polygon([[x - 12, y - 175], [x + 12, y - 175], [x, y - 155]], p.dark), line(x - 55, y - 165, x - 150, y - 150, p.light, 3), line(x + 55, y - 165, x + 150, y - 150, p.light, 3));
  } else {
    const x = randomInt(random, 380, 500);
    const y = randomInt(random, 630, 710);
    const deer = random() > 0.5;
    shapes.push(ellipse(x, 930, 230, 32, p.dark, 'opacity=".25"'), ellipse(x, y, 190, 100, deer ? p.secondary : p.dark));
    shapes.push(path(`M${x + 120} ${y - 40}Q${x + 180} ${y - 220} ${x + 130} ${y - 300}L${x + 220} ${y - 320}Q${x + 260} ${y - 160} ${x + 200} ${y + 20}Z`, deer ? p.secondary : p.dark));
    shapes.push(ellipse(x + 185, y - 315, 85, 48, deer ? p.secondary : p.dark, 'transform="rotate(-18 685 395)"'));
    for (let leg = 0; leg < 4; leg += 1) shapes.push(line(x - 120 + leg * 80, y + 55, x - 140 + leg * 90, 940, p.dark, 20, 'stroke-linecap="round"'));
    shapes.push(path(`M${x - 175} ${y - 35}q-100-80-70-160`, 'none', `stroke="${p.dark}" stroke-width="18" stroke-linecap="round"`), circle(x + 215, y - 330, 7, p.light));
    if (deer) {
      shapes.push(path(`M${x + 155} ${y - 350}l-35-120m35 70 45-70m-45 70-50-45M${x + 205} ${y - 350}l35-120m-35 70-45-70m45 70 50-45`, 'none', `stroke="${p.dark}" stroke-width="8" stroke-linecap="round"`));
      for (let spot = 0; spot < 12; spot += 1) shapes.push(circle(x + randomInt(random, -140, 140), y + randomInt(random, -65, 55), 7, p.light, 'opacity=".55"'));
    }
  }
  return shapes.join('');
}

function abstract(context: SceneContext): string {
  const { palette: p, random, artwork, style } = context;
  const shapes = [background(context, pick(random, [p.light, p.background, p.dark]))];
  const variant = /minimalismo/i.test(artwork.movement) ? 3 : randomInt(random, 0, 3);
  if (variant === 0) {
    for (let index = 0; index < 6; index += 1) shapes.push(rect(randomInt(random, -80, 650), randomInt(random, -60, 850), randomInt(random, 180, 420), randomInt(random, 160, 430), pick(random, [p.accent, p.secondary, p.mid, p.dark, p.light]), `opacity="${n(0.55 + random() * 0.4)}" transform="rotate(${randomInt(random, -12, 12)} 450 525)" filter="${style.rough ? 'url(#rough)' : 'url(#soft)'}"`));
  } else if (variant === 1) {
    const cell = randomInt(random, 110, 180);
    for (let row = 0; row < Math.ceil(H / cell); row += 1) {
      for (let column = 0; column < Math.ceil(W / cell); column += 1) {
        if (random() > 0.35) {
          const x = column * cell;
          const y = row * cell;
          const color = pick(random, [p.accent, p.secondary, p.mid, p.dark, p.light]);
          if (random() > 0.5) shapes.push(rect(x + 5, y + 5, cell - 10, cell - 10, color));
          else shapes.push(circle(x + cell / 2, y + cell / 2, cell * 0.42, color));
        }
      }
    }
    shapes.push(line(0, randomInt(random, 200, 850), 900, randomInt(random, 200, 850), p.dark, randomInt(random, 8, 24)));
  } else if (variant === 2) {
    for (let index = 0; index < Math.round(24 * style.detail); index += 1) {
      const x = randomInt(random, -100, 850);
      const y = randomInt(random, -50, 1000);
      shapes.push(path(`M${x} ${y}C${x + randomInt(random, -250, 250)} ${y + randomInt(random, -250, 250)} ${x + randomInt(random, -200, 300)} ${y + randomInt(random, -200, 300)} ${x + randomInt(random, 100, 400)} ${y + randomInt(random, -150, 150)}`, 'none', `stroke="${pick(random, [p.accent, p.secondary, p.light, p.dark, p.mid])}" stroke-width="${randomInt(random, 5, 38)}" stroke-linecap="round" opacity="${n(0.35 + random() * 0.55)}"`));
    }
  } else {
    shapes.push(rect(110, 130, 680, 790, p.light, 'opacity=".72"'));
    shapes.push(rect(randomInt(random, 170, 300), randomInt(random, 240, 400), randomInt(random, 180, 300), randomInt(random, 260, 430), p.accent));
    shapes.push(circle(randomInt(random, 550, 700), randomInt(random, 550, 750), randomInt(random, 55, 120), p.dark));
    shapes.push(line(160, 850, 740, 850, p.dark, 3));
  }
  return shapes.join('');
}

function wrapText(value: string, maximum: number): string[] {
  const lines: string[] = [];
  let current = '';
  value.split(/\s+/).forEach((word) => {
    if (`${current} ${word}`.trim().length > maximum && current) { lines.push(current); current = word; }
    else current = `${current} ${word}`.trim();
  });
  if (current) lines.push(current);
  return lines;
}

function conceptual(context: SceneContext): string {
  const { palette: p, random, artwork } = context;
  const shapes = [background(context, p.light)];
  const variant = randomInt(random, 0, 3);
  if (variant === 0) {
    shapes.push(rect(65, 65, 770, 920, 'none', `stroke="${p.dark}" stroke-width="3"`));
    shapes.push(text(110, 140, 'ISTRUZIONI PER L’OSSERVATORE', 24, p.dark, 'letter-spacing="4"'));
    const instructions = `${artwork.title}. ${artwork.themes.join('; ')}. Ripetere il gesto fino a quando la stanza cambia.`;
    wrapText(instructions, 42).slice(0, 9).forEach((value, index) => shapes.push(text(110, 230 + index * 55, value, 25, p.dark, 'font-family="Georgia, serif"')));
    shapes.push(line(110, 790, 790, 790, p.dark, 2), text(110, 850, `${artwork.year} · ${artwork.technique}`, 18, p.mid), rect(650, 830, 120, 70, 'none', `stroke="${p.accent}" stroke-width="4" transform="rotate(-8 710 865)"`));
  } else if (variant === 1) {
    shapes.push(text(70, 105, 'ARCHIVIO / DOCUMENTI / TRACCE', 25, p.dark, 'letter-spacing="3"'));
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 3; column += 1) {
        const x = 70 + column * 260;
        const y = 160 + row * 205;
        shapes.push(rect(x, y, 225, 165, p.background, `stroke="${p.dark}" stroke-width="2" transform="rotate(${randomInt(random, -3, 3)} ${x + 112} ${y + 82})"`));
        shapes.push(rect(x + 18, y + 20, 70, 75, pick(random, [p.mid, p.accent, p.secondary]), 'opacity=".65"'));
        shapes.push(text(x + 18, y + 125, `${artwork.year + row + column}`, 17, p.dark), text(x + 95, y + 125, artwork.themes[(row + column) % artwork.themes.length]?.slice(0, 15) ?? 'TRACCIA', 13, p.dark));
      }
    }
  } else if (variant === 2) {
    shapes.push(rect(0, 780, W, 270, p.background));
    shapes.push(ellipse(450, 880, 220, 35, p.dark, 'opacity=".2"'));
    shapes.push(rect(330, 480, 240, 45, p.accent, 'filter="url(#shadow)"'), rect(350, 270, 35, 220, p.accent), rect(515, 270, 35, 220, p.accent), rect(350, 270, 200, 35, p.accent), line(355, 525, 320, 820, p.dark, 18), line(545, 525, 580, 820, p.dark, 18));
    shapes.push(path('M180 420H300M600 420h120M450 180v70', 'none', `stroke="${p.dark}" stroke-width="3" stroke-dasharray="8 8"`), polygon([[300, 420], [275, 405], [275, 435]], p.dark), polygon([[720, 420], [695, 405], [695, 435]], p.dark));
    shapes.push(text(90, 400, 'OGGETTO', 20, p.dark, 'letter-spacing="3"'), text(635, 400, 'ASSENZA', 20, p.dark, 'letter-spacing="3"'), text(375, 160, 'GESTO', 20, p.dark, 'letter-spacing="3"'));
    wrapText(artwork.title, 34).forEach((value, index) => shapes.push(text(450, 920 + index * 35, value, 24, p.dark, 'text-anchor="middle" font-family="Georgia, serif"')));
  } else {
    for (let panel = 0; panel < 3; panel += 1) {
      const x = 55 + panel * 275;
      shapes.push(rect(x, 150, 240, 650, p.background, `stroke="${p.dark}" stroke-width="3"`));
      shapes.push(drawSmallFigure(context, x + 120, 700, 0.65, panel, pick(random, [p.accent, p.dark, p.mid])));
      shapes.push(text(x + 20, 200, `0${panel + 1} / ${artwork.year}`, 18, p.dark), text(x + 20, 760, pick(random, ['PRIMA', 'DURANTE', 'DOPO']), 16, p.dark, 'letter-spacing="3"'));
    }
    wrapText(artwork.title, 48).forEach((value, index) => shapes.push(text(450, 880 + index * 42, value, 27, p.dark, 'text-anchor="middle" font-family="Georgia, serif"')));
  }
  return shapes.join('');
}

function generative(context: SceneContext): string {
  const { palette: p, random, artwork } = context;
  const shapes = [background(context, p.dark), rect(0, 0, W, H, 'url(#grid)')];
  const variant = randomInt(random, 0, 3);
  const colors = [p.accent, p.secondary, p.mid, p.light, '#65d6c4', '#8d7cf6'];
  if (variant === 0) {
    const cell = 60;
    for (let row = 0; row < 17; row += 1) {
      for (let column = 0; column < 15; column += 1) {
        const distance = Math.hypot(column - 7, row - 8);
        const color = colors[(row + column + Math.floor(distance)) % colors.length];
        shapes.push(rect(column * cell + 4, row * cell + 4, cell - 8, cell - 8, color, `opacity="${n(0.18 + Math.min(0.8, distance / 12))}" rx="${randomInt(random, 0, 18)}"`));
      }
    }
  } else if (variant === 1) {
    for (let index = 0; index < 34; index += 1) {
      let x = randomInt(random, -100, 900);
      let y = randomInt(random, -100, 1000);
      let d = `M${x} ${y}`;
      for (let step = 0; step < 9; step += 1) {
        x += randomInt(random, -65, 65) + 35;
        y += randomInt(random, -65, 65);
        d += `L${x} ${y}`;
      }
      shapes.push(path(d, 'none', `stroke="${pick(random, colors)}" stroke-width="${randomInt(random, 2, 7)}" opacity=".7" filter="url(#glow)"`));
    }
  } else if (variant === 2) {
    for (let index = 0; index < 42; index += 1) {
      const radius = 30 + index * 10;
      shapes.push(circle(450 + Math.sin(index * 0.7) * 130, 525 + Math.cos(index * 0.45) * 100, radius, 'none', `stroke="${colors[index % colors.length]}" stroke-width="${2 + (index % 5)}" opacity="${n(0.25 + (index % 7) / 10)}"`));
    }
    shapes.push(circle(450, 525, 65, p.light, 'filter="url(#glow)"'));
  } else {
    for (let index = 0; index < 55; index += 1) {
      const y = index * 20;
      let d = `M0 ${y}`;
      for (let x = 0; x <= 900; x += 30) d += `L${x} ${n(y + Math.sin(x * 0.018 + index * 0.35) * (35 + index % 9 * 8))}`;
      shapes.push(path(d, 'none', `stroke="${colors[index % colors.length]}" stroke-width="2.5" opacity=".65"`));
    }
  }
  shapes.push(text(45, 70, `SISTEMA / ${artwork.imageSeed.toString(16).toUpperCase().slice(0, 8)}`, 18, p.light, 'letter-spacing="4" opacity=".75"'), text(45, 1000, artwork.themes.join(' · ').toUpperCase(), 15, p.light, 'letter-spacing="2" opacity=".65"'));
  return shapes.join('');
}

function sculpture(context: SceneContext): string {
  const { palette: p, random, artwork } = context;
  const shapes = [background(context, p.background)];
  shapes.push(rect(0, 730, W, 320, p.ground), line(0, 730, 900, 730, p.dark, 4, 'opacity=".35"'));
  shapes.push(polygon([[330, 0], [570, 0], [720, 850], [180, 850]], p.light, 'opacity=".17"'));
  shapes.push(ellipse(450, 920, 260, 48, p.dark, 'opacity=".28" filter="url(#soft)"'));
  shapes.push(rect(275, 745, 350, 175, p.light, 'filter="url(#shadow)"'), ellipse(450, 745, 175, 35, p.light), ellipse(450, 920, 175, 30, p.mid, 'opacity=".45"'));
  const variant = randomInt(random, 0, 4);
  if (variant === 0) {
    shapes.push(path('M450 710C250 650 300 520 410 500C250 390 340 220 450 260C560 220 650 390 490 500C600 520 650 650 450 710Z', 'url(#metal)', 'filter="url(#shadow)"'));
    shapes.push(ellipse(405, 360, 45, 100, p.light, 'opacity=".25" transform="rotate(25 405 360)"'));
  } else if (variant === 1) {
    shapes.push(circle(450, 270, 75, 'url(#metal)'), path('M380 355Q450 320 520 355L570 570Q520 690 450 710Q380 690 330 570Z', 'url(#metal)', 'filter="url(#shadow)"'), path('M385 380Q280 420 250 600M515 380Q620 420 650 600', 'none', `stroke="url(#metal)" stroke-width="55" stroke-linecap="round"`));
    shapes.push(path('M410 380Q450 450 490 380M450 450v190', 'none', `stroke="${p.dark}" stroke-width="5" opacity=".35"`));
  } else if (variant === 2) {
    shapes.push(path('M350 700Q300 560 380 480L400 350Q450 300 500 350L520 480Q600 560 550 700Q450 760 350 700Z', 'url(#glass)', `stroke="${p.dark}" stroke-width="5" filter="url(#shadow)"`));
    shapes.push(ellipse(450, 350, 52, 18, p.dark), path('M385 480Q250 420 280 600Q300 680 355 620M515 480Q650 420 620 600Q600 680 545 620', 'none', `stroke="url(#metal)" stroke-width="24"`));
    shapes.push(path('M390 420Q350 560 400 680', 'none', `stroke="${p.light}" stroke-width="12" opacity=".45"`));
  } else if (variant === 3) {
    shapes.push(line(450, 180, 450, 710, p.dark, 5));
    for (let index = 0; index < 5; index += 1) {
      const y = 250 + index * 95;
      const width = 280 - index * 30;
      shapes.push(line(450 - width / 2, y, 450 + width / 2, y + randomInt(random, -25, 25), p.dark, 6), line(450 - width / 2, y, 450 - width / 2, y + 65, p.dark, 3), line(450 + width / 2, y, 450 + width / 2, y + 65, p.dark, 3));
      shapes.push(circle(450 - width / 2, y + 85, 35 + index * 4, pick(random, [p.accent, p.secondary, p.mid]), 'filter="url(#shadow)"'), ellipse(450 + width / 2, y + 85, 45, 25, pick(random, [p.accent, p.secondary, p.light]), 'filter="url(#shadow)"'));
    }
  } else {
    shapes.push(group([rect(330, 300, 240, 240, 'none', `stroke="url(#metal)" stroke-width="18"`), rect(390, 420, 240, 240, 'none', `stroke="url(#metal)" stroke-width="18"`), line(330, 300, 390, 420, p.mid, 14), line(570, 300, 630, 420, p.mid, 14), line(330, 540, 390, 660, p.mid, 14), line(570, 540, 630, 660, p.mid, 14)].join(''), 'filter="url(#shadow)" transform="rotate(-12 450 500)"'));
    shapes.push(circle(450, 510, 65, p.accent, 'opacity=".75" filter="url(#glow)"'));
  }
  shapes.push(text(450, 855, artwork.title.slice(0, 34), 17, p.dark, 'text-anchor="middle" font-family="Georgia, serif"'), text(450, 885, `${artwork.artistName} · ${artwork.year}`, 13, p.mid, 'text-anchor="middle"'));
  return shapes.join('');
}

export const SCENE_RENDERERS: Record<ArtworkScene, (context: SceneContext) => string> = {
  ritratto: portrait,
  figura: figure,
  paesaggio: landscape,
  citta: city,
  interno: interior,
  'natura-morta': stillLife,
  animale: animal,
  astratto: abstract,
  concettuale: conceptual,
  generativo: generative,
  scultura: sculpture,
  fotografia: conceptual,
  design: stillLife,
  documento: conceptual,
};
