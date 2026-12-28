/*
 * Lugares de uma região fora do Brasil: países (sigla ISO: US, PT…) e continentes inteiros (europa, oceania…),
 * misturados à vontade ("Europa e Austrália"). Igual no site e no app.
 */
import { ALIASES, CONTINENTS, COUNTRIES, type ContinentKey, type Country } from './world';

/** Oeste, sul, leste, norte (graus). */
export type Frame = [number, number, number, number];

const continentByKey = new Map<string, (typeof CONTINENTS)[number]>(CONTINENTS.map((c) => [c.key, c]));
const countryByCode = new Map(COUNTRIES.map((c) => [c.code, c]));

export const isContinent = (place: string): place is ContinentKey => continentByKey.has(place);
export const continentName = (key: string) => continentByKey.get(key)?.name ?? key;
export const placeName = (place: string) => continentByKey.get(place)?.name ?? countryByCode.get(place)?.name ?? place;

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** Continentes primeiro (na ordem da lista), depois os países em ordem alfabética. */
export function sortPlaces(places: string[]) {
  const order = (p: string) => (isContinent(p) ? CONTINENTS.findIndex((c) => c.key === p) : CONTINENTS.length);
  return [...new Set(places)].sort((a, b) => order(a) - order(b) || placeName(a).localeCompare(placeName(b), 'pt-BR'));
}

/** "Europa e Austrália", "Espanha, Portugal e Suíça". */
export function placeNames(places: string[]) {
  const names = sortPlaces(places).map(placeName);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : (names[0] ?? '');
}

/** Os países desenhados: os dos continentes escolhidos e os escolhidos um a um. */
export function placeCountries(places: string[]): Country[] {
  const set = new Set(places);
  return COUNTRIES.filter((c) => set.has(c.code) || set.has(c.continent));
}

/** O país já entra pelo continente escolhido? */
export const coveredBy = (places: string[], code: string) => {
  const c = countryByCode.get(code);
  return c && places.includes(c.continent) ? c.continent : null;
};

/** Liga ou desliga um lugar. Ligar um continente tira os países dele, que já entram com ele. */
export function togglePlace(places: string[], place: string) {
  if (places.includes(place)) return places.filter((p) => p !== place);
  if (isContinent(place)) return sortPlaces([...places.filter((p) => countryByCode.get(p)?.continent !== place), place]);
  if (coveredBy(places, place)) return places;
  return sortPlaces([...places, place]);
}

/** Países para a busca: pelo nome, por outros nomes ("Holanda", "EUA", "Genebra") ou pela sigla; sem o Brasil. */
export function searchCountries(query: string, limit = 8): Country[] {
  const q = plain(query);
  if (!q) return [];
  const rank = (c: Country) => {
    const name = plain(c.name);
    if (name.startsWith(q) || c.code.toLowerCase() === q) return 0;
    if ((ALIASES[c.code] ?? []).some((a) => plain(a).startsWith(q))) return 1;
    if (name.includes(q)) return 2;
    if ((ALIASES[c.code] ?? []).some((a) => plain(a).includes(q))) return 3;
    return -1;
  };
  return COUNTRIES.filter((c) => c.code !== 'BR')
    .map((c) => [rank(c), c] as const)
    .filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name, 'pt-BR'))
    .slice(0, limit)
    .map(([, c]) => c);
}

/** País ou continente com esse nome exato ("EUA" → US, "Europa" → europa), para já marcar ao digitar o país da região. */
export function findPlace(text: string): string | null {
  const q = plain(text);
  if (q.length < 2) return null;
  const continent = CONTINENTS.find((c) => plain(c.name) === q);
  if (continent) return continent.key;
  const country = COUNTRIES.find(
    (c) => c.code !== 'BR' && (plain(c.name) === q || c.code.toLowerCase() === q || (ALIASES[c.code] ?? []).some((a) => plain(a) === q)),
  );
  return country?.code ?? null;
}

/** O quadro que enquadra os lugares (o continente inteiro, ou a parte principal de cada país). */
export function placesFrame(places: string[]): Frame | null {
  const frames = places.map((p) => continentByKey.get(p)?.frame ?? countryByCode.get(p)?.frame).filter((f) => !!f);
  if (!frames.length) return null;
  return frames.reduce<Frame>(
    (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])],
    [...frames[0]] as Frame,
  );
}

/** Para enquadrar o mapa na região: [oeste, sul, leste, norte], ou nulo sem lugares. */
export function placesBounds(places: string[] | undefined | null): [number, number, number, number] | null {
  return places?.length ? placesFrame(places) : null;
}

const ringBoxes = new Map<string, Frame[]>();
function boxesOf(c: Country) {
  let boxes = ringBoxes.get(c.code);
  if (!boxes) {
    boxes = c.rings.map((r) => {
      const b: Frame = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of r) {
        if (x < b[0]) b[0] = x;
        if (y < b[1]) b[1] = y;
        if (x > b[2]) b[2] = x;
        if (y > b[3]) b[3] = y;
      }
      return b;
    });
    ringBoxes.set(c.code, boxes);
  }
  return boxes;
}
const fullBoxes = new Map<string, Frame>();
/** Caixa do país inteiro (com os territórios distantes). */
function fullBox(c: Country) {
  let box = fullBoxes.get(c.code);
  if (!box) {
    box = boxesOf(c).reduce<Frame>(
      (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])],
      [Infinity, Infinity, -Infinity, -Infinity],
    );
    fullBoxes.set(c.code, box);
  }
  return box;
}
const overlaps = (a: Frame, b: Frame) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** Recorta um contorno (já em pixels) no retângulo da célula (Sutherland–Hodgman). */
function clipRing(points: [number, number][], [x0, y0, x1, y1]: Frame) {
  const edges: [(p: [number, number]) => boolean, (a: [number, number], b: [number, number]) => [number, number]][] = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  let out = points;
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cross(prev, cur));
    }
    if (out.length < 3) return null;
  }
  return out;
}

/** Junta os lugares que ficam perto (Espanha e Portugal, África e Ásia); os distantes ganham um quadro cada. */
function clusterPlaces(places: string[]) {
  const frameOf = (p: string) => continentByKey.get(p)?.frame ?? countryByCode.get(p)?.frame;
  let groups = places
    .filter((p) => frameOf(p))
    .map((p) => ({ places: [p], frame: [...frameOf(p)!] as Frame }));
  const span = (f: Frame) => Math.max(f[2] - f[0], f[3] - f[1]);
  const gap = (a: Frame, b: Frame) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
  for (let merged = true; merged; ) {
    merged = false;
    outer: for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        const [a, b] = [groups[i].frame, groups[j].frame];
        if (gap(a, b) > Math.max(8, 0.35 * Math.max(span(a), span(b)))) continue;
        groups[i] = {
          places: [...groups[i].places, ...groups[j].places],
          frame: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])],
        };
        groups = groups.filter((_, k) => k !== j);
        merged = true;
        break outer;
      }
  }
  return groups.sort((a, b) => a.frame[0] - b.frame[0]);
}

export interface PlacesDrawing {
  /** Um contorno por país escolhido. */
  chosen: { code: string; d: string }[];
  /** Os outros países que aparecem nos quadros (bem claros, para situar), num contorno só. */
  context: string;
  /** Linhas entre os quadros, quando os lugares ficam longe uns dos outros (Europa e Austrália). */
  dividers: string;
}

/**
 * Desenho dos lugares num quadrado de `size` (mesma projeção dos estados: longitude corrigida pela latitude).
 * Lugares distantes ficam em quadros separados, lado a lado ou empilhados (o que deixar tudo maior).
 * Com `context`, os vizinhos aparecem bem claros e um país pequeno não ocupa o quadro todo.
 */
export function drawPlaces(places: string[], size: number, { context = false } = {}): PlacesDrawing | null {
  const chosen = placeCountries(places);
  const groups = clusterPlaces(places);
  if (!chosen.length || !groups.length) return null;
  const chosenCodes = new Set(chosen.map((c) => c.code));
  const frames = groups.map(({ frame }) => {
    let [west, south, east, north] = frame;
    if (context) {
      // Pelo menos ~14° de lado: o país aparece com os vizinhos em volta
      const grow = (a: number, b: number, min: number) => (b - a >= min ? [a, b] : [(a + b) / 2 - min / 2, (a + b) / 2 + min / 2]);
      [west, east] = grow(west, east, 14);
      [south, north] = grow(south, north, 10);
    }
    const k = Math.cos((((south + north) / 2) * Math.PI) / 180);
    return { west, south, east, north, k, w: (east - west) * k, h: north - south };
  });

  // Distribui os quadros em linhas (1 linha, 2 linhas…) e fica com a arrumação em que o menor desenho sai maior
  const n = frames.length;
  let best: { rows: number[]; score: number } = { rows: [n], score: -1 };
  for (let r = 1; r <= n; r++) {
    const rows = Array.from({ length: r }, (_, i) => Math.floor(n / r) + (i < n % r ? 1 : 0));
    let i = 0;
    let score = Infinity;
    for (const cols of rows)
      for (let c = 0; c < cols; c++, i++) score = Math.min(score, Math.min(size / cols / frames[i].w, size / r / frames[i].h));
    if (score > best.score) best = { rows, score };
  }

  const paths = new Map<string, string>();
  let contextD = '';
  let dividers = '';
  let i = 0;
  best.rows.forEach((cols, row) => {
    const ch = size / best.rows.length;
    const cw = size / cols;
    for (let c = 0; c < cols; c++, i++) {
      const { west, north, k, w, h } = frames[i];
      const cell: Frame = [c * cw, row * ch, (c + 1) * cw, (row + 1) * ch];
      const pad = Math.max(1.5, Math.min(3, Math.min(cw, ch) * 0.06));
      const s = Math.min((cw - pad * 2) / w, (ch - pad * 2) / h);
      const ox = cell[0] + (cw - w * s) / 2;
      const oy = cell[1] + (ch - h * s) / 2;
      // O que cabe na célula, em graus
      const view: Frame = [west - (ox - cell[0]) / (k * s), north - (cell[3] - oy) / s, west + (cell[2] - ox) / (k * s), north + (oy - cell[1]) / s];
      const pathOf = (country: Country) => {
        const boxes = boxesOf(country);
        let d = '';
        country.rings.forEach((ring, j) => {
          if (!overlaps(boxes[j], view)) return;
          const pts = clipRing(
            ring.map(([lon, lat]) => [ox + (lon - west) * k * s, oy + (north - lat) * s]),
            cell,
          );
          if (pts) d += pts.map(([x, y], m) => `${m ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('') + 'Z';
        });
        return d;
      };
      for (const country of COUNTRIES) {
        const isChosen = chosenCodes.has(country.code);
        if ((!isChosen && !context) || !overlaps(fullBox(country), view)) continue;
        const d = pathOf(country);
        if (!d) continue;
        if (isChosen) paths.set(country.code, (paths.get(country.code) ?? '') + d);
        else contextD += d;
      }
      if (c > 0) dividers += `M${cell[0].toFixed(1)},${(cell[1] + 2).toFixed(1)}V${(cell[3] - 2).toFixed(1)}`;
    }
    if (row > 0) dividers += `M2,${(row * ch).toFixed(1)}H${size - 2}`;
  });
  return { chosen: [...paths].map(([code, d]) => ({ code, d })), context: contextD, dividers };
}
