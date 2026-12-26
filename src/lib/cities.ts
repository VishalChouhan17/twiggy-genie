export const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  "new delhi": { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

export const SUPPORTED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export const COMMON_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;

export function getCityCoordinates(city: string) {
  return (
    CITY_COORDINATES[city.trim().toLowerCase()] ?? {
      lat: 12.9716,
      lng: 77.5946,
    }
  );
}

export function normalizeCityName(city: string) {
  const lower = city.trim().toLowerCase();
  if (lower === "bangalore") return "Bengaluru";
  if (lower === "new delhi") return "Delhi";
  const match = SUPPORTED_CITIES.find(
    (item) => item.toLowerCase() === lower,
  );
  return match ?? city.trim();
}

export function normalizeAllergens(allergens: string[]) {
  return [
    ...new Set(
      allergens
        .map((item) => item.trim().toLowerCase())
        .filter((item) => item.length > 0),
    ),
  ];
}
