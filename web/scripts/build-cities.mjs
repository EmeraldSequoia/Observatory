#!/usr/bin/env node
/**
 * Build web/public/cities/cities.json, the city list the app ships (DEC-060).
 *
 *   node web/scripts/build-cities.mjs <path to Emerald's src/cities-data.js>
 *
 * Source: GeoNames `cities1000` (CC BY 4.0, https://www.geonames.org/), as
 * already compiled into Emerald Observatory's `src/cities-data.js` (MIT,
 * https://github.com/EmeraldSequoia/chronometer-web). Nothing is downloaded:
 * the input is a file already on disk, read once, and only the columns Day4
 * needs are kept — name, ASCII search form, region, country, position (to
 * 0.01°, about 1 km) and IANA zone — for cities of at least MIN_POPULATION people.
 *
 * The input is executed (it is a script that assigns `window.ChronometerCities`),
 * in a fresh VM context with only a stub `window`. node:vm is NOT a security
 * sandbox, so the input is pinned: only the exact bytes named by SOURCE_SHA256
 * are ever run, and anything else is refused before it is. Take the file
 * straight from git so a checkout cannot rewrite its line endings:
 *
 *   git -C chronometer-web show <SOURCE_COMMIT>:src/cities-data.js > cities-data.js
 *
 * To trust a newer upstream file, change the pin in its own commit. It is a
 * dev-time script; nothing ships it.
 *
 * The output is data, not code: JSON the app fetches from its own origin and
 * validates before use (web/src/app/citydata.ts owns the format and says what
 * each field is). One city per line, so a regenerated list diffs by city.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const MIN_POPULATION = 50_000;
/** chronometer-web commit and the SHA-256 of its src/cities-data.js blob. */
const SOURCE_COMMIT = "91fc670cb682c6fa01508ea04fcd7bc53cc07b40";
const SOURCE_SHA256 = "d8a92881d68660db10870fb60018cf48faa380c78d026ab1e5e40b029fd26eec";
/** Must match FORMAT in web/src/app/citydata.ts. */
const FORMAT = 1;
const LINE_WIDTH = 110;

const input = process.argv[2];
if (input === undefined) {
  console.error("usage: node web/scripts/build-cities.mjs <emerald src/cities-data.js>");
  process.exit(1);
}
const inputBytes = readFileSync(input);
const inputSha = createHash("sha256").update(inputBytes).digest("hex");
if (inputSha !== SOURCE_SHA256) {
  console.error(`refusing to run ${input}: SHA-256 ${inputSha} is not the pinned ${SOURCE_SHA256}`);
  console.error(`(chronometer-web ${SOURCE_COMMIT}; take the file with git show, not from a checkout)`);
  process.exit(1);
}
const source = inputBytes.toString("utf8");
const generated = /Generated: (\S+)/.exec(source)?.[1] ?? "unknown";
const ctx = { window: {} };
vm.runInNewContext(source, ctx, { timeout: 30_000 });
const d = ctx.window.ChronometerCities;
if (d === undefined || d.v !== 2) throw new Error("not a v2 ChronometerCities file");

const bytes = (b64) => {
  const buf = Buffer.from(b64, "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
};
const lat = new Int32Array(bytes(d.cLat));
const lon = new Int32Array(bytes(d.cLon));
const pop = new Uint32Array(bytes(d.cPop));
const tz = new Uint16Array(bytes(d.cTz));
const cc = new Uint16Array(bytes(d.cCc));
const ad1 = new Uint16Array(bytes(d.cAd1));
const names = d.names.split("\n");
const ascii = d.ascii.split("\n");

/** The app's own fold (web/src/app/cities.ts): accents off, lower case. */
const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** A field must survive the `|` separator and carry no control character. */
const field = (text, what) => {
  if (/[|\u0000-\u001f\u007f]/.test(text)) throw new Error(`${what} cannot be written: ${JSON.stringify(text)}`);
  return text;
};

const zones = [];
const countries = [];
const areas = [];
const index = (list, value) => {
  let i = list.indexOf(value);
  if (i < 0) {
    i = list.length;
    list.push(value);
  }
  return i;
};

const cities = [];
for (let i = 0; i < d.N; i++) {
  if (pop[i] < MIN_POPULATION) continue;
  const name = names[i];
  const zone = d.TZ[tz[i]];
  // A row the source itself left without a name or a zone cannot be placed.
  if (!name || !zone) continue;
  // The ASCII form is kept only when folding the name does not already give it.
  const folded = ascii[i] === name.toLowerCase() || ascii[i] === fold(name) ? "" : ascii[i];
  const area = [
    field(d.AD[ad1[i]] ?? "", "region"),
    index(countries, d.CC[cc[i]] ?? ""),
    index(zones, zone),
  ].join("|");
  cities.push([
    field(name, "name"),
    field(folded, "ascii form"),
    index(areas, area),
    Math.round(lat[i] / 10),
    Math.round(lon[i] / 10),
  ].join("|"));
}

/** A JSON array of strings, wrapped to LINE_WIDTH. */
const wrapped = (list) => {
  const lines = [];
  let line = "";
  for (const [i, value] of list.entries()) {
    const item = JSON.stringify(value) + (i < list.length - 1 ? "," : "");
    if (line !== "" && line.length + item.length > LINE_WIDTH) {
      lines.push(line);
      line = "";
    }
    line += item;
  }
  if (line !== "") lines.push(line);
  return `[\n${lines.join("\n")}\n]`;
};
/** A JSON array of strings, one to a line. */
const listed = (list) => `[\n${list.map((value) => JSON.stringify(value)).join(",\n")}\n]`;

const note = `GeoNames cities1000, (c) GeoNames, CC BY 4.0 (https://www.geonames.org/), via Emerald Observatory ` +
  `src/cities-data.js (MIT; generated ${generated}); cities of ${MIN_POPULATION.toLocaleString("en-US")} people ` +
  `or more, most populous first. Built by web/scripts/build-cities.mjs - do not edit.`;
const out = `{
"format": ${FORMAT},
"source": ${JSON.stringify(note)},
"zones": ${wrapped(zones)},
"countries": ${wrapped(countries)},
"areas": ${wrapped(areas)},
"cities": ${listed(cities)}
}
`;
JSON.parse(out);

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, "..", "public", "cities", "cities.json");
writeFileSync(target, out);
const outSha = createHash("sha256").update(out).digest("hex");
console.log(`${cities.length} cities, ${areas.length} areas, ${zones.length} zones, ` +
  `${Buffer.byteLength(out)} bytes -> ${target}`);
console.log(`SHA-256 ${outSha} (record it in web/public/cities/ATTRIBUTION.md and web/public/ATTRIBUTION.md)`);
