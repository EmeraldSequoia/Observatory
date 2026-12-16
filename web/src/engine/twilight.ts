import { civil, civilInstant } from "./civil";
import { Body, Observer, SearchAltitude } from "astronomy-engine";

/** Solar centre crossing -18 degrees on the local civil date. Either may be absent. */
export interface Twilight {
  readonly dawn: number | null;
  readonly dusk: number | null;
}

export function twilight(t: number, lat: number, lon: number): Twilight {
  const { year, month, day } = civil(t);
  const start = new Date(civilInstant(year, month, day));
  const end = civilInstant(year, month, day + 1);
  const station = new Observer(lat, lon, 0);
  const crossing = (direction: 1 | -1): number | null => {
    const at = SearchAltitude(Body.Sun, station, direction, start, 2, -18)?.date.getTime();
    return at !== undefined && at < end ? at : null;
  };
  return { dawn: crossing(1), dusk: crossing(-1) };
}
