import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';

const DEFAULT_CENTER = { lat: -2.1316, lng: 106.1169 };
const MAX_RADIUS_KM = 500;

function isValidCenter(center) {
  return Number.isFinite(center?.lat) && Number.isFinite(center?.lng) &&
    center.lat >= -90 && center.lat <= 90 && center.lng >= -180 && center.lng <= 180;
}

function validRadius(radiusKm) {
  return Number.isFinite(radiusKm) && radiusKm > 0 && radiusKm <= MAX_RADIUS_KM;
}

const icon = L.divIcon({
  className: 'laundry-map-marker',
  html: '<span></span>',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

const originIcon = L.divIcon({
  className: 'origin-map-marker',
  html: '<span></span>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

function MapPicker({ onChoose }) {
  useMapEvents({
    click(event) {
      onChoose?.({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function MapRecenter({ center, radiusKm }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !isValidCenter(center) || !validRadius(radiusKm)) return;

    const latDelta = radiusKm / 110.574;
    const cosine = Math.cos((center.lat * Math.PI) / 180);
    const lngDelta = Math.min(180, radiusKm / (111.32 * Math.max(Math.abs(cosine), 0.01)));
    const bounds = [
      [Math.max(-90, center.lat - latDelta), Math.max(-180, center.lng - lngDelta)],
      [Math.min(90, center.lat + latDelta), Math.min(180, center.lng + lngDelta)],
    ];

    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
  }, [center.lat, center.lng, radiusKm, map]);
  return null;
}

export default function MapView({ center, laundries, radiusKm, onChoose }) {
  const mapCenter = useMemo(() => isValidCenter(center) ? center : DEFAULT_CENTER, [center]);
  const mapRadiusKm = validRadius(radiusKm) ? radiusKm : 10;
  const mapLaundries = Array.isArray(laundries) ? laundries.filter((laundry) =>
    laundry.lat !== null && laundry.lat !== '' && laundry.lng !== null && laundry.lng !== '' &&
    Number.isFinite(Number(laundry.lat)) && Number.isFinite(Number(laundry.lng)) &&
    Number(laundry.lat) >= -90 && Number(laundry.lat) <= 90 &&
    Number(laundry.lng) >= -180 && Number(laundry.lng) <= 180,
  ) : [];
  return (
    <div className="map-frame">
      <MapContainer center={[mapCenter.lat, mapCenter.lng]} zoom={12} scrollWheelZoom>
        <MapRecenter center={mapCenter} radiusKm={mapRadiusKm} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {onChoose && <MapPicker onChoose={onChoose} />}
        <Circle
          center={[mapCenter.lat, mapCenter.lng]}
          radius={mapRadiusKm * 1000}
          pathOptions={{ color: '#0D9488', fillColor: '#06B6D4', fillOpacity: 0.12, weight: 2 }}
        />
        {isValidCenter(center) && (
          <Marker position={[center.lat, center.lng]} icon={originIcon}>
            <Popup>Lokasi pencarian</Popup>
          </Marker>
        )}
        {mapLaundries.map((laundry) => (
          <Marker key={laundry.id_laundry} position={[Number(laundry.lat), Number(laundry.lng)]} icon={icon}>
            <Popup>
              <strong>{laundry.nama_laundry}</strong>
              <br />{laundry.status_operasional === 'tutup_sementara' ? 'Tutup sementara' : 'Buka'}
              <br />
              {laundry.jarak_km} km · radius {laundry.area_layanan} km
              <br />
              {laundry.alamat}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      {onChoose && <span className="map-hint">Pilih titik di peta untuk mengubah lokasi pencarian</span>}
    </div>
  );
}
