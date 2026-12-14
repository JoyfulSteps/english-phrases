// Pure search engine for English Phrases (browser & Node compatible).
(function (root) {
  "use strict";

  function fold(s) {
    return String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  // Course of a card or lesson code: V07-V-40 Voca · W05B20-S-Cloze-01, S-B20 Speaking · W1D4-P-06 Writing · W01B04 Grammar...
  // W01B04-type codes are shared by four courses, so the card type decides; a bare code belongs to Grammar cards.
  function courseOf(ref) {
    if (/^V\d\d/.test(ref)) return "V";
    const lesson = /^([SGLR])-B\d\d/.exec(ref);
    if (lesson) return lesson[1];
    if (/^W\d+D\d|^W00/.test(ref)) return "W";
    const type = /^W\d\dB\d\d-([A-Z])-/.exec(ref);
    if (type && "SLR".includes(type[1])) return type[1];
    return "G";
  }

  // Where a phrase stands with the cards: "card" = taken from a card (Thẻ gốc) · "men" = no card of its own, but a card
  // mentions it (Có nhắc ở) · "lesson" = only in the lesson text (bài N) · "none" = written new, on no card
  const LESSON = /^([SLR]-B\d\d|W\d\dB\d\d|W\d+D\d+|W00)$/;
  function linkOf(e) {
    const refs = e.refs || [];
    if (refs.some((r) => !LESSON.test(r))) return "card";
    if (e.men && e.men.length) return "men";
    return refs.length ? "lesson" : "none";
  }

  function cleanPhrase(s) {
    return fold(s).replace(/\[[^\]]+\]/g, "").replace(/\s+/g, " ").trim();
  }

  function createIndex(items) {
    const prepared = items.map((e, idx) => {
      const pClean = cleanPhrase(e.p);
      const ttsClean = fold(e.tts);
      const viFold = fold(e.vi);
      const keysFold = (e.keys || []).map(fold);
      const defFold = fold(e.def);
      const exFold = fold(e.ex + " " + (e.ex2 || ""));
      const courses = new Set((e.refs || []).map((r) => courseOf(r)));
      const altFold = fold(e.alt);
      const trapFold = fold(e.trap);
      const metaFold = fold([e.t, e.g, e.st, e.r, e.f, e.src, (e.refs || []).join(" ")].join(" "));
      return {
        idx,
        e,
        pClean,
        ttsClean,
        viFold,
        keysFold,
        defFold,
        exFold,
        altFold,
        trapFold,
        metaFold,
        al: (e.al || []).map(fold),
        go: (e.go || []).map(fold),
        rest: [...(e.op || []), ...(e.gr || [])].map(fold),
        wayVi: [...(e.alv || []), ...(e.gov || []), ...(e.opv || []), ...(e.grv || [])].map(fold),
        courses,
      };
    });

    function search(rawQuery, filters) {
      const q = fold(rawQuery);
      const f = filters || {};
      const out = [];

      for (const row of prepared) {
        const e = row.e;
        if (f.kind === "pat" ? e.g !== "pat" : f.kind === "word" ? e.g !== "word" : f.kind === "phr" && (e.g === "pat" || e.g === "word")) continue;
        if (f.group && f.group !== "all" && e.g !== f.group) continue;
        if (f.fn && f.fn !== "all" && e.fn !== f.fn) continue;
        if (f.tier && f.tier !== "all" && String(e.tier) !== String(f.tier)) continue;
        if (f.skill && f.skill !== "all" && !((e.use || "") + (e.spot || "")).includes(f.skill)) continue;
        if (f.src && f.src !== "all" && !row.courses.has(f.src)) continue;
        if (f.link && f.link !== "all" && linkOf(e) !== f.link) continue;
        if (f.topic && f.topic !== "all" && e.t !== f.topic) continue;
        if (f.reg && f.reg !== "all" && e.r !== f.reg) continue;
        if (f.freq && f.freq !== "all" && e.f !== f.freq) continue;
        if (f.savedOnly && f.savedSet && !f.savedSet.has(e.id)) continue;

        if (!q) {
          out.push({ idx: row.idx, score: 0, why: "" });
          continue;
        }

        let score = 0;
        let why = "";
        if (row.pClean === q || row.ttsClean === q || e.id === q) {
          score = 100;
          why = "exact";
        } else if (row.pClean.startsWith(q) || row.ttsClean.startsWith(q)) {
          score = 85;
          why = "phrase";
        } else if (row.pClean.includes(q) || row.ttsClean.includes(q)) {
          score = 72;
          why = "phrase";
        } else if (row.viFold === q || row.keysFold.includes(q)) {
          score = 70;
          why = "vi";
        } else if (row.viFold.includes(q) || row.keysFold.some((k) => k.includes(q))) {
          score = 58;
          why = "vi";
        } else if (row.al.includes(q)) {
          score = 66;
          why = "way";
        } else if (row.go.includes(q)) {
          score = 64;
          why = "goes";
        } else if (q.length > 2 && row.al.some((x) => x.includes(q))) {
          score = 47;
          why = "way";
        } else if (q.length > 2 && row.go.some((x) => x.includes(q))) {
          score = 45;
          why = "goes";
        } else if (q.length > 2 && row.rest.some((x) => x.includes(q))) {
          score = 43;
          why = "goes";
        } else if (row.wayVi.includes(q)) {
          score = 56;
          why = "wayvi";
        } else if (q.length > 2 && row.wayVi.some((x) => x.includes(q))) {
          score = 42;
          why = "wayvi";
        } else if (row.altFold.includes(q)) {
          score = 48;
          why = "alt";
        } else if (row.trapFold.includes(q)) {
          score = 44;
          why = "trap";
        } else if (row.defFold.includes(q)) {
          score = 36;
          why = "def";
        } else if (row.exFold.includes(q)) {
          score = 26;
          why = "example";
        } else if (row.metaFold.includes(q)) {
          score = 18;
          why = "tag";
        } else {
          // Multi-word partial match (all words appear across phrase + vi + def + alt)
          const tokens = q.split(" ").filter(Boolean);
          if (tokens.length > 1) {
            const hay = row.pClean + " " + row.viFold + " " + row.keysFold.join(" ") + " " + row.defFold + " " + row.altFold;
            if (tokens.every((t) => hay.includes(t))) {
              score = 40;
              why = "match";
            }
          }
        }

        if (score > 0) {
          out.push({ idx: row.idx, score, why });
        }
      }

      const tier = (h) => prepared[h.idx].e.tier || 2;
      const real = (h) => prepared[h.idx].e.real || 0;
      if (q) out.sort((a, b) => b.score - a.score || tier(a) - tier(b) || a.idx - b.idx);
      else out.sort((a, b) => tier(a) - tier(b) || Math.min(real(b), 30) - Math.min(real(a), 30) || a.idx - b.idx);
      return out;
    }

    return { search, fold };
  }

  const api = { createIndex, fold, cleanPhrase, courseOf, linkOf };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.PhraseSearch = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
