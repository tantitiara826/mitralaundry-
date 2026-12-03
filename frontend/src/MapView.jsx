import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';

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

function MapRecenter({ center }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng], map.getZoom());
  }, [center.lat, center.lng, map]);
  return null;
}

export default function MapView({ center, laundries, onChoose }) {
  const mapCenter = useMemo(() => center || { lat: -6.2, lng: 106.845 }, [center]);
  return (
    <div className="map-frame">
      <MapContainer center={[mapCenter.lat, mapCenter.lng]} zoom={13} scrollWheelZoom>
        <MapRecenter center={mapCenter} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {onChoose && <MapPicker onChoose={onChoose} />}
        {center && (
          <Marker position={[center.lat, center.lng]} icon={originIcon}>
            <Popup>Lokasi pencarian</Popup>
          </Marker>
        )}
        {laundries.map((laundry) => (
          <Marker key={laundry.id_laundry} position={[Number(laundry.lat), Number(laundry.lng)]} icon={icon}>
            <Popup>
              <strong>{laundry.nama_laundry}</strong>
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
