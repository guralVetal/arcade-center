import { WEATHER_ICON_URL, type WeatherIconName } from "../../../assets/weather/index.js";
import { pickWeatherIcon, type PickIconInput } from "../../../lib/weather-icon.js";

interface Props extends PickIconInput {
  /** Pixel size for both width and height. */
  size: number;
  alt?: string;
  className?: string;
}

export const WeatherIcon = ({ size, alt = "", className, ...input }: Props) => {
  const name: WeatherIconName = pickWeatherIcon(input);
  return (
    <img
      className={className}
      src={WEATHER_ICON_URL[name]}
      width={size}
      height={size}
      alt={alt}
      draggable={false}
    />
  );
};
