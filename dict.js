// Phrase Dictionary page: search, filters, audio (ElevenLabs + TTS fallback), "In the stories" links, bookmarks, offline.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("phrases." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("phrases." + k, JSON.stringify(v)); } catch {} },
  };

  const DATA = window.PHRASES || { items: [] };
  const items = DATA.items || [];
  const byId = new Map(items.map((e, i) => [e.id, i]));
  const index = window.PhraseSearch.createIndex(items);

  const ON_WEB = /github\.io$/.test(location.hostname);
  const WORD_DICT_PAGE = ON_WEB ? "/english-words-dictionary/" : "../../../typing-app/exports/dictionary/site/index.html";
  const STORIES_PAGE = ON_WEB ? "../stories/" : "../stories/index.html";
  const AUDIO_CACHE = "phrases-audio-v1";

  const GROUP_LABELS = {
    pv: "Phrasal Verbs",
    col: "IELTS Collocations",
    func: "IELTS Functional Chunks",
    idiom: "Speaking Idioms",
  };
  const SUBTYPE_LABELS = {
    sep: "pv · sep",
    insep: "pv · insep",
    "3-part": "pv · 3-part",
    linking: "linking",
    hedging: "hedging",
    speaking: "speaking",
    task1: "task 1",
    idiom: "idiom",
  };
  const STOPWORDS = new Set(["a", "an", "the", "to", "of", "in", "on", "at", "for", "with", "by", "as", "it", "be", "that", "this", "sth", "sb", "one's", "your", "i'm", "is", "are", "from", "up", "down", "out", "off"]);

  // State
  let showAllVi = store.get("viAll", false);
  let textSize = store.get("size", 15);
  let saved = new Set(store.get("saved", []));
  const openVi = new Set();
  const openStories = new Set();
  const openMore = new Set();

  let curGroup = "all";
  let curTopic = "all";
  let curReg = "all";
  let curFreq = "all";
  let savedOnly = false;

  // Populate topic select dynamically
  const topics = [...new Set(items.map((e) => e.t))].sort();
  const fTopic = $("fTopic");
  for (const t of topics) {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = t;
    fTopic.append(opt);
  }

  function applySize() { document.documentElement.style.setProperty("--size", textSize + "px"); }
  applySize();

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  // Reused right-side popout windows on desktop (same convention as word-stories & english-words-dictionary)
  const isDesktop = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches && window.innerWidth >= 900;
  function openSide(href, name) {
    const w = Math.min(540, Math.round(screen.availWidth * 0.42));
    const h = Math.round(screen.availHeight * 0.92);
    const left = Math.max(0, screen.availWidth - w);
    window.open(href, name, `width=${w},height=${h},left=${left},top=20,noopener`);
  }

  // Audio playback: try local ElevenLabs mp3 first (cached), graceful fallback to Web Speech API
  const player = new Audio();
  let playingBtn = null;
  let blobUrl = null;
  function markPlaying(btn) {
    if (playingBtn) playingBtn.classList.remove("playing");
    playingBtn = btn;
    if (btn) btn.classList.add("playing");
  }
  player.addEventListener("ended", () => markPlaying(null));

  function speakTTS(text, btn) {
    if (!window.speechSynthesis) { markPlaying(null); toast("Audio unavailable"); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.95;
    u.onend = () => markPlaying(null);
    u.onerror = () => markPlaying(null);
    markPlaying(btn);
    window.speechSynthesis.speak(u);
  }

  async function playPhrase(e, btn) {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    player.pause();
    if (!e.has_audio) {
      speakTTS(e.tts || e.p, btn);
      return;
    }
    markPlaying(btn);
    const url = new URL("../audio/" + e.s + ".mp3", location.href).href;
    let src = url;
    if (window.caches && location.protocol.startsWith("http")) {
      try {
        let res = await caches.match(url);
        if (!res) {
          const r = await fetch(url);
          if (r.ok) { res = r.clone(); caches.open(AUDIO_CACHE).then((c) => c.put(url, r)).catch(() => {}); }
        }
        if (res) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          blobUrl = URL.createObjectURL(await res.blob());
          src = blobUrl;
        }
      } catch {}
    }
    player.onerror = () => speakTTS(e.tts || e.p, btn);
    player.src = src;
    player.play().catch(() => speakTTS(e.tts || e.p, btn));
  }

  // Card rendering
  function highlightSurface(sent, sf) {
    if (!sf) return esc(sent);
    const idx = sent.toLowerCase().indexOf(sf.toLowerCase());
    if (idx < 0) return esc(sent);
    return esc(sent.slice(0, idx)) + "<mark>" + esc(sent.slice(idx, idx + sf.length)) + "</mark>" + esc(sent.slice(idx + sf.length));
  }

  function hookHtml(e, show) {
    if (!e.mn) return "";
    const parts = (e.mn.h || []).map(([k, g]) => `<b>${esc(k)}</b>${g ? ` <i>${esc(g)}</i>` : ""}`).join(" · ");
    return `<div class="mn" data-vi="${esc(e.id)}"${show ? "" : " hidden"}>${parts ? parts + " → " : ""}${esc(e.mn.ht)}</div>`;
  }

  function storiesHtml(e) {
    const occ = e.occ || [];
    if (!occ.length) return `<div class="st"><div class="sth">Not in any story yet.</div></div>`;
    const rows = occ.map((o) => {
      const href = `${STORIES_PAGE}#${encodeURIComponent(o.sid)}?s=${o.n}&p=${encodeURIComponent(e.id)}`;
      return `<a class="sl" href="${href}"><span class="sid">${esc(o.sid)}</span>${highlightSurface(o.en, o.sf)}<span class="sl-vi">${esc(o.vi)}</span></a>`;
    }).join("");
    return `<div class="st"><div class="sth">In <b>${occ.length}</b> ${occ.length === 1 ? "story sentence" : "story sentences"}:</div>${rows}</div>`;
  }

  function moreHtml(e) {
    const cam = "https://dictionary.cambridge.org/dictionary/english/" + encodeURIComponent((e.tts || e.p).toLowerCase().replace(/\s+/g, "-"));
    const gt = "https://translate.google.com/?sl=en&tl=vi&op=translate&text=" + encodeURIComponent(e.ex || e.tts || e.p);
    // Component word links into the 8,662-word dictionary
    const compWords = [...new Set((e.tts || e.p).toLowerCase().match(/[a-z]+/g) || [])].filter((w) => w.length > 2 && !STOPWORDS.has(w)).slice(0, 3);
    const wordLinks = compWords.map((w) => `<a href="${esc(WORD_DICT_PAGE + "#q=" + encodeURIComponent(w))}" target="_blank" rel="noopener" data-win="ws_dict">Word: ${esc(w)}</a>`).join("");
    return `<div class="acts">` +
      `<a href="${esc(cam)}" target="_blank" rel="noopener" data-win="ws_cam">Cambridge</a>` +
      `<a href="${esc(gt)}" target="_blank" rel="noopener" data-win="ws_gt">Google Translate</a>` +
      wordLinks +
      `<button type="button" data-a="copy" data-id="${esc(e.id)}">Copy for AI</button>` +
      `</div>`;
  }

  function cardHtml(e) {
    const show = showAllVi || openVi.has(e.id);
    const isSaved = saved.has(e.id);
    const occLen = (e.occ || []).length;
    const subLabel = SUBTYPE_LABELS[e.st] || e.st || e.g;
    const regBadge = e.r && e.r !== "neutral" ? `<span class="bd bd-${e.r}">${e.r}</span>` : "";
    const rareBadge = e.f === "rare" ? `<span class="bd bd-rare" title="Less common / Band 8.0+ (AI-assessed)">rare</span>` : "";

    let s = `<article class="e" id="p-${esc(e.id)}" data-id="${esc(e.id)}">`;
    s += `<span class="tools">` +
      `<button type="button" data-a="play" data-id="${esc(e.id)}" aria-label="Listen" title="${e.has_audio ? "Listen (Jon)" : "Listen (browser voice)"}"><svg class="ic" aria-hidden="true"><use href="#i-sound"/></svg></button>` +
      `<button type="button" data-a="story" data-id="${esc(e.id)}" class="${openStories.has(e.id) ? "on" : ""}" aria-label="In the stories" title="In the stories"><svg class="ic" aria-hidden="true"><use href="#i-book"/></svg>${occLen ? `<span class="cnt">${occLen}</span>` : ""}</button>` +
      `<button type="button" data-a="vi" data-id="${esc(e.id)}" class="${show ? "on" : ""}" aria-label="Vietnamese">vi</button>` +
      `<button type="button" data-a="star" data-id="${esc(e.id)}" class="star ${isSaved ? "on" : ""}" aria-label="Bookmark" title="Save to review"><svg class="ic" aria-hidden="true"><use href="#i-star"/></svg></button>` +
      `<button type="button" data-a="more" data-id="${esc(e.id)}" class="${openMore.has(e.id) ? "on" : ""}" aria-label="More"><svg class="ic" aria-hidden="true"><use href="#i-more"/></svg></button>` +
      `</span>`;
    s += `<div class="head"><span class="w">${esc(e.p)}</span>`;
    if (e.i) s += `<span class="ipa">/${esc(e.i)}/</span>`;
    s += `<span class="badges"><span class="bd">${esc(subLabel)}</span>${regBadge}${rareBadge}</span></div>`;
    if (e.def) s += `<div class="def">${esc(e.def)}</div>`;
    s += `<div class="vi" data-vi="${esc(e.id)}"${show ? "" : " hidden"}>${esc(e.vi)}</div>`;
    s += hookHtml(e, show);
    if (e.ex) s += `<div class="ex">${esc(e.ex)}</div>`;
    if (e.ex_vi) s += `<div class="ex-vi" data-vi="${esc(e.id)}"${show ? "" : " hidden"}>${esc(e.ex_vi)}</div>`;
    if (e.alt) s += `<div class="alt">↔ <b>${esc(e.alt)}</b></div>`;
    if (e.trap) s += `<div class="trap">⚠ ${esc(e.trap)}</div>`;
    if (openStories.has(e.id)) s += storiesHtml(e);
    if (openMore.has(e.id)) s += moreHtml(e);
    s += `</article>`;
    return s;
  }

  const PAGE_SIZE = 120;
  let currentHits = [];
  let renderedCount = 0;
  let loadMoreObs = null;

  function disconnectMore() {
    if (loadMoreObs) { loadMoreObs.disconnect(); loadMoreObs = null; }
  }

  function appendNextChunk(container) {
    const end = Math.min(renderedCount + PAGE_SIZE, currentHits.length);
    const slice = currentHits.slice(renderedCount, end);
    if (slice.length) {
      container.insertAdjacentHTML("beforeend", slice.map((h) => cardHtml(items[h.idx])).join(""));
      renderedCount = end;
    }
    const oldSent = $("loadMoreWrap");
    if (oldSent) oldSent.remove();
    disconnectMore();
    if (renderedCount < currentHits.length) {
      const wrap = document.createElement("div");
      wrap.id = "loadMoreWrap";
      wrap.className = "empty";
      wrap.innerHTML = `<button type="button" id="loadMoreBtn">Show more (${renderedCount} / ${currentHits.length})</button>`;
      $("list").append(wrap);
      $("loadMoreBtn").onclick = () => appendNextChunk(container);
      if ("IntersectionObserver" in window) {
        loadMoreObs = new IntersectionObserver((ents) => {
          if (ents.some((x) => x.isIntersecting)) appendNextChunk(container);
        }, { rootMargin: "600px 0px" });
        loadMoreObs.observe(wrap);
      }
    }
  }

  function render(forceAll) {
    disconnectMore();
    const q = $("q").value.trim();
    const hits = index.search(q, {
      group: curGroup,
      topic: curTopic,
      reg: curReg,
      freq: curFreq,
      savedOnly,
      savedSet: saved,
    });
    $("fCount").textContent = `${hits.length} / ${items.length}`;

    const list = $("list");
    if (!hits.length) {
      list.innerHTML = `<div class="empty">No phrases match your search or filters.</div>`;
      return;
    }

    if (q || curGroup !== "all" || savedOnly || hits.length <= PAGE_SIZE || forceAll) {
      currentHits = hits;
      renderedCount = 0;
      list.innerHTML = `<div class="cols" id="colsRoot"></div>`;
      const cols = $("colsRoot");
      if (forceAll) {
        cols.innerHTML = hits.map((h) => cardHtml(items[h.idx])).join("");
        renderedCount = hits.length;
      } else {
        appendNextChunk(cols);
      }
      return;
    }

    // Group nicely by 4 main blocks when browsing all; lazy-load large sections cleanly
    const order = ["pv", "col", "func", "idiom"];
    const buckets = new Map(order.map((g) => [g, []]));
    for (const h of hits) {
      const e = items[h.idx];
      if (!buckets.has(e.g)) buckets.set(e.g, []);
      buckets.get(e.g).push(h);
    }
    const orderedHits = [];
    for (const g of order) orderedHits.push(...(buckets.get(g) || []));
    currentHits = orderedHits;
    renderedCount = 0;

    // Quick summary header showing counts per block + progressive card stream
    const summary = order
      .filter((g) => (buckets.get(g) || []).length > 0)
      .map((g) => `${GROUP_LABELS[g] || g}: <b>${buckets.get(g).length}</b>`)
      .join(" · ");
    list.innerHTML = `<div class="sec-head"><h2>All Phrases</h2><span>${summary}</span></div><div class="cols" id="colsRoot"></div>`;
    appendNextChunk($("colsRoot"));
  }

  function setShowAll(on) {
    showAllVi = on;
    store.set("viAll", on);
    $("viAll").setAttribute("aria-pressed", String(on));
    $("setVi").checked = on;
    document.querySelectorAll("[data-vi]").forEach((el) => { el.hidden = !on && !openVi.has(el.dataset.vi); });
    document.querySelectorAll('[data-a="vi"]').forEach((b) => b.classList.toggle("on", on || openVi.has(b.dataset.id)));
  }

  function copyCardText(e) {
    const lines = [
      `${e.p}${e.i ? " /" + e.i + "/" : ""} [${e.g}${e.st ? " · " + e.st : ""}${e.r !== "neutral" ? " · " + e.r : ""}${e.f === "rare" ? " · rare" : ""}]`,
      `Meaning: ${e.vi} — ${e.def}`,
      e.ex ? `Example: ${e.ex}` : "",
      e.alt ? `Alt: ${e.alt}` : "",
      e.trap ? `Trap: ${e.trap}` : "",
    ].filter(Boolean).join("\n");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lines).then(() => toast("Copied card for AI")).catch(() => showCopyBox(lines));
    } else {
      showCopyBox(lines);
    }
  }
  function showCopyBox(text) {
    $("copyText").value = text;
    $("copyBox").showModal();
  }

  // Event delegation on cards
  $("list").addEventListener("click", (ev) => {
    const a = ev.target.closest("a[data-win]");
    if (a && isDesktop() && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
      ev.preventDefault();
      openSide(a.href, a.dataset.win);
      return;
    }
    const btn = ev.target.closest("button[data-a]");
    if (!btn) return;
    const id = btn.dataset.id;
    const idx = byId.get(id);
    if (idx === undefined) return;
    const e = items[idx];
    const act = btn.dataset.a;

    if (act === "play") {
      playPhrase(e, btn);
    } else if (act === "vi") {
      if (openVi.has(id)) openVi.delete(id);
      else openVi.add(id);
      const show = showAllVi || openVi.has(id);
      const card = btn.closest(".e");
      card.querySelectorAll(`[data-vi="${CSS.escape(id)}"]`).forEach((el) => { el.hidden = !show; });
      btn.classList.toggle("on", show);
    } else if (act === "story") {
      if (openStories.has(id)) openStories.delete(id);
      else openStories.add(id);
      const card = btn.closest(".e");
      if (card) card.outerHTML = cardHtml(e);
      else render();
    } else if (act === "more") {
      if (openMore.has(id)) openMore.delete(id);
      else openMore.add(id);
      const card = btn.closest(".e");
      if (card) card.outerHTML = cardHtml(e);
      else render();
    } else if (act === "star") {
      if (saved.has(id)) saved.delete(id);
      else saved.add(id);
      store.set("saved", [...saved]);
      btn.classList.toggle("on", saved.has(id));
      if (savedOnly) render();
    } else if (act === "copy") {
      copyCardText(e);
    }
  });

  // Search & filters
  $("q").addEventListener("input", render);
  $("qClear").addEventListener("click", () => { $("q").value = ""; $("q").focus(); render(); });
  $("viAll").addEventListener("click", () => setShowAll(!showAllVi));

  document.querySelectorAll("[data-group]").forEach((b) => {
    b.addEventListener("click", () => {
      curGroup = b.dataset.group;
      document.querySelectorAll("[data-group]").forEach((x) => x.classList.toggle("on", x === b));
      render();
    });
  });
  $("fTopic").addEventListener("change", (ev) => { curTopic = ev.target.value; render(); });
  $("fReg").addEventListener("change", (ev) => { curReg = ev.target.value; render(); });
  $("fFreq").addEventListener("change", (ev) => { curFreq = ev.target.value; render(); });
  $("fSaved").addEventListener("click", () => {
    savedOnly = !savedOnly;
    $("fSaved").classList.toggle("on", savedOnly);
    $("fSaved").setAttribute("aria-pressed", String(savedOnly));
    render();
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (ev) => {
    if ((ev.key === "/" || (ev.key.toLowerCase() === "k" && (ev.ctrlKey || ev.metaKey))) && document.activeElement !== $("q")) {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (ev.key === "/" && /INPUT|TEXTAREA|SELECT/.test(tag)) return;
      ev.preventDefault();
      $("q").focus();
      $("q").select();
    } else if (ev.key === "Escape" && document.activeElement === $("q") && $("q").value) {
      $("q").value = "";
      render();
    }
  });

  // Settings dialog
  $("gear").addEventListener("click", () => {
    $("setVi").checked = showAllVi;
    $("savedState").textContent = `${saved.size} bookmarked ${saved.size === 1 ? "phrase" : "phrases"}`;
    const withAudio = items.filter((e) => e.has_audio).length;
    $("audioState").textContent = withAudio ? `${withAudio}/${items.length} phrases have ElevenLabs audio.` : "No ElevenLabs mp3 generated yet (using browser speech).";
    $("audioAll").disabled = !withAudio || !window.caches || !location.protocol.startsWith("http");
    $("build").textContent = DATA.build ? `Build ${DATA.build}` : "";
    $("settings").showModal();
  });
  $("setVi").addEventListener("change", (ev) => setShowAll(ev.target.checked));
  $("sizeDown").addEventListener("click", () => { textSize = Math.max(12, textSize - 1); store.set("size", textSize); applySize(); });
  $("sizeUp").addEventListener("click", () => { textSize = Math.min(22, textSize + 1); store.set("size", textSize); applySize(); });
  $("savedCopy").addEventListener("click", () => {
    const txt = [...saved].map((id) => { const i = byId.get(id); return i !== undefined ? `${items[i].p} — ${items[i].vi}` : id; }).join("\n");
    if (!txt) { toast("No saved phrases yet"); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast("Copied saved list")).catch(() => showCopyBox(txt));
    else showCopyBox(txt);
  });
  $("savedClear").addEventListener("click", () => { saved.clear(); store.set("saved", []); $("savedState").textContent = "0 bookmarked phrases"; render(); });
  $("audioAll").addEventListener("click", async () => {
    const withAudio = items.filter((e) => e.has_audio);
    if (!withAudio.length || !window.caches) return;
    const btn = $("audioAll");
    btn.disabled = true;
    const cache = await caches.open(AUDIO_CACHE);
    let ok = 0;
    for (let i = 0; i < withAudio.length; i++) {
      const url = new URL("../audio/" + withAudio[i].s + ".mp3", location.href).href;
      if (!(await cache.match(url))) {
        try { const r = await fetch(url); if (r.ok) { await cache.put(url, r); ok++; } } catch {}
      } else { ok++; }
      $("audioState").textContent = `Caching ${i + 1}/${withAudio.length}...`;
    }
    $("audioState").textContent = `Saved ${ok}/${withAudio.length} audio files offline.`;
    btn.disabled = false;
  });

  // URL hash handling: #p=<id> or #q=<query>
  function handleHash() {
    const h = location.hash.slice(1);
    if (!h) return;
    if (h.startsWith("q=")) {
      $("q").value = decodeURIComponent(h.slice(2));
      render();
      return;
    }
    const id = h.startsWith("p=") ? decodeURIComponent(h.slice(2)) : decodeURIComponent(h);
    if (byId.has(id)) {
      openVi.add(id);
      curGroup = "all"; curTopic = "all"; curReg = "all"; curFreq = "all"; savedOnly = false;
      $("q").value = "";
      document.querySelectorAll("[data-group]").forEach((x) => x.classList.toggle("on", x.dataset.group === "all"));
      $("fTopic").value = "all"; $("fReg").value = "all"; $("fFreq").value = "all";
      $("fSaved").classList.remove("on");
      render(true);
      const el = document.getElementById("p-" + id);
      if (el) {
        requestAnimationFrame(() => {
          el.scrollIntoView({ block: "center" });
          el.classList.add("flash");
        });
      }
    }
  }
  window.addEventListener("hashchange", handleHash);

  // Register SW
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  }

  setShowAll(showAllVi);
  render();
  handleHash();
})();
