export type LngLat = { lng: number; lat: number };

/** Default view before we know where anyone is: Tel Aviv. */
export const DEFAULT_CENTER: LngLat = { lng: 34.7818, lat: 32.0853 };

export function haversineMeters(a: LngLat, b: LngLat): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const usesMiles = () => /^en-(US|LR|MM)$/i.test(navigator.language);

type Units = { m: string; km: string; ft: string; mi: string };

export function formatDistance(m: number, u: Units = { m: "m", km: "km", ft: "ft", mi: "mi" }): string {
  if (usesMiles() && u.mi === "mi") {
    const mi = m / 1609.344;
    return mi < 0.1 ? `${Math.round(m * 3.28084)} ${u.ft}` : `${mi < 10 ? mi.toFixed(2) : Math.round(mi)} ${u.mi}`;
  }
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} ${u.m}`;
  return `${m < 10000 ? (m / 1000).toFixed(1) : Math.round(m / 1000)} ${u.km}`;
}

export const navLinks = ({ lat, lng }: LngLat) => ({
  waze: `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
  google: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
  apple: `https://maps.apple.com/?daddr=${lat},${lng}`,
});

/* ---------- place search via Photon (OpenStreetMap, free, no key) ---------- */

export interface Place { name: string; sub: string; lng: number; lat: number }

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
};

function describe(p: PhotonFeature["properties"]): { name: string; sub: string } {
  const street = p.street ? `${p.street}${p.housenumber ? " " + p.housenumber : ""}` : "";
  const name = p.name || street || p.city || "Dropped pin";
  const sub = [p.name && street ? street : "", p.district || p.locality, p.city, p.country]
    .filter((x, i, arr) => x && x !== name && arr.indexOf(x) === i)
    .slice(0, 3)
    .join(", ");
  return { name, sub };
}

// Photon has no Hebrew mode: "default" returns local names (Hebrew in Israel)
const lang = () => (document.documentElement.lang === "he" ? "default" : "en");

export async function searchPlaces(q: string, near?: LngLat, signal?: AbortSignal): Promise<Place[]> {
  const u = new URL("https://photon.komoot.io/api/");
  u.searchParams.set("q", q);
  u.searchParams.set("limit", "6");
  u.searchParams.set("lang", lang());
  if (near) {
    u.searchParams.set("lat", String(near.lat));
    u.searchParams.set("lon", String(near.lng));
  }
  const res = await fetch(u, { signal });
  if (!res.ok) return [];
  const json = (await res.json()) as { features: PhotonFeature[] };
  return json.features.map((f) => ({
    ...describe(f.properties),
    lng: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  }));
}

export async function reverseGeocode(at: LngLat): Promise<string> {
  try {
    const u = new URL("https://photon.komoot.io/reverse");
    u.searchParams.set("lat", String(at.lat));
    u.searchParams.set("lon", String(at.lng));
    u.searchParams.set("lang", lang());
    const res = await fetch(u);
    if (!res.ok) return "";
    const json = (await res.json()) as { features: PhotonFeature[] };
    const f = json.features[0];
    if (!f) return "";
    const p = f.properties;
    const street = p.street ? `${p.street}${p.housenumber ? " " + p.housenumber : ""}` : "";
    return p.name && street ? `${p.name}, ${street}` : p.name || street || p.city || "";
  } catch {
    return "";
  }
}

export function locateOnce(timeout = 8000): Promise<LngLat> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("no geolocation"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lng: p.coords.longitude, lat: p.coords.latitude }),
      reject,
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    );
  });
}
