/** País das regiões brasileiras (as únicas com estados). A numeração das regiões recomeça em cada país. */
export const BRAZIL = 'Brasil';

/** Rótulo da região: "2ª Região"; fora do Brasil, "1ª Região · EUA". */
export const regionLabel = (n: number, country: string = BRAZIL) => (country === BRAZIL ? `${n}ª Região` : `${n}ª Região · ${country}`);

/** Ordem das regiões nas listas: as do Brasil primeiro, depois os outros países, cada um pela numeração. */
export function compareRegions(a: { country: string; number: number }, b: { country: string; number: number }) {
  return (
    Number(a.country !== BRAZIL) - Number(b.country !== BRAZIL) || a.country.localeCompare(b.country, 'pt-BR') || a.number - b.number
  );
}

/** "brasil" → "Brasil"; outros países como foram escritos (sem espaços nas pontas). */
export const normalizeCountry = (v: string) => (v.trim().toLowerCase() === BRAZIL.toLowerCase() ? BRAZIL : v.trim());
