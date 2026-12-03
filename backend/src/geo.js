export function validCoordinates(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function pointWkt(lat, lng) {
  return `POINT(${lng} ${lat})`;
}

export function searchBoundsWkt(lat, lng, radiusKm) {
  const latDelta = radiusKm / 110.574;
  const minLat = Math.max(-90, lat - latDelta);
  const maxLat = Math.min(90, lat + latDelta);
  const extremeLatitude = Math.max(Math.abs(minLat), Math.abs(maxLat));
  const cosLat = Math.cos((extremeLatitude * Math.PI) / 180);
  if (Math.abs(cosLat) < 0.01) return null;

  const lngDelta = Math.min(180, (radiusKm * 1.01) / (111.32 * Math.abs(cosLat)));
  const minLng = lng - lngDelta;
  const maxLng = lng + lngDelta;

  if (minLng < -180 || maxLng > 180) return null;

  return `POLYGON((${minLng} ${minLat}, ${maxLng} ${minLat}, ${maxLng} ${maxLat}, ${minLng} ${maxLat}, ${minLng} ${minLat}))`;
}
