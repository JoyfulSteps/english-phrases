// Memory hooks, shared by the phrase dictionary and the story reader.
// Hook text format (data/mnemonics.tsv): {english|tiếng Việt} = small English above the Vietnamese, *NGHĨA* = the meaning.
(function (root) {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const ln = (d) => `<path class="ln" d="${d}"/>`;
  const dot = (x, y, r) => `<circle class="dot" cx="${x}" cy="${y}" r="${r || 5}"/>`;
  const ghost = (x, y, r) => `<circle class="ghost" cx="${x}" cy="${y}" r="${r || 5}"/>`;
  const CUP = ln("M9 9l4 30h22l4-30");

  // One small picture per particle / preposition (48 x 48)
  const PICS = {
    off: ln("M5 38h38M18 28l8-8M20.5 19.5h6v6") + ghost(13, 32) + dot(34, 12),
    out: ln("M22 10H7v28h15M20 24h12M28 19.5l4.5 4.5-4.5 4.5") + ghost(14, 24) + dot(41, 24),
    empty: CUP + ln("M24 29V11M19.5 15.5L24 11l4.5 4.5") + `<path class="rest" d="M14.5 36h19"/>`,
    full: CUP + `<path class="fill" d="M9.7 14h28.6l-3.2 24H13z"/>`,
    up: ln("M24 33V20M19.5 24.5L24 20l4.5 4.5") + ghost(24, 40, 4.5) + dot(24, 11),
    rise: ln("M4 36h40M24 11V5M12.5 16l-4-4M35.5 16l4-4") + `<path class="fill" d="M14 36a10 10 0 0 1 20 0z"/>`,
    level: ln("M8 40V14h10v26z") + `<path class="fill" d="M30 14h10v26H30z"/><path class="ghost" d="M4 14h40"/>` + ln("M4 41h40"),
    burst: dot(24, 24, 4.5) + ln("M24 14V6M24 34v8M14 24H6M34 24h8M17 17l-5-5M31 17l5-5M17 31l-5 5M31 31l5 5"),
    down: ln("M5 41h38M24 14v11M19.5 20.5L24 25l4.5-4.5") + ghost(24, 8, 4.5) + dot(24, 35),
    collapse: ln("M5 41h38M10 41l7-17 6 10 8-6 6 13M24 5v12M19.5 12.5L24 17l4.5-4.5"),
    press: ln("M5 42h38M10 27h28M24 6v13M19.5 14.5L24 19l4.5-4.5") + `<ellipse class="dot" cx="24" cy="35" rx="12" ry="4.5"/>`,
    on: ln("M5 35h38") + dot(24, 29),
    run: ln("M5 35h38M28 28h12M36 23.5l4.5 4.5-4.5 4.5") + ghost(9, 28) + dot(21, 28),
    in: ln("M26 10h15v28H26M14 24h11M21 19.5l4.5 4.5-4.5 4.5") + ghost(7, 24) + dot(34, 24),
    over: ln("M17 41V27h14v14M4 41h40M8 33C9 10 37 8 40 27M35.5 24l4.7 4 3.8-5") + ghost(8, 36, 4),
    through: `<ellipse class="ln" cx="24" cy="24" rx="7" ry="17"/>` + ln("M14 24h17M27 19.5l4.5 4.5-4.5 4.5") + ghost(8, 24) + dot(40, 24),
    away: dot(9, 33, 7) + dot(23, 25, 4.5) + dot(33, 19, 3) + dot(40, 15, 1.8),
    back: ln("M14 38h13a11 11 0 0 0 0-22H13M18 10.5L12.5 16l5.5 5.5") + dot(9, 38, 4.5),
    by: ln("M5 41h38M18 8v33") + dot(27, 35.5),
    around: ln("M38.5 21A15 15 0 1 0 39 27M33 20l6 1.5L41 15") + dot(24, 24, 4.5),
    across: ln("M15 6v36M33 6v36M9 24h24M28.5 19.5L33 24l-4.5 4.5") + ghost(6, 24, 4) + dot(41, 24),
    ahead: ln("M18 24h20M33 18.5l5.5 5.5-5.5 5.5") + dot(10, 24),
    apart: `<path class="fill" d="M22 14v20a10 10 0 0 1 0-20zM26 14v20a10 10 0 0 0 0-20z"/>` + ln("M9 24H2M6 19.5L1.8 24 6 28.5M39 24h7M42 19.5l4.2 4.5-4.2 4.5"),
    after: ln("M5 37h38M19 27h6") + dot(37, 22, 8) + dot(12, 27, 4.5),
    to: `<circle class="ln" cx="36" cy="24" r="9"/>` + dot(36, 24, 3.5) + ln("M4 24h18M18 19.5l4.5 4.5-4.5 4.5"),
    for: ln("M8 40l20-20M20.5 19.5H28V27") + ghost(37, 11, 7),
    with: `<circle class="ln" cx="17" cy="24" r="9"/>` + dot(31, 24, 9),
    from: ln("M8 8v32M8 24h27M30.5 19.5L35 24l-4.5 4.5") + dot(41, 24),
  };

  function picture(p) {
    if (!p) return "";
    return PICS[p]
      ? `<svg class="mn-pic" viewBox="0 0 48 48" aria-hidden="true">${PICS[p]}</svg>`
      : `<span class="mn-emo" aria-hidden="true">${esc(p)}</span>`;
  }

  function hookText(t) {
    return esc(t)
      .replace(/\{([^|}]+)\|([^}]+)\}/g, "<ruby>$2<rt>$1</rt></ruby>")
      .replace(/\*([^*]+)\*/g, (_, m) => `<b class="mn-m">${m.length < 17 ? m.replace(/ /g, " ") : m}</b>`);
  }

  // Inner HTML of a .mn box
  function inner(mn, link) {
    if (!mn) return "";
    // link(text) may turn a phrase of the same picture into a link (the dictionary page does; the story reader does not)
    const fam = mn.s && mn.s.length ? `<div class="mn-fam">${esc(mn.f)}: ${mn.s.map((x) => (link && link(x)) || esc(x)).join(" · ")}</div>` : "";
    return `${picture(mn.p)}<div class="mn-t"><p>${hookText(mn.ht)}</p>${fam}</div>`;
  }

  const api = { inner, picture, hookText, PICS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PhraseHook = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
