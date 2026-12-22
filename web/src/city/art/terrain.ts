import type { Harbor } from '../harbor.ts';
import { bridge, CROSSINGS } from './bridges.ts';
import {
  block,
  box,
  line,
  oval,
  poly,
  random,
  reseed,
  SAND,
  shifted,
  sprite,
  WHITE,
} from './canvas.ts';
import { sailboat } from './details.ts';
import { island, streetGrid } from './waterfront.ts';

/** Space around the city for bridges and boats. */
const MARGIN = 40;

/** SVG markup for everything below the offices. Ferries sail between the water and
 *  the bridges, and traffic drives between the bridges and the districts. */
export function terrain(harbor: Harbor): string {
  const { city, sites, tall } = harbor;
  const { scale } = sites[0];
  const width = Math.ceil(city.width * scale + 2 * MARGIN);
  const height = Math.ceil(city.height * scale + 2 * MARGIN);

  reseed(421);
  const water = sprite(192, 128, 0, 0, waves);
  const routes = sprite(width, height, MARGIN, MARGIN, () => {
    for (const crossing of CROSSINGS) bridge(crossing, harbor);
    // The statue sits clear of the interactive districts.
    shifted(
      (tall ? city.width - 45 : 100) * scale,
      (tall ? city.channels[city.channels.length - 1] + 35 : city.height - 80) * scale,
      statue,
    );
    for (const y of city.channels)
      sailboat(Math.round(city.width * scale * 0.35), Math.round(y * scale) - 20);
  });
  const islands = sites.map((_, i) => district(harbor, i));

  return `<defs><pattern id="water" width="288" height="192" patternUnits="userSpaceOnUse"><image width="288" height="192" href="${water}"/></pattern></defs>
<rect x="-9000" y="-9000" width="18000" height="18000" fill="url(#water)"/>
<g id="ferries" pointer-events="none"></g>
<image x="-${MARGIN}" y="-${MARGIN}" width="${width}" height="${height}" href="${routes}"/>
<g id="traffic"></g>${islands.join('')}`;
}

function district({ city, sites }: Harbor, i: number) {
  const plan = city.plans[i];
  const { x, y, scale } = sites[i];
  const height = plan.top + plan.end;
  reseed(982 + i);
  const image = sprite(plan.width, height, plan.half, plan.top, () => {
    if (plan.lots.length) streetGrid(i, plan);
    else island(i);
  });
  return (
    `<g class="island" data-site="${i}" transform="translate(${x} ${y}) scale(${scale})">` +
    `<image x="${-plan.half}" y="${-plan.top}" width="${plan.width}" height="${height}" href="${image}"/></g>`
  );
}

/** A tile of open water. */
function waves() {
  box(0, 0, 192, 128, '#1368a5');
  const tones = ['#176eb1', '#0b609d', '#1875b4', '#1262a0'];
  for (let j = 0; j < 420; j++) {
    const x = random(192);
    const y = random(128);
    const w = random(7) + 1;
    box(x, y, w, 1, tones[random(4)]);
    if (j % 13 === 0) {
      box(x, y, w, 1, '#3593c7');
      box(x + 3, y + 2, 3, 1, '#0a5597');
    }
  }
}

function statue() {
  oval(0, 0, 51, 14, '#66dbdd');
  oval(0, -4, 47, 13, '#759c3d');
  block(0, 3, 27, 26, 8, '#b9865d', '#80544b', SAND);
  block(0, -12, 15, 14, 22, '#e6af72', '#956247', SAND);
  block(0, -33, 18, 18, 5, SAND, '#9c7155', WHITE);

  const green = '#338d7e';
  const pale = '#91e5b4';
  poly(
    [
      [-13, -45],
      [-7, -85],
      [7, -86],
      [15, -46],
      [0, -40],
    ],
    green,
  );
  poly(
    [
      [-13, -45],
      [-7, -85],
      [4, -74],
      [-4, -45],
    ],
    pale,
  );
  for (let j = 0; j < 4; j++) line(-9 + j * 6, -45, 2, -71, '#166561');
  oval(0, -91, 6, 8, green);
  oval(-2, -92, 4, 6, pale);
  for (let j = -3; j <= 3; j++) line(0, -94, j * 5, -110 + Math.abs(j) * 4, green);
  for (let k = 0; k < 6; k++) line(-7 + k, -78, -19 + k, -107, k < 3 ? pale : green);
  box(-21, -111, 9, 5, green);
  oval(-17, -116, 4, 6, '#ffad00');
  oval(-18, -117, 2, 4, '#fffd95');
  box(7, -83, 9, 14, '#18635a');
  box(8, -82, 7, 11, pale);
}
