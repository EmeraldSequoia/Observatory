/**
 * The stylesheet half of the legibility gate (DEC-053). The browser half is
 * scripts/touch.mjs, which measures computed sizes, hit boxes and clipping at
 * 320, 360, 390, 430 and 820. This half is fast and fails by selector.
 *
 * Falsifiable by construction: a font-size under 11px anywhere in index.html,
 * a content size under 12px, an ellipsis, or the station fields' old
 * `outline:none` all fail here, each naming what it found.
 */
import { describe, expect, it } from "vitest";
import {
  CONTENT_FLOOR_PX, CONTENT_SELECTORS, FIELD_NO_ZOOM_PX, TARGET_FLOOR_PX, TARGET_PX, TEXT_FLOOR_PX,
} from "./legibility";
import { NUMERAL_FLOOR_PX } from "./dial";
import { COMPASS_PX } from "./chart";
import { SWATCH_H, SWATCH_W } from "./ringkey";

const indexHtml = import.meta.glob("../../index.html", {
  eager: true,
  query: "?raw",
  import: "default",
})["../../index.html"] as string;

/** The stylesheet only, without its comments: a comment may quote a size. */
const css = (): string => {
  const open = indexHtml.indexOf("<style>");
  const close = indexHtml.indexOf("</style>");
  return indexHtml.slice(open, close).replace(/\/\*[\s\S]*?\*\//g, "");
};

/** The smallest CSS px a `font-size` value can resolve to, or NaN when the
 * value is not in px at all (em, rem, %), which the gate does not allow: a
 * relative size is a size nobody can check against a floor. */
function minimumPx(value: string): number {
  const v = value.trim();
  const clamp = /^clamp\(\s*([\d.]+)px\s*,/.exec(v);
  if (clamp !== null) return parseFloat(clamp[1] as string);
  const px = /^([\d.]+)px$/.exec(v);
  return px === null ? NaN : parseFloat(px[1] as string);
}

/** Every `font-size` in the stylesheet with the selector it belongs to. */
function fontSizes(): { selector: string; value: string }[] {
  const out: { selector: string; value: string }[] = [];
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of css().matchAll(rule)) {
    const selector = (m[1] as string).trim().replace(/\s+/g, " ");
    for (const d of (m[2] as string).matchAll(/font-size\s*:\s*([^;]+)/g)) {
      out.push({ selector, value: (d[1] as string).trim() });
    }
  }
  return out;
}

describe("the floors themselves", () => {
  it("are the numbers DEC-053 records", () => {
    expect(TEXT_FLOOR_PX).toBe(11);
    expect(CONTENT_FLOOR_PX).toBe(12);
    expect(NUMERAL_FLOOR_PX).toBe(12);
    expect(COMPASS_PX).toBeGreaterThanOrEqual(CONTENT_FLOOR_PX);
    expect(TARGET_PX).toBe(44);
    expect(TARGET_FLOOR_PX).toBe(24);
  });
});

describe("every size in index.html (DEC-053)", () => {
  it("is in px, so the floor is checkable", () => {
    const relative = fontSizes().filter((f) => Number.isNaN(minimumPx(f.value)));
    expect(relative.map((f) => `${f.selector} → ${f.value}`)).toEqual([]);
  });

  it("is never under the text floor", () => {
    const small = fontSizes().filter((f) => minimumPx(f.value) < TEXT_FLOOR_PX);
    expect(small.map((f) => `${f.selector} → ${f.value}`)).toEqual([]);
    expect(fontSizes().length).toBeGreaterThan(40);
  });

  it("holds readouts and content to the content floor, by selector", () => {
    for (const selector of CONTENT_SELECTORS) {
      const sizes = fontSizes().filter((f) => f.selector === selector);
      expect(sizes.length, `${selector} declares no font-size`).toBeGreaterThan(0);
      for (const f of sizes) {
        expect(minimumPx(f.value), `${selector} → ${f.value}`).toBeGreaterThanOrEqual(CONTENT_FLOOR_PX);
      }
    }
  });
});

describe("nothing is cut off, and focus is visible (DEC-053)", () => {
  it("never truncates text with an ellipsis", () => {
    expect(css()).not.toMatch(/text-overflow\s*:\s*ellipsis/);
  });

  it("never removes an outline, so the page's gold focus ring reaches every control", () => {
    expect(css()).not.toMatch(/outline\s*:\s*none/);
    expect(css()).toMatch(/:focus-visible\s*\{\s*outline\s*:\s*2px solid/);
  });

  it("keeps the readouts free to wrap: no nowrap on a bay's lines", () => {
    for (const f of css().matchAll(/\.bay \.[vs]\s*\{([^}]*)\}/g)) {
      expect(f[1]).not.toMatch(/white-space\s*:\s*nowrap/);
    }
  });

  it("lets the moon's phase break at its space: no nowrap on the key or the phase (DEC-059)", () => {
    // "waxing crescent" is 108px at 12px and a 320px phone's moon bay has 96.
    const rules = [...css().matchAll(/\.bay \.k(?: \.phase)?\s*\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThanOrEqual(2);
    for (const f of rules) {
      expect(f[1]).not.toMatch(/white-space\s*:\s*nowrap/);
      expect(f[1]).not.toMatch(/flex-wrap\s*:\s*nowrap/);
    }
  });
});

describe("the ring key, its echo and its hint (DEC-055)", () => {
  /** The declarations of one rule, by selector. */
  const rule = (selector: string): string => {
    const m = new RegExp(`(?:^|[}\\s])${selector.replace(/[.[\]"=]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css());
    expect(m, `${selector} has no rule`).not.toBeNull();
    return (m as RegExpExecArray)[1] as string;
  };

  it("gives each key button the full thumb target it claims", () => {
    expect(rule(".kbtn")).toMatch(new RegExp(`min-height\\s*:\\s*${TARGET_PX}px`));
    expect(rule(".kbtn")).toMatch(new RegExp(`min-width\\s*:\\s*${TARGET_PX}px`));
  });

  it("sizes the swatch as the painter paints it", () => {
    expect(rule(".sw")).toMatch(new RegExp(`width\\s*:\\s*${SWATCH_W}px`));
    expect(rule(".sw")).toMatch(new RegExp(`height\\s*:\\s*${SWATCH_H}px`));
    expect(rule(".sw canvas")).toMatch(new RegExp(`width\\s*:\\s*${SWATCH_W}px`));
  });

  it("takes no room for an empty echo, and marks the chosen key in the sun's gold", () => {
    expect(rule(".ringecho:empty")).toMatch(/display\s*:\s*none/);
    expect(rule('.kbtn[aria-pressed="true"] .kn')).toMatch(/color\s*:\s*var\(--sunlight\)/);
  });

  it("keeps the key, the echo and the hint in the markup the shell addresses", () => {
    for (const id of ["ring-key", "ring-echo", "ring-hint"]) {
      expect(indexHtml, `#${id} is missing`).toContain(`id="${id}"`);
    }
    // The key is a group with a name, inside the ledger's header so it is
    // visible with the fold closed.
    expect(indexHtml).toMatch(/<div class="ledger-h">[\s\S]*?id="ring-key"[^>]*role="group"[^>]*aria-label="[^"]+"/);
  });
});

describe("the date and time, and the controls that set them (REQ-017, DEC-057)", () => {
  /** The declarations of one rule, by selector; the first rule that has it. */
  const rule = (selector: string): string => {
    const m = new RegExp(`(?:^|[}\\s])${selector.replace(/[.[\]"=:()]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css());
    expect(m, `${selector} has no rule`).not.toBeNull();
    return (m as RegExpExecArray)[1] as string;
  };
  /** One element's opening tag, by id. */
  const tag = (id: string): string => {
    const m = new RegExp(`<[a-z0-9]+\\b[^>]*\\bid="${id}"[^>]*>`).exec(indexHtml);
    expect(m, `#${id} is missing`).not.toBeNull();
    return (m as RegExpExecArray)[0];
  };

  it("puts the date and time above the countdown, and the event's time inside it", () => {
    const when = indexHtml.indexOf('id="when"');
    const hero = indexHtml.indexOf('class="hero"');
    expect(when).toBeGreaterThan(0);
    expect(hero).toBeGreaterThan(when);
    expect(indexHtml).toMatch(/<div class="hero">[^\n]*id="hero-k"[^\n]*id="hero-v"[^\n]*id="hero-at"/);
    // The line that used to say only the travelled date has left (DEC-026).
    expect(indexHtml).not.toContain('id="travelled"');
  });

  it("takes no room for an event time that is not there, and marks a moved clock in gold", () => {
    expect(rule(".hero i:empty")).toMatch(/display\s*:\s*none/);
    expect(rule(".when.shifted")).toMatch(/color\s*:\s*var\(--sunlight\)/);
  });

  it("gives the moon a rise line and a set line where the sun has them", () => {
    const sun = /id="rise"[\s\S]*?id="set"/.exec(indexHtml);
    const moon = /id="moon-rise"[\s\S]*?id="moon-set"/.exec(indexHtml);
    expect(sun).not.toBeNull();
    expect(moon).not.toBeNull();
    // The same two classes, in the same order: `.v` then `.s`.
    // (The sun's two also carry `jump`: they are its jumps, DEC-057 amended
    // 2026-12-04. The moon's size and ink come from `.v` and `.s` alone.)
    expect(tag("rise")).toMatch(/class="v[ "]/);
    expect(tag("moon-rise")).toContain('class="v"');
    expect(tag("set")).toMatch(/class="s[ "]/);
    expect(tag("moon-set")).toContain('class="s"');
    expect(indexHtml).not.toContain('id="moon-times"');
  });

  it("makes the entry the browser's own date-and-time field, to the second, with a label", () => {
    const input = tag("time-input");
    expect(input).toContain('type="datetime-local"');
    expect(input).toContain('step="1"');
    expect(indexHtml).toMatch(/<label for="time-input">[^<]+<\/label>/);
  });

  it("sizes the field so a phone neither zooms on it nor misses it", () => {
    const sizes = fontSizes().filter((f) => f.selector === ".timeentry input");
    expect(sizes.length).toBeGreaterThan(0);
    for (const f of sizes) expect(minimumPx(f.value), f.value).toBeGreaterThanOrEqual(FIELD_NO_ZOOM_PX);
    expect(rule(".timeentry input")).toMatch(new RegExp(`min-height\\s*:\\s*${TARGET_PX}px`));
  });

  it("opens the entry from a word that is always on the rail, and hides it until then", () => {
    const toggle = tag("time-toggle");
    expect(toggle).toContain('aria-expanded="false"');
    expect(toggle).toContain('aria-controls="time-entry"');
    expect(indexHtml).toMatch(/id="time-toggle"[^>]*>SET TIME<\/button>/);
    expect(tag("time-entry")).toMatch(/\bhidden\b/);
    // `display:flex` on the row would otherwise beat the hidden attribute.
    expect(rule(".timeentry[hidden]")).toMatch(/display\s*:\s*none/);
    // Inside the rail's own group, so a reader meets it with the steppers.
    expect(indexHtml).toMatch(/<div class="rail" role="group"[^>]*>[\s\S]*?id="time-toggle"[\s\S]*?id="time-entry"/);
  });
});

describe("the page's structure for a reader (DEC-053)", () => {
  it("has one main landmark holding the stage and the three views", () => {
    const mains = indexHtml.match(/<main[\s>]/g) ?? [];
    expect(mains.length).toBe(1);
    const inside = indexHtml.slice(indexHtml.indexOf("<main"), indexHtml.indexOf("</main>"));
    for (const id of ["stage", "view-day4", "view-constellations", "view-planets", "focus-context"]) {
      expect(inside, `#${id} is outside <main>`).toContain(`id="${id}"`);
    }
  });

  it("has exactly one h1, and it is the seal", () => {
    const h1s = indexHtml.match(/<h1[\s>]/g) ?? [];
    expect(h1s.length).toBe(1);
    expect(indexHtml).toMatch(/<h1 class="brand">\s*<img/);
  });
});

describe("the rail's controls look pressable and show a press (DEC-053, DEC-057)", () => {
  /** Every rule in the stylesheet as [selector, declarations]. */
  const rules = (): [string, string][] =>
    [...css().matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [
      (m[1] as string).trim().replace(/\s+/g, " "),
      m[2] as string,
    ]);
  /** The declarations of the first rule whose selector is exactly this one. */
  const exact = (selector: string): string => {
    const hit = rules().find(([s]) => s === selector);
    expect(hit, `${selector} has no rule`).toBeDefined();
    return (hit as [string, string])[1];
  };

  it("draws each stepper arrow as a bright glyph in a keyed chip, not a dim 14px mark", () => {
    const arrow = exact(".cell button");
    expect(arrow).toMatch(/color\s*:\s*var\(--ink-hi\)/);
    expect(arrow).toMatch(/border\s*:\s*1px solid var\(--hair\)/);
    expect(parseFloat(/font-size\s*:\s*([\d.]+)px/.exec(arrow)?.[1] ?? "0")).toBeGreaterThanOrEqual(16);
  });

  it("gives every rail control a pressed state, in colour alone", () => {
    const active = rules().filter(([s]) => s.includes(":active"));
    const selectors = active.map(([s]) => s).join(" , ");
    for (const control of [".cell button", ".jump", "#now", "#freeze", "#time-toggle"]) {
      expect(selectors, `${control} has no :active rule`).toContain(control);
    }
    // Nothing grows, shrinks or slides under a finger, with or without reduced
    // motion (DEC-055): a press changes colour and fill, and nothing else.
    for (const [s, body] of active) {
      expect(body, `${s} moves`).not.toMatch(/transform|transition|animation|translate|scale/);
    }
    expect(css()).not.toMatch(/transition\s*:/);
  });

  it("makes the sun bay's two lines its jumps, real buttons that keep the readout's words", () => {
    // DEC-057, amended 2026-12-04: the readout is the control (DEC-026: no
    // new band). A <button> keeps the page's gold focus ring and a reader's
    // "button"; the chip says "press here" to an eye, as the arrows' does.
    expect(/<button[^>]*id="rise"/.test(indexHtml)).toBe(true);
    expect(/<button[^>]*id="set"/.test(indexHtml)).toBe(true);
    const chip = exact(".jump");
    expect(chip).toMatch(/border\s*:\s*1px solid var\(--hair\)/);
    // The sun's lines share a bay row with the moon's three: 32px, named in
    // touch.mjs FLOORS; a planet's three are full thumb targets.
    expect(exact(".bay .jump")).toMatch(/min-height\s*:\s*32px/);
    expect(exact(".ptimes .jump")).toMatch(/min-height\s*:\s*44px/);
    expect(exact(".ptimes .jump")).toMatch(/min-width\s*:\s*44px/);
  });

  it("says why a planet's jump went nowhere in the detail's own 15px serif, and takes no room otherwise", () => {
    expect(exact(".jumpnote")).toMatch(/font-size\s*:\s*15px/);
    expect(exact(".jumpnote[hidden]")).toMatch(/display\s*:\s*none/);
  });

  it("keeps the gold focus ring on every rail control, inside the cells the words fill", () => {
    const focus = rules().filter(([s]) => s.includes(":focus-visible")).map(([s]) => s).join(" , ");
    for (const control of ["#now", "#freeze", "#time-toggle"]) expect(focus).toContain(control);
    expect(exact(":is(#now,#freeze,#time-toggle):focus-visible")).toMatch(/outline-offset\s*:\s*-\d/);
  });
});

describe("the city search is a full-size road into the station editor (DEC-060)", () => {
  const rules = (): [string, string][] =>
    [...css().matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [
      (m[1] as string).trim().replace(/\s+/g, " "),
      m[2] as string,
    ]);
  const exact = (selector: string): string => {
    const hit = rules().find(([s]) => s === selector);
    expect(hit, `${selector} has no rule`).toBeDefined();
    return (hit as [string, string])[1];
  };
  const px = (decls: string, prop: string): number =>
    parseFloat(new RegExp(`${prop}\\s*:\\s*([\\d.]+)px`).exec(decls)?.[1] ?? "0");

  it("is a labelled combobox over a listbox, with a polite status for no match", () => {
    expect(indexHtml).toMatch(/<input id="city-in"[^>]*role="combobox"[^>]*aria-controls="city-list"[^>]*aria-label="Search for a city"/);
    expect(indexHtml).toMatch(/<ul id="city-list" role="listbox"/);
    expect(indexHtml).toMatch(/<span id="station-status" role="status" aria-live="polite">/);
  });
  it("the field and every result are 44px targets, and the field does not zoom a phone", () => {
    const field = exact(".stationbar .citysearch input");
    expect(px(field, "min-height")).toBe(TARGET_PX);
    expect(px(field, "font-size")).toBeGreaterThanOrEqual(FIELD_NO_ZOOM_PX);
    expect(px(exact(".city-opt"), "min-height")).toBe(TARGET_PX);
  });
  it("the highlighted result is marked by the gold ring, not colour alone", () => {
    expect(exact(".city-opt.active")).toMatch(/outline\s*:\s*2px solid var\(--sunlight\)/);
  });
  it("credits GeoNames (CC BY 4.0) where the list is used", () => {
    expect(indexHtml).toMatch(/<a class="pcredit citycredit" id="city-credit" href="cities\/ATTRIBUTION.md"[^>]*>Cities: GeoNames, CC BY 4.0<\/a>/);
  });
});
