import { WEATHERS, WEATHER_KINDS } from "../weather.ts";
import { choice, clock, mins, orOff, pct, put, range, times, toggle } from "./kinds.ts";

export const WORLD = {
  ...put("world", "Clock", {
    timeFlows: toggle("Time passes", true, "Off freezes the sun where it is"),
    dayLength: range("Day length", 15, 1, 60, 1, mins),
    nightLength: range("Night length", 6, 1, 60, 1, mins),
    startHour: range("New islands start at", 8, 0, 23.5, 0.5, clock),
  }),
  ...put("world", "Night sky", {
    nightLight: range("Night brightness", 1, 0.2, 2, 0.05, pct),
    moon: choice("Moon", "cycle", [["cycle", "Changes nightly"], ["full", "Full"], ["half", "Half"], ["crescent", "Crescent"], ["new", "New"]]),
    stars: range("Stars", 1, 0, 2.5, 0.1, orOff(pct)),
  }),
  ...put("world", "Weather", {
    weather: choice("Weather", "dynamic", [["dynamic", "Changes"], ...WEATHER_KINDS.map((k) => [k, WEATHERS[k].name] as const)]),
    weatherPace: range("How fast it changes", 1, 0.25, 6, 0.25, times),
    roughness: range("Chance of bad weather", 1, 0, 2, 0.1, orOff(times)),
    weatherPlay: toggle("Weather affects play", true, "Rain hides noise, fog hides you, wet roads are slippery"),
  }),
  ...put("world", "Weather detail", {
    rainfall: range("Rain and ash amount", 1, 0, 1.5, 0.05, orOff(pct)),
    wind: range("Wind strength", 1, 0, 2.5, 0.1, orOff(times)),
    haze: range("Fog and haze", 1, 0, 2.5, 0.1, orOff(times)),
    cloudCover: range("Cloud cover", 1, 0, 1.5, 0.05, orOff(pct)),
    lightning: range("Lightning", 1, 0, 3, 0.1, orOff(times)),
    puddles: range("Wet ground and puddles", 1, 0, 1.5, 0.05, orOff(pct)),
  }),
};
