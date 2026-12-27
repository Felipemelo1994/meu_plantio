import * as Location from 'expo-location';
import { fold } from './ibge';

export interface Coords {
  latitude: number;
  longitude: number;
}

/** Endereço em duas linhas: rua e número em cima; bairro, cidade e estado embaixo. */
export interface Place {
  title: string;
  subtitle: string;
}

/** Lugar achado pela busca: o endereço e onde ele fica. */
export type FoundPlace = Place & Coords;

function toPlace(a: Location.LocationGeocodedAddress | undefined): Place | null {
  if (!a) return null;
  const street = [a.street, a.streetNumber].filter(Boolean).join(', ');
  const title = street || a.name || a.district || a.city || 'Local sem nome';
  const subtitle = [a.district !== title ? a.district : null, a.city ?? a.subregion, a.region].filter(Boolean).join(' · ');
  return { title, subtitle };
}

/** Endereço de um ponto (geocodificação do sistema); nulo sem internet ou sem endereço ali. */
export async function reverse(c: Coords): Promise<Place | null> {
  try {
    const [a] = await Location.reverseGeocodeAsync(c);
    return toPlace(a);
  } catch {
    return null;
  }
}

/**
 * Busca um endereço ou lugar pelo texto (até 4 resultados, cada um com o endereço completo). Com `near` (ex.:
 * "Manaus, Amazonas"), procura primeiro ali, se o texto ainda não fala da cidade; sem resultado ali, procura em
 * qualquer lugar.
 */
export async function searchPlaces(query: string, near?: string): Promise<FoundPlace[]> {
  const q = query.trim();
  const geocode = async (text: string) => {
    try {
      return (await Location.geocodeAsync(text)).slice(0, 4);
    } catch {
      return [];
    }
  };
  const city = near?.split(',')[0]?.trim();
  let found = near && city && !fold(q).includes(fold(city)) ? await geocode(`${q}, ${near}`) : [];
  if (!found.length) found = await geocode(q);
  return Promise.all(
    found.map(async (f) => {
      const c = { latitude: f.latitude, longitude: f.longitude };
      const p = (await reverse(c)) ?? { title: q, subtitle: `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}` };
      return { ...p, ...c };
    }),
  );
}
