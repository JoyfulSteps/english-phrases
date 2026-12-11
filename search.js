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
      const exFold = fold(e.ex);
      const altFold = fold(e.alt);
      const trapFold = fold(e.trap);
      const metaFold = fold([e.t, e.g, e.st, e.r, e.f, e.src].join(" "));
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
      };
    });

    function search(rawQuery, filters) {
      const q = fold(rawQuery);
      const f = filters || {};
      const out = [];

      for (const row of prepared) {
        const e = row.e;
        if (f.group && f.group !== "all" && e.g !== f.group) continue;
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

      if (q) {
        out.sort((a, b) => b.score - a.score || a.idx - b.idx);
      }
      return out;
    }

    return { search, fold };
  }

  const api = { createIndex, fold, cleanPhrase };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.PhraseSearch = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
