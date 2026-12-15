// Phrase Stories Reader: 2-level VI toggle (paragraph + sentence), Blind-Spot & Full Cloze,
// phrase lookup + automatic single-word lookup into the 8,662-word dictionary, Listen mode, Vimium keyboard list.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fold = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();

  const PHRASE_DATA = window.PHRASES || { items: [] };
  const STORY_DATA = window.PHRASE_STORIES || { series: [], stories: [] };
  const phrases = PHRASE_DATA.items || [];
  const phraseById = new Map(phrases.map((e) => [e.id, e]));
  const STORIES = STORY_DATA.stories || [];
  const SERIES = STORY_DATA.series || [];

  // Same-origin link to the user's 8,662-word dictionary on GitHub Pages, or relative path locally
  const ON_WEB = /github\.io$/.test(location.hostname);
  const WORD_DICT_BASE = ON_WEB ? "/english-words-dictionary/" : "../../../typing-app/exports/dictionary/site/";
  const WORD_DICT_PAGE = ON_WEB ? "/english-words-dictionary/" : WORD_DICT_BASE + "index.html";
  const PHRASE_DICT_PAGE = ON_WEB ? "../dict/" : "../dict/index.html";
  const WORD_AUDIO_CACHE = "dict-audio-v1";
  const PHRASE_AUDIO_CACHE = "phrases-audio-v1";

  const STOPWORDS = new Set(["a", "an", "the", "to", "of", "in", "on", "at", "for", "with", "by", "as", "it", "be", "that", "this", "sth", "sb", "one's", "your", "i'm", "is", "are", "from", "up", "down", "out", "off"]);

  // State
  let cur = 0;
  let target = null; // { i, s, p, w }
  let clozeMode = "read"; // "read" | "blind" | "full"
  let viMode = localStorage.getItem("pstories-vi") || "off"; // "off" | "para" | "sent"
  let listenMode = localStorage.getItem("pstories-tap") === "listen";
  let wordView = localStorage.getItem("pstories-view") || "list"; // "list" | "cards"
  let hideViList = localStorage.getItem("pstories-hidevi") === "1";
  let seen = new Set(JSON.parse(localStorage.getItem("pstories-seen") || "[]"));
  // Hide VI: a card the learner opened = remembered, a closed one = not yet. Kept per story ({ P02: [phrase ids] }),
  // so it survives List | Cards, a look into the story and a reload. "Ẩn lại hết" clears it.
  let opened = {};
  try { opened = JSON.parse(localStorage.getItem("pstories-open") || "{}") || {}; } catch { opened = {}; }
  let backRow = null;
  let sheetContext = null;

  // Desktop side-window reuse
  const isDesktop = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches && window.innerWidth >= 900;
  const winFor = (href) => /english-words-dictionary|exports\/dictionary/.test(href) ? "ws_dict"
    : /cambridge\.org/.test(href) ? "ws_cam"
    : /translate\.google/.test(href) ? "ws_gt"
    : /claude\.ai/.test(href) ? "ws_ai"
    : "ws_ext";
  function openSide(href, name) {
    const w = Math.min(540, Math.round(screen.availWidth * 0.42));
    const h = Math.round(screen.availHeight * 0.92);
    const left = Math.max(0, screen.availWidth - w);
    window.open(href, name, `width=${w},height=${h},left=${left},top=20,noopener`);
  }
  const ext = (href, label) => `<a href="${esc(href)}" target="_blank" rel="noopener" data-win="${winFor(href)}">${esc(label)}</a>`;

  // ---------- Load 8,662-word dictionary lazily for single-word taps ----------
  let wordDict = null;
  let wordDictState = "loading";
  function loadWordDict() {
    const sc = document.createElement("script");
    sc.src = WORD_DICT_BASE + "data.js";
    sc.onload = () => {
      wordDict = new Map();
      for (const e of (window.DICT && window.DICT.e) || []) {
        const k = e.w.toLowerCase();
        if (!wordDict.has(k)) wordDict.set(k, []);
        wordDict.get(k).push(e);
      }
      wordDictState = wordDict.size ? "ok" : "failed";
      if (sheetContext && sheetContext.kind === "word") showWord(sheetContext.word, sheetContext.el, sheetContext.sentNum, false);
    };
    sc.onerror = () => { wordDictState = "failed"; };
    document.head.appendChild(sc);
  }
  loadWordDict();

  // Simple English stemmer for single-word lookup into the 8,662-word dictionary
  const IRREG_SINGLE = {
    was: "be", were: "be", been: "be", went: "go", gone: "go", rode: "ride", ridden: "ride",
    saw: "see", seen: "see", met: "meet", had: "have", kept: "keep", said: "say", told: "tell",
    gave: "give", given: "give", took: "take", taken: "take", came: "come", made: "make",
    knew: "know", known: "know", felt: "feel", built: "build", sent: "send", got: "get",
    gotten: "get", fell: "fall", fallen: "fall", laid: "lay", shook: "shake", shaken: "shake",
    brought: "bring", led: "lead", paid: "pay", ran: "run", stuck: "stick", stood: "stand",
    spent: "spend", thought: "think", won: "win", wrote: "write", written: "write",
  };
  function wordCandidates(raw) {
    const w = raw.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
    if (!w) return [];
    const c = [w];
    if (IRREG_SINGLE[w]) c.push(IRREG_SINGLE[w]);
    if (w.endsWith("ies") && w.length > 4) c.push(w.slice(0, -3) + "y");
    if (w.endsWith("ied") && w.length > 4) c.push(w.slice(0, -3) + "y");
    if (w.endsWith("es") && w.length > 3) c.push(w.slice(0, -2));
    if (w.endsWith("s") && w.length > 2) c.push(w.slice(0, -1));
    if (w.endsWith("ed") && w.length > 3) {
      c.push(w.slice(0, -2), w.slice(0, -1));
      if (w.length > 4 && w[w.length - 3] === w[w.length - 4]) c.push(w.slice(0, -3));
    }
    if (w.endsWith("ing") && w.length > 4) {
      c.push(w.slice(0, -3), w.slice(0, -3) + "e");
      if (w.length > 5 && w[w.length - 4] === w[w.length - 5]) c.push(w.slice(0, -4));
    }
    if (w.endsWith("er") && w.length > 4) c.push(w.slice(0, -2), w.slice(0, -1));
    if (w.endsWith("est") && w.length > 5) c.push(w.slice(0, -3), w.slice(0, -2));
    return [...new Set(c)];
  }

  // ---------- Audio (phrase mp3, old dictionary mp3, Web Speech API) ----------
  const player = new Audio();
  let blobUrl = null;
  let playingBtn = null;
  let speakingIdx = -1;
  let speakList = [];
  let speakToken = 0;   // a cancelled sentence still reports its end: only the latest run may move on
  // ---------- speed: a rail from 0.7× to 1.5×. Word Stories and Phrase Stories share the choice (same origin). ----------
  // A change while the voice is reading starts again from the sentence it was on, at the new speed.
  const RATE_MIN = 0.7, RATE_MAX = 1.5, RATE_KEY = "stories-rate";
  const toRate = x => Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(x * 10) / 10));
  let rate = toRate(1);
  try { const r = parseFloat(localStorage.getItem(RATE_KEY)); if (r) rate = toRate(r); } catch (e) { /* private mode */ }
  $("rateTicks").innerHTML = Array.from({ length: 9 }, (_, i) => `<button type="button" tabindex="-1" data-r="${(0.7 + i / 10).toFixed(1)}">${(0.7 + i / 10).toFixed(1)}</button>`).join("");
  function showRate(r) {
    $("rate").textContent = r.toFixed(1) + "×";
    $("rateRange").value = r.toFixed(1);
    $("rateRange").setAttribute("aria-valuetext", r.toFixed(1) + " times");
    $("rateTicks").querySelectorAll("button").forEach(b => b.classList.toggle("on", +b.dataset.r === r));
  }
  function setRate(x) {
    const r = toRate(x), changed = r !== rate;
    rate = r;
    showRate(r);
    if (!changed) return;
    try { localStorage.setItem(RATE_KEY, String(r)); } catch (e) { /* private mode: lasts until the page closes */ }
    rateChanged();
  }
  function toggleRail(open) { $("speed").hidden = !open; $("rate").classList.toggle("on", open); $("rate").setAttribute("aria-expanded", String(open)); }
  $("rate").onclick = () => toggleRail($("speed").hidden);
  $("rateRange").oninput = () => showRate(toRate(+$("rateRange").value));   // while dragging: only the number
  $("rateRange").onchange = () => setRate(+$("rateRange").value);           // let go: the voice follows
  $("slower").onclick = () => setRate(rate - 0.1);
  $("faster").onclick = () => setRate(rate + 0.1);
  $("rateTicks").onclick = ev => { const b = ev.target.closest("button"); if (b) setRate(+b.dataset.r); };
  showRate(rate);
  function rateChanged() {
    if (speakingIdx >= 0 && speakList[speakingIdx]) speakFromSentence(speakList[speakingIdx].n);
  }
  function markPlaying(btn) {
    if (playingBtn) playingBtn.classList.remove("playing");
    playingBtn = btn;
    if (btn) btn.classList.add("playing");
  }
  player.addEventListener("ended", () => markPlaying(null));

  function stopSpeak() {
    speakToken++;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    speakingIdx = -1;
    speakList = [];
    document.querySelectorAll(".s.speaking").forEach((x) => x.classList.remove("speaking"));
    $("listenBtn").textContent = "▶ Listen";
    $("listenBtn").classList.remove("on");
    document.body.classList.remove("playing");
  }

  function sayText(text, btn) {
    stopSpeak();
    if (!window.speechSynthesis) { markPlaying(null); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = rate;
    u.onend = () => markPlaying(null);
    u.onerror = () => markPlaying(null);
    markPlaying(btn);
    window.speechSynthesis.speak(u);
  }

  async function playCachedMp3(url, cacheName, fallbackText, btn) {
    stopSpeak();
    player.pause();
    markPlaying(btn);
    let src = url;
    if (window.caches && location.protocol.startsWith("http")) {
      try {
        let res = await caches.match(url);
        if (!res) {
          const r = await fetch(url);
          if (r.ok) { res = r.clone(); caches.open(cacheName).then((c) => c.put(url, r)).catch(() => {}); }
        }
        if (res) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          blobUrl = URL.createObjectURL(await res.blob());
          src = blobUrl;
        }
      } catch {}
    }
    player.onerror = () => sayText(fallbackText, btn);
    player.src = src;
    player.play().catch(() => sayText(fallbackText, btn));
  }

  function playPhraseAudio(e, btn) {
    if (!e.has_audio) { sayText(e.tts || e.p, btn); return; }
    const url = new URL("../audio/" + e.s + ".mp3", location.href).href;
    playCachedMp3(url, PHRASE_AUDIO_CACHE, e.tts || e.p, btn);
  }

  function playOldDictAudio(e, btn) {
    if (!e.s) { sayText(e.w, btn); return; }
    const url = new URL(WORD_DICT_BASE + "audio/" + e.s + ".mp3", location.href).href;
    playCachedMp3(url, WORD_AUDIO_CACHE, e.w, btn);
  }

  function speakFromSentence(startNum) {
    if (!window.speechSynthesis) return;
    stopSpeak();
    const st = STORIES[cur];
    const allSents = [];
    for (const p of st.paras) for (const s of p.sents) allSents.push(s);
    const idx = Math.max(0, allSents.findIndex((s) => s.n >= startNum));
    speakList = allSents.slice(idx);
    if (!speakList.length) return;
    $("listenBtn").textContent = "■ Stop";
    $("listenBtn").classList.add("on");
    document.body.classList.add("playing");
    speakingIdx = 0;
    const my = speakToken;

    function nextSent() {
      if (speakingIdx < 0 || speakingIdx >= speakList.length) { stopSpeak(); return; }
      const s = speakList[speakingIdx];
      document.querySelectorAll(".s.speaking").forEach((x) => x.classList.remove("speaking"));
      const el = document.querySelector(`.s[data-s="${s.n}"]`);
      if (el) {
        el.classList.add("speaking");
        el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      const u = new SpeechSynthesisUtterance(s.en);
      u.lang = "en-US";
      u.rate = rate;
      u.onend = () => { if (my === speakToken && speakingIdx >= 0) { speakingIdx++; nextSent(); } };
      u.onerror = () => { if (my === speakToken) stopSpeak(); };
      window.speechSynthesis.speak(u);
    }
    nextSent();
  }

  // ---------- Rendering stories ----------
  function wrapPlainWords(text, sentNum) {
    return text.replace(/([A-Za-z]+(?:'[A-Za-z]+)?)/g, (m) => `<span class="w" data-s="${sentNum}">${esc(m)}</span>`);
  }

  function renderPhraseSpan(pid, surface, clozeRanges, sentNum) {
    const e = phraseById.get(pid);
    const rareCls = e && e.f === "rare" ? " rare" : "";
    const hint = surface[0] ? surface[0] + "…" : "…";
    // Build inner HTML with <span class="gap"> around blind-spot ranges
    let inner = "";
    let pos = 0;
    const ranges = clozeRanges && clozeRanges.length ? clozeRanges : [[0, surface.length]];
    for (const [a, b] of ranges) {
      if (a > pos) inner += esc(surface.slice(pos, a));
      inner += `<span class="gap">${esc(surface.slice(a, b))}</span>`;
      pos = b;
    }
    if (pos < surface.length) inner += esc(surface.slice(pos));
    return `<span class="ph${rareCls}" data-p="${esc(pid)}" data-s="${sentNum}" data-hint="${esc(hint)}" tabindex="0">${inner}</span>`;
  }

  function sentenceByNum(st, num) {
    for (const p of st.paras) for (const s of p.sents) if (s.n === num) return { s, p };
    return null;
  }

  function renderStory() {
    if (!STORIES.length) { $("main").innerHTML = "<p>No stories yet.</p>"; return; }
    stopSpeak();
    closeSheet();
    const st = STORIES[cur];
    seen.add(st.id);
    localStorage.setItem("pstories-seen", JSON.stringify([...seen]));

    $("pickTitle").textContent = `${st.id} · ${st.title}`;
    $("prev").disabled = cur === 0;
    $("next").disabled = cur === STORIES.length - 1;

    if (!target) {
      try { history.replaceState(null, "", "#" + encodeURIComponent(st.id)); } catch {}
    }

    let html = `<h1>${esc(st.title)}</h1>`;
    html += `<div class="meta">` +
      `<span class="tag">${esc(st.id)}</span>` +
      `<span class="tag">${esc(st.series_name)}</span>` +
      `<span class="tag">${esc(st.level)}</span>` +
      `<span>${st.words} words · ${st.phrases.length} phrases</span>` +
      `</div>`;

    const showParaVi = viMode === "para";
    $("viMode").hidden = !st.paras.some((p) => p.vi); // no translation yet: no VI button
    for (const para of st.paras) {
      let sHtml = "";
      for (let i = 0; i < para.sents.length; i++) {
        const s = para.sents[i];
        let parts = "";
        for (const seg of s.segs) {
          if (seg[0] === "t") parts += wrapPlainWords(seg[1], s.n);
          else parts += renderPhraseSpan(seg[1], seg[2], seg[3], s.n);
        }
        const sentSpan = `<span class="s" data-s="${s.n}">${parts}</span>`;
        const sviHtml = s.vi ? `<span class="svi">${esc(s.vi)}</span>` : "";
        sHtml += `<span class="s-wrap">${sentSpan}${sviHtml}</span>` + (i < para.sents.length - 1 ? " " : "");
      }
      html += `<p data-pi="${para.i}">${sHtml}${para.vi ? `<button type="button" class="vib${showParaVi ? " on" : ""}" data-pi="${para.i}" title="Show/hide paragraph Vietnamese">VI</button>` : ""}</p>`;
      if (para.vi) html += `<div class="pvi" data-pvi="${para.i}"${showParaVi ? "" : " hidden"}>${esc(para.vi)}</div>`;
    }

    // Bottom Phrases section (List | Cards)
    html += `<h2><span>Phrases in this story (${st.phrases.length})</span>` +
      `<span class="wtabs"><button type="button" id="viewList" class="${wordView === "list" ? "on" : ""}">List</button><button type="button" id="viewCards" class="${wordView === "cards" ? "on" : ""}">Cards</button></span>` +
      `<button type="button" id="toggleHideVi" class="${hideViList ? "on" : ""}">${hideViList ? "Show VI" : "Hide VI"}</button></h2>`;
    html += `<p class="keys">Click a phrase (or <kbd>Enter</kbd>) to jump into the story · <kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>Space</kbd> peek meaning · <kbd>Backspace</kbd> return to list</p>`;
    html += `<div><div id="phraseListWrap">${renderBottomPhrases(st)}</div><div class="hbar" id="hbar"></div></div>`;

    html += `<div class="nav">` +
      `<button type="button" id="navPrev" ${cur === 0 ? "disabled" : ""}>← Previous</button>` +
      `<button type="button" id="navNext" ${cur === STORIES.length - 1 ? "disabled" : ""}>Next →</button>` +
      `</div>`;

    $("main").innerHTML = html;
    document.body.classList.toggle("hidevi", hideViList);
    paintOpened();
    applyViModeClass();
    applyClozeClass();

    // Wire bottom controls
    $("viewList").onclick = () => { wordView = "list"; localStorage.setItem("pstories-view", "list"); refreshBottom(); };
    $("viewCards").onclick = () => { wordView = "cards"; localStorage.setItem("pstories-view", "cards"); refreshBottom(); };
    $("toggleHideVi").onclick = () => {
      hideViList = !hideViList;
      localStorage.setItem("pstories-hidevi", hideViList ? "1" : "0");
      document.body.classList.toggle("hidevi", hideViList);
      $("toggleHideVi").classList.toggle("on", hideViList);
      $("toggleHideVi").textContent = hideViList ? "Show VI" : "Hide VI";
    };
    $("navPrev").onclick = () => { if (cur > 0) { cur--; target = null; renderStory(); scrollTo(0, 0); } };
    $("navNext").onclick = () => { if (cur < STORIES.length - 1) { cur++; target = null; renderStory(); scrollTo(0, 0); } };

    // Apply deep-link target (#P01?s=5&p=put-off)
    if (target && target.i === cur) {
      const t = target;
      target = null;
      requestAnimationFrame(() => focusTarget(t));
    }
  }

  function renderBottomPhrases(st) {
    const list = st.phrases.map((id) => phraseById.get(id)).filter(Boolean);
    if (wordView === "cards") {
      return `<div class="wcards">` + list.map((e) => {
        const reg = e.r && e.r !== "neutral" ? `<span class="bd bd-${e.r}">${e.r}</span>` : "";
        const rare = e.f === "rare" ? `<span class="bd bd-rare">rare</span>` : "";
        const hook = e.mn ? `<div class="mn">${window.PhraseHook.inner(e.mn)}</div>` : "";
        return `<article class="wcard nwr" tabindex="0" data-pid="${esc(e.id)}">` +
          `<div class="wc-top">` +
            `<span class="hw" role="button" data-jump="${esc(e.id)}">${esc(e.p)}</span>` +
            `<button type="button" class="play" data-play-p="${esc(e.id)}" aria-label="Listen" title="Listen">🔊</button>` +
            `${e.i ? `<span class="ipa">/${esc(e.i)}/</span>` : ""}` +
            `<span class="wc-tags"><span class="bd">${esc(e.st || e.g)}</span>${reg}${rare}</span>` +
          `</div>` +
          `<div class="vi"><span>${esc(e.vi)}</span></div>` +
          hook +
          `${e.def ? `<div class="def">${esc(e.def)}</div>` : ""}` +
          `${e.alt ? `<div class="alt">↔ <b>${esc(e.alt)}</b></div>` : ""}` +
          `${e.trap ? `<div class="trap"><span class="trap-ic" aria-hidden="true">⚠</span><span>${esc(e.trap)}</span></div>` : ""}` +
          `</article>`;
      }).join("") + `</div>`;
    }
    return `<div class="ptbl-wrap"><table class="ptbl"><thead><tr><th class="col-p">Phrase</th><th class="col-v">Meaning</th></tr></thead><tbody>` + list.map((e) => {
      const reg = e.r && e.r !== "neutral" ? ` · ${e.r}` : "";
      const rare = e.f === "rare" ? ` · rare` : "";
      return `<tr class="nwr" tabindex="0" data-pid="${esc(e.id)}">` +
        `<td class="pw"><div class="pw-top"><span class="pw-txt" role="button" data-jump="${esc(e.id)}">${esc(e.p)}</span><button type="button" class="play-sm" data-play-p="${esc(e.id)}" aria-label="Listen" title="Listen">🔊</button></div><div class="pm">${esc(e.st || e.g)}${esc(reg)}${esc(rare)}</div></td>` +
        `<td class="pvi-c" role="button"><span>${esc(e.vi)}</span></td>` +
        `</tr>`;
    }).join("") + `</tbody></table></div>`;
  }

  function refreshBottom() {
    $("phraseListWrap").innerHTML = renderBottomPhrases(STORIES[cur]);
    paintOpened();
    $("viewList").classList.toggle("on", wordView === "list");
    $("viewCards").classList.toggle("on", wordView === "cards");
  }

  // ---------- Hide VI: opened (remembered) and closed (not yet) cards ----------
  const listRows = () => [...document.querySelectorAll("#phraseListWrap .nwr")];
  let lastNext = null;   // the card the "Chưa nhớ" button went to
  function paintOpened() {
    const open = new Set(opened[STORIES[cur].id] || []);
    const rows = listRows();
    rows.forEach((r) => r.classList.toggle("peek", open.has(r.dataset.pid)));
    const left = rows.filter((r) => !r.classList.contains("peek")).length;
    $("hbar").innerHTML = `<span class="hs"><b class="ok">✓ ${rows.length - left}</b>` + (left ? ` · <b class="todo">${left} chưa nhớ</b>` : ` · nhớ hết rồi`) + `</span>` +
      (left < rows.length ? `<button type="button" data-h="reset">Ẩn lại hết</button>` : "") +
      (left ? `<button type="button" class="hn" data-h="next">Chưa nhớ ↓</button>` : "");
  }
  function toggleOpened(row) {
    if (!row || !hideViList) return;
    const id = STORIES[cur].id, open = new Set(opened[id] || []);
    if (!open.delete(row.dataset.pid)) open.add(row.dataset.pid);
    opened[id] = [...open];
    localStorage.setItem("pstories-open", JSON.stringify(opened));
    paintOpened();
  }
  function blink(row) {
    row.classList.remove("blink");
    requestAnimationFrame(() => { row.scrollIntoView({ block: "center" }); row.classList.add("blink"); });
  }
  // the next card still closed: after the last one this button showed, or the first one below the header; then from the top again
  function nextClosed() {
    const rows = listRows(), left = rows.filter((r) => !r.classList.contains("peek"));
    if (!left.length) return;
    const top = document.querySelector("header").offsetHeight;
    const seenNow = (r) => { const b = r.getBoundingClientRect(); return b.bottom > top && b.top < innerHeight; };
    const at = lastNext && lastNext.isConnected && seenNow(lastNext) ? rows.indexOf(lastNext) : -1;
    const next = at >= 0 ? left.find((r) => rows.indexOf(r) > at) : left.find((r) => r.getBoundingClientRect().top > top);
    lastNext = next || left[0];
    blink(lastNext);
  }
  function hideAllAgain() {
    const id = STORIES[cur].id, n = (opened[id] || []).length;
    if (n > 3 && !confirm(`Ẩn lại hết ${n} cụm đã mở?`)) return;
    delete opened[id];
    localStorage.setItem("pstories-open", JSON.stringify(opened));
    lastNext = null;
    paintOpened();
    const first = listRows()[0];
    if (first) blink(first);
  }

  function focusTarget(t) {
    if (t.s) {
      const sEl = document.querySelector(`.s[data-s="${t.s}"]`);
      if (sEl) {
        sEl.classList.add("target");
        sEl.scrollIntoView({ block: "center" });
      }
    }
    if (t.p) {
      const sel = t.s ? `.s[data-s="${t.s}"] .ph[data-p="${CSS.escape(t.p)}"]` : `.ph[data-p="${CSS.escape(t.p)}"]`;
      const pEl = document.querySelector(sel) || document.querySelector(`.ph[data-p="${CSS.escape(t.p)}"]`);
      if (pEl) {
        pEl.classList.add("shown", "flash");
        pEl.scrollIntoView({ block: "center" });
        showPhrase(t.p, pEl, +(pEl.dataset.s || t.s || 0), false);
      }
    } else if (t.w) {
      const scope = t.s ? document.querySelector(`.s[data-s="${t.s}"]`) : $("main");
      const want = t.w.toLowerCase();
      const wEl = scope && [...scope.querySelectorAll(".w, .ph")].find((x) => x.textContent.toLowerCase().includes(want));
      if (wEl) {
        wEl.classList.add("flash");
        wEl.scrollIntoView({ block: "center" });
      }
    }
  }

  // ---------- Lookup Sheet ----------
  const sheet = $("sheet");
  const sheetBody = $("sheetBody");
  function closeSheet() {
    sheet.hidden = true;
    document.body.classList.remove("sheet-open");
    document.querySelectorAll(".picked").forEach((x) => x.classList.remove("picked"));
    sheetContext = null;
  }
  $("sheetX").onclick = closeSheet;

  function openSheet(html, el) {
    sheetBody.innerHTML = html;
    sheet.hidden = false;
    sheet.scrollTop = 0;
    document.body.classList.add("sheet-open");
    if (el) {
      requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const top = innerHeight - sheet.offsetHeight;
        if (r.bottom > top - 16) scrollBy(0, r.bottom - top + 60);
      });
    }
  }

  function showPhrase(pid, el, sentNum, autoplay) {
    const e = phraseById.get(pid);
    if (!e) return;
    sheetContext = { kind: "phrase", pid, el, sentNum };
    document.querySelectorAll(".picked").forEach((x) => x.classList.remove("picked"));
    if (el) el.classList.add("picked");

    const reg = e.r && e.r !== "neutral" ? `<span class="bd bd-${e.r}">${e.r}</span>` : "";
    const rare = e.f === "rare" ? `<span class="bd bd-rare">rare</span>` : "";
    const hook = e.mn ? `<div class="mn">${window.PhraseHook.inner(e.mn)}</div>` : "";
    const cam = "https://dictionary.cambridge.org/dictionary/english/" + encodeURIComponent((e.tts || e.p).toLowerCase().replace(/\s+/g, "-"));
    const compWords = [...new Set((e.tts || e.p).toLowerCase().match(/[a-z]+/g) || [])].filter((w) => w.length > 2 && !STOPWORDS.has(w)).slice(0, 3);
    const compLinks = compWords.map((w) => ext(WORD_DICT_PAGE + "#q=" + encodeURIComponent(w), "Word: " + w)).join("");

    const otherOcc = (e.occ || []).filter((o) => o.sid !== STORIES[cur].id);
    const alsoHtml = otherOcc.length ? `<div class="alt">Also in: ${otherOcc.map((o) => `<button type="button" data-go-story="${esc(o.sid)}" data-go-s="${o.n}" data-go-p="${esc(e.id)}">${esc(o.sid)}</button>`).join(" ")}</div>` : "";

    const html = `<div class="ent">` +
      `<div class="hd"><span class="hw">${esc(e.p)}</span>` +
      (e.i ? `<span class="ipa">/${esc(e.i)}/</span>` : "") +
      `<button type="button" class="play" id="sheetPlayP" aria-label="Listen">🔊</button>` +
      `<span class="bd">${esc(e.st || e.g)}</span>${reg}${rare}</div>` +
      `<div class="vi">${esc(e.vi)}</div>` +
      hook +
      (e.def ? `<div class="def">${esc(e.def)}</div>` : "") +
      (e.ex ? `<div class="ex">${esc(e.ex)}</div>` : "") +
      (e.alt ? `<div class="alt">↔ <b>${esc(e.alt)}</b></div>` : "") +
      (e.trap ? `<div class="trap"><span class="trap-ic" aria-hidden="true">⚠</span><span>${esc(e.trap)}</span></div>` : "") +
      alsoHtml +
      `<div class="more"><a href="${PHRASE_DICT_PAGE}#p=${encodeURIComponent(e.id)}">Phrase Dictionary</a>${ext(cam, "Cambridge")}${compLinks}</div>` +
      `</div>`;

    openSheet(html, el);
    const pb = $("sheetPlayP");
    if (pb) {
      pb.onclick = () => playPhraseAudio(e, pb);
      if (autoplay) playPhraseAudio(e, pb);
    }
  }

  function showWord(word, el, sentNum, autoplay) {
    sheetContext = { kind: "word", word, el, sentNum };
    document.querySelectorAll(".picked").forEach((x) => x.classList.remove("picked"));
    if (el) el.classList.add("picked");

    let entries = [];
    if (wordDict) {
      for (const cand of wordCandidates(word)) {
        if (wordDict.has(cand)) { entries = wordDict.get(cand); break; }
      }
    }

    let html = "";
    if (!entries.length) {
      const cam = "https://dictionary.cambridge.org/dictionary/english/" + encodeURIComponent(word.toLowerCase());
      const note = wordDictState === "loading" ? "Loading 8,662-word dictionary..." : "Not found in your 8,662-word dictionary.";
      html = `<div class="ent"><div class="hd"><span class="hw">${esc(word)}</span></div>` +
        `<div class="def">${note}</div>` +
        `<div class="more">${ext(WORD_DICT_PAGE + "#q=" + encodeURIComponent(word), "Search Words Dict")}${ext(cam, "Cambridge")}</div></div>`;
    } else {
      html = entries.slice(0, 3).map((e, idx) => {
        const from = word.toLowerCase() !== e.w.toLowerCase() ? `<span class="ipa">${esc(word)} → ${esc(e.w)}</span>` : "";
        const hook = e.h ? `<div class="mn">${e.h.map(([c, g]) => `<b>${esc(c)}</b> <i>${esc(g)}</i>`).join(" · ")} → ${esc(e.ht)}</div>` : "";
        const cam = "https://dictionary.cambridge.org/dictionary/english/" + encodeURIComponent(e.w.toLowerCase());
        return `<div class="ent"><div class="hd"><span class="hw">${esc(e.w)}</span>` +
          (e.i ? `<span class="ipa">/${esc(e.i)}/</span>` : "") +
          (e.p ? `<span class="bd">${esc(e.p)}</span>` : "") +
          `<button type="button" class="play" data-old-e="${idx}" aria-label="Listen">🔊</button>${from}</div>` +
          (e.vi ? `<div class="vi">${esc(e.vi)}</div>` : "") + hook +
          (e.def ? `<div class="def">${esc(e.def)}</div>` : "") +
          (e.x ? `<div class="ex">${esc(e.x)}</div>` : "") +
          `<div class="more">${e.u ? `<span>${esc(e.u)}${e.g ? " · p." + e.g : ""}</span>` : ""}` +
          `${ext(WORD_DICT_PAGE + "#q=" + encodeURIComponent(e.w), "Words Dictionary")}${ext(cam, "Cambridge")}</div></div>`;
      }).join("");
    }
    openSheet(html, el);

    sheetBody.querySelectorAll("[data-old-e]").forEach((btn) => {
      const ent = entries[+btn.dataset.oldE];
      btn.onclick = () => playOldDictAudio(ent, btn);
    });
    if (autoplay && entries.length) {
      const firstBtn = sheetBody.querySelector("[data-old-e='0']");
      if (firstBtn) playOldDictAudio(entries[0], firstBtn);
    }
  }

  // ---------- Interactions in main story ----------
  $("main").addEventListener("click", (ev) => {
    // Paragraph VI button
    const vib = ev.target.closest(".vib");
    if (vib) {
      const pi = vib.dataset.pi;
      const box = document.querySelector(`.pvi[data-pvi="${pi}"]`);
      if (box) {
        box.hidden = !box.hidden;
        vib.classList.toggle("on", !box.hidden);
      }
      return;
    }

    // Bottom phrase list: play button
    const playP = ev.target.closest("[data-play-p]");
    if (playP) {
      const e = phraseById.get(playP.dataset.playP);
      if (e) playPhraseAudio(e, playP);
      return;
    }

    // Bottom phrase list: jump up into story
    const jumpEl = ev.target.closest("[data-jump]");
    if (jumpEl) {
      const pid = jumpEl.dataset.jump;
      backRow = jumpEl.closest(".nwr");
      $("backBtn").hidden = false;
      const ph = document.querySelector(`.ph[data-p="${CSS.escape(pid)}"]`);
      if (ph) {
        ph.classList.add("shown");
        ph.classList.remove("flash");
        requestAnimationFrame(() => { ph.scrollIntoView({ block: "center" }); ph.classList.add("flash"); });
        showPhrase(pid, ph, +(ph.dataset.s || 0), true);
      }
      return;
    }

    // Bottom list: click meaning cell or card in Hide VI mode to peek
    const hb = ev.target.closest("[data-h]");
    if (hb) { if (hb.dataset.h === "next") nextClosed(); else hideAllAgain(); return; }
    const peekCell = ev.target.closest("td.pvi-c");
    if (peekCell && hideViList) { toggleOpened(peekCell.closest(".nwr")); return; }
    const peekCard = ev.target.closest(".wcard");
    if (peekCard && hideViList && !ev.target.closest("button, [data-jump]")) { toggleOpened(peekCard); return; }

    // Listen tap mode: tapping a sentence reads from that sentence
    if (listenMode) {
      const sEl = ev.target.closest(".s[data-s]");
      if (sEl) { speakFromSentence(+sEl.dataset.s); return; }
    }

    // Tapping a marked phrase
    const ph = ev.target.closest(".ph");
    if (ph) {
      if (clozeMode !== "read" && !ph.classList.contains("shown")) {
        ph.classList.add("shown");
        return;
      }
      showPhrase(ph.dataset.p, ph, +ph.dataset.s, true);
      return;
    }

    // Tapping any regular single word -> 8,662-word dictionary (autoplay Jon's cached audio)
    const wEl = ev.target.closest(".w");
    if (wEl) {
      showWord(wEl.textContent, wEl, +wEl.dataset.s, true);
    }
  });

  // Keyboard navigation in bottom list (↑ ↓ Space Enter Backspace)
  $("main").addEventListener("keydown", (ev) => {
    const row = ev.target.closest(".nwr");
    if (!row) return;
    const rows = [...document.querySelectorAll(".nwr")];
    const i = rows.indexOf(row);
    if (ev.key === "ArrowDown" && i < rows.length - 1) { ev.preventDefault(); rows[i + 1].focus(); }
    else if (ev.key === "ArrowUp" && i > 0) { ev.preventDefault(); rows[i - 1].focus(); }
    else if (ev.key === " ") {
      ev.preventDefault();
      toggleOpened(row);
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const j = row.querySelector("[data-jump]");
      if (j) j.click();
    }
  });

  function goBack() {
    if (!backRow || !backRow.isConnected) { $("backBtn").hidden = true; return false; }
    const r = backRow;
    backRow = null;
    $("backBtn").hidden = true;
    closeSheet();
    blink(r);
    r.focus({ preventScroll: true });
    return true;
  }
  $("backBtn").onclick = goBack;
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      if (!$("lib").hidden) closeLib();
      else if (!sheet.hidden) closeSheet();
    } else if (ev.key === "Backspace" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      if (goBack()) ev.preventDefault();
    }
  });

  // Sheet clicks: external links in reused side window, or jump to another story
  sheetBody.addEventListener("click", (ev) => {
    const a = ev.target.closest("a[data-win]");
    if (a && isDesktop() && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
      ev.preventDefault();
      openSide(a.href, a.dataset.win);
      return;
    }
    const go = ev.target.closest("[data-go-story]");
    if (go) {
      const idx = STORIES.findIndex((s) => s.id === go.dataset.goStory);
      if (idx >= 0) {
        cur = idx;
        target = { i: idx, s: +go.dataset.goS || 0, p: go.dataset.goP || "" };
        renderStory();
      }
    }
  });

  // ---------- Header controls ----------
  function applyClozeClass() {
    document.body.classList.toggle("cloze-blind", clozeMode === "blind");
    document.body.classList.toggle("cloze-full", clozeMode === "full");
    $("modeRead").classList.toggle("on", clozeMode === "read");
    $("modeBlind").classList.toggle("on", clozeMode === "blind");
    $("modeFull").classList.toggle("on", clozeMode === "full");
  }
  function setCloze(mode) {
    clozeMode = mode;
    document.querySelectorAll(".ph.shown").forEach((x) => x.classList.remove("shown"));
    applyClozeClass();
    closeSheet();
  }
  $("modeRead").onclick = () => setCloze("read");
  $("modeBlind").onclick = () => setCloze("blind");
  $("modeFull").onclick = () => setCloze("full");

  function applyViModeClass() {
    document.body.classList.toggle("vi-sent", viMode === "sent");
    const label = viMode === "off" ? "VI: off" : viMode === "para" ? "VI: para" : "VI: sent";
    $("viMode").textContent = label;
    $("viMode").classList.toggle("on", viMode !== "off");
    document.querySelectorAll(".pvi").forEach((el) => { el.hidden = viMode !== "para"; });
    document.querySelectorAll(".vib").forEach((b) => b.classList.toggle("on", viMode === "para"));
  }
  $("viMode").onclick = () => {
    viMode = viMode === "off" ? "para" : viMode === "para" ? "sent" : "off";
    localStorage.setItem("pstories-vi", viMode);
    applyViModeClass();
  };

  function applyTapMode() {
    document.body.classList.toggle("listen", listenMode);
    $("tapMode").textContent = listenMode ? "Tap: listen 🎧" : "Tap: look up";
    $("tapMode").classList.toggle("on", listenMode);
    if (!listenMode) stopSpeak();
  }
  $("tapMode").onclick = () => {
    listenMode = !listenMode;
    localStorage.setItem("pstories-tap", listenMode ? "listen" : "lookup");
    applyTapMode();
  };
  applyTapMode();

  $("listenBtn").onclick = () => {
    if (speakingIdx >= 0) stopSpeak();
    else speakFromSentence(1);
  };

  $("prev").onclick = () => { if (cur > 0) { cur--; target = null; renderStory(); scrollTo(0, 0); } };
  $("next").onclick = () => { if (cur < STORIES.length - 1) { cur++; target = null; renderStory(); scrollTo(0, 0); } };

  // ---------- Story Picker Modal ----------
  const lib = $("lib");
  let libSeries = "all";
  function drawLib() {
    const tabs = [{ id: "all", name: "All" }, ...SERIES];
    $("libTabs").innerHTML = tabs.map((se) => {
      const n = se.id === "all" ? STORIES.length : STORIES.filter((s) => s.series === se.id).length;
      return `<button type="button" data-se="${esc(se.id)}" class="${se.id === libSeries ? "on" : ""}">${esc(se.name)} (${n})</button>`;
    }).join("");
    const q = fold($("libQ").value.trim());
    const rows = STORIES.map((s, i) => [s, i]).filter(([s]) => {
      if (libSeries !== "all" && s.series !== libSeries) return false;
      if (!q) return true;
      if (fold(s.id).includes(q) || fold(s.title).includes(q) || fold(s.topic).includes(q)) return true;
      return s.phrases.some((pid) => {
        const e = phraseById.get(pid);
        return e && (fold(e.p).includes(q) || fold(e.vi).includes(q));
      });
    });
    $("libList").innerHTML = rows.length ? rows.map(([s, i]) =>
      `<button type="button" class="it${i === cur ? " cur" : ""}" data-i="${i}">` +
      `<span class="id">${esc(s.id)}</span>` +
      `<span class="tt"><b>${esc(s.title)}</b><small>${esc(s.topic)} · ${esc(s.level)} · ${s.phrases.length} phrases</small></span>` +
      `<span class="ck">${seen.has(s.id) ? "✓" : ""}</span></button>`
    ).join("") : `<div style="padding:20px;color:var(--muted)">No matching stories.</div>`;
  }
  function openLib() {
    $("libQ").value = "";
    lib.hidden = false;
    drawLib();
    const curBtn = $("libList").querySelector(".it.cur");
    if (curBtn) curBtn.scrollIntoView({ block: "center" });
    if (window.matchMedia("(hover: hover)").matches) $("libQ").focus();
  }
  function closeLib() { lib.hidden = true; }
  $("pick").onclick = openLib;
  $("libX").onclick = closeLib;
  lib.addEventListener("click", (ev) => { if (ev.target === lib) closeLib(); });
  $("libTabs").addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (b) { libSeries = b.dataset.se; drawLib(); } });
  $("libQ").oninput = drawLib;
  $("libList").addEventListener("click", (ev) => {
    const it = ev.target.closest(".it");
    if (!it) return;
    closeLib();
    cur = +it.dataset.i;
    target = null;
    renderStory();
    scrollTo(0, 0);
  });

  // ---------- Deep link parsing (#P01?s=5&p=put-off) ----------
  function parseHash() {
    const h = location.hash.slice(1);
    if (!h) return null;
    const [rawId, qs] = h.split("?");
    const id = decodeURIComponent(rawId);
    const i = STORIES.findIndex((s) => s.id.toLowerCase() === id.toLowerCase());
    if (i < 0) return null;
    const params = new URLSearchParams(qs || "");
    return { i, s: +(params.get("s") || 0), p: params.get("p") || "", w: params.get("w") || "" };
  }
  window.addEventListener("hashchange", () => {
    const t = parseHash();
    if (!t) return;
    cur = t.i;
    target = t;
    renderStory();
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  }

  const init = parseHash();
  if (init) { cur = init.i; target = init; }
  renderStory();
})();
