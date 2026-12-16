import { Body, Observer, SearchAltitude } from "astronomy-engine";

/** Solar centre crossing -18 degrees on the local civil date. Either may be absent. */
export interface Twilight {
  readonly dawn: number | null;
  readonly dusk: number | null;
}

export function twilight(t: number, lat: number, lon: number): Twilight {
  const start = new Date(t);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  end.setHours(0, 0, 0, 0);
  const station = new Observer(lat, lon, 0);
  const crossing = (direction: 1 | -1): number | null => {
    const at = SearchAltitude(Body.Sun, station, direction, start, 2, -18)?.date.getTime();
    return at !== undefined && at < end.getTime() ? at : null;
  };
  return { dawn: crossing(1), dusk: crossing(-1) };
}
