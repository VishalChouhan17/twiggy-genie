export type Coordinates = {
  lat: number;
  lng: number;
};

export type EtaDetails = {
  distanceKm: number;
  travelMinutes: number;
  etaMinutes: number;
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

export function calculateEtaDetails(
  prepMinutes: number,
  restaurant: Coordinates,
  user: Coordinates,
): EtaDetails {
  const distanceKm = haversineDistanceKm(restaurant, user);
  const travelMinutes = calculateTravelMinutes(distanceKm);
  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    travelMinutes,
    etaMinutes: prepMinutes + travelMinutes,
  };
}

export function calculateEtaMinutes(
  prepMinutes: number,
  restaurant: Coordinates,
  user: Coordinates,
) {
  return calculateEtaDetails(prepMinutes, restaurant, user).etaMinutes;
}
