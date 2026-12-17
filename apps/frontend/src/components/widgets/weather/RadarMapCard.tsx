import { useEffect } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";

interface Props {
  lat: number;
  lon: number;
}

const Recenter = ({ lat, lon }: { lat: number; lon: number }) => {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lon]);
  }, [lat, lon, map]);
  return null;
};

export const RadarMapCard = ({ lat, lon }: Props) => {
  return (
    <MapContainer
      key={`${lat},${lon}`}
      center={[lat, lon]}
      zoom={8}
      scrollWheelZoom={false}
      className="weather-widget__radar-map"
    >
      <TileLayer
        attribution="&copy; OpenStreetMap"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <TileLayer
        url="/api/weather/radar-tile/precipitation_new/{z}/{x}/{y}"
        opacity={0.6}
      />
      <Recenter lat={lat} lon={lon} />
    </MapContainer>
  );
};
