export type Coordinates = {
  lat: number;
  lng: number;
};

function toRadians(value: number) {
  return (value * Math.PI) / 180;
}

export function haversineDistanceKm(
  from: Coordinates,
  to: Coordinates,
): number {
  const earthRadiusKm = 6_371;
  const latDelta = toRadians(to.lat - from.lat);
  const lngDelta = toRadians(to.lng - from.lng);
  const a =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(lngDelta / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function calculateTravelMinutes(
  distanceKm: number,
  averageSpeedKmH = 30,
) {
  return Math.ceil((distanceKm / averageSpeedKmH) * 60);
}

export function calculateEtaMinutes(
  prepMinutes: number,
  restaurant: Coordinates,
  user: Coordinates,
) {
  const distanceKm = haversineDistanceKm(restaurant, user);
  return prepMinutes + calculateTravelMinutes(distanceKm);
}
