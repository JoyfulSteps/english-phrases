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
  const WORD_AUDIO = ON_WEB ? "/english-words-dictionary/audio/" : "../../../typing-app/exports/dictionary/site/audio/";

  const TOOLKIT = DATA.toolkit || [];
  const SCALES = DATA.scales || [];
  const WORD_STORIES_PAGE = ON_WEB ? "/word-stories/" : "../../../stories/index.html";
  const GRAMMAR_PAGE = "https://joyfulsteps.github.io/ielts-grammar-cards/#";
  const WRITING_PAGE = "https://joyfulsteps.github.io/ielts-writing-cards/#";

  // "What you want to say": the main way into the list
  const FN = {
    op: "Nêu ý kiến", agr: "Đồng ý, phản đối", sure: "Mức chắc chắn", why: "Nguyên nhân", res: "Kết quả, ảnh hưởng",
    but: "Đối lập, nhượng bộ", cmp: "So sánh", num: "Số liệu, xu hướng", amt: "Số lượng, mức độ", eg: "Ví dụ, nhấn mạnh",
    seq: "Thêm ý, chuyển ý", prob: "Vấn đề, tác hại", fix: "Giải pháp, hành động", good: "Lợi ích, vai trò", chg: "Thay đổi",
    talk: "Giữ nhịp nói", time: "Thời gian, tần suất", feel: "Cảm xúc, sở thích", ppl: "Con người, quan hệ", loc: "Nơi chốn, chỉ đường",
    goal: "Mục tiêu, quyết định", day: "Việc hằng ngày", know: "Học và hiểu", work: "Công việc, tiền bạc", name: "Tên gọi theo chủ đề",
  };
  const FN_GROUPS = [
    ["Lập luận", ["op", "agr", "sure", "why", "res", "but", "cmp", "eg", "seq"]],
    ["Task 1, Task 2", ["num", "amt", "prob", "fix", "good", "chg"]],
    ["Nói chuyện, đời sống", ["talk", "time", "feel", "ppl", "loc", "goal", "day", "know", "work"]],
    ["Khác", ["name"]],
  ];
  const COURSE = { V: "Voca", S: "Speaking", W: "Writing", G: "Grammar", L: "Listening", R: "Reading" };
  const SKILL = { S: "Speaking", W: "Writing", L: "Listening", R: "Reading" };
  const SUBTYPE_LABELS = {
    sep: "pv · sep",
    insep: "pv · insep",
    "3-part": "pv · 3-part",
    linking: "linking",
    hedging: "hedging",
    speaking: "speaking",
    task1: "task 1",
    idiom: "idiom",
    signpost: "signpost",
    directions: "directions",
    pattern: "pattern",
  };
  const STOPWORDS = new Set(["a", "an", "the", "to", "of", "in", "on", "at", "for", "with", "by", "as", "it", "be", "that", "this", "sth", "sb", "one's", "your", "i'm", "is", "are", "from", "up", "down", "out", "off"]);

  // State
  let showAllVi = store.get("viAll", false);
  let textSize = store.get("size", 15);
  let saved = new Set(store.get("saved", []));
  const openVi = new Set();
  const openStories = new Set();
  const openMore = new Set();
  const openWays = new Set();

  const TABS = ["learn", "phrases", "words", "patterns", "scales"];
  let tab = store.get("tab", "learn");
  if (!TABS.includes(tab)) tab = "learn";
  let curSet = null;            // an open starter set on the Learn tab
  const FILTERS = { fFn: "fn", fTier: "tier", fSkill: "skill", fGroup: "group", fTopic: "topic", fReg: "reg", fSrc: "src", fLink: "link" };
  const cur = { fn: "all", tier: "all", skill: "all", group: "all", topic: "all", reg: "all", src: "all", link: "all" };
  let savedOnly = false;
  let recall = store.get("recallOn", false);       // VI→EN: English hidden, open = remembered
  const known = new Set(store.get("recall", []));  // ids opened in VI→EN; nothing is ever removed from a list

  // Each tab keeps its own place: search, filters, lot, the card at the top of the screen.
  // view[tab] = { q, f: {filters}, saved, set, lot (0 = no lots), anchor, off, qa, qoff, round }
  const LOT = 50;
  const view = store.get("view", {});
  const vw = (t = tab) => view[t] || (view[t] = {});
  let viewTimer = 0;
  function saveView(now) {
    clearTimeout(viewTimer);
    if (now) store.set("view", view);
    else viewTimer = setTimeout(() => store.set("view", view), 500);
  }
  // Cards that have been on screen ("lướt qua"): counted per list, cleared only by "Lượt mới"
  const seen = new Set(store.get("seen", []));
  let seenTimer = 0;
  function saveSeen(now) {
    clearTimeout(seenTimer);
    if (now) store.set("seen", [...seen]);
    else seenTimer = setTimeout(() => store.set("seen", [...seen]), 1200);
  }
  const nf = (n) => n.toLocaleString("vi-VN");
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  // Populate topic select dynamically
  $("fFn").innerHTML = `<option value="all">Muốn nói gì?</option>` + FN_GROUPS.map(([label, ks]) =>
    `<optgroup label="${label}">${ks.map((k) => `<option value="${k}">${FN[k]}</option>`).join("")}</optgroup>`).join("");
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

  async function playPhrase(e, btn, example) {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    player.pause();
    const say = example ? e.ex : e.tts || e.p;
    if (example ? !e.exa : !e.has_audio && !e.wa) {
      speakTTS(say, btn);
      return;
    }
    markPlaying(btn);
    const url = new URL(!example && e.wa ? WORD_AUDIO + e.wa + ".mp3" : "../audio/" + (example ? "ex/" + e.id : e.s) + ".mp3", location.href).href;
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
    player.onerror = () => speakTTS(say, btn);
    player.src = src;
    player.play().catch((err) => { if (!err || err.name !== "AbortError") speakTTS(say, btn); });
  }

  // "Other ways" of one card are often a card of their own: those are links
  const byText = new Map();
  items.forEach((e, i) => { const k = window.PhraseSearch.cleanPhrase(e.p); if (!byText.has(k)) byText.set(k, i); });

  // Everything the cards say around a phrase: other ways, what it goes with, what it replaces
  const WAYS = [["al", "Cách khác", 4], ["go", "Đi với", 4], ["op", "Trái nghĩa", 3], ["gr", "Cùng nhóm", 4], ["b5", "Thay cho", 3]];
  // A phrase name that has its own entry opens it on top (goto); a word that has none opens the Words dictionary.
  function phraseLink(text, self, cls) {
    const i = byText.get(window.PhraseSearch.cleanPhrase(text));
    if (i !== undefined && items[i].id !== self) return `<button type="button" class="${cls || ""}" data-a="goto" data-id="${esc(items[i].id)}">${esc(text)}</button>`;
    return "";
  }
  // The formal / spoken pair ("postpone (formal)", "determine / solve (formal)"): every part is a link
  function altHtml(e) {
    const note = /\(([^)]*)\)\s*$/.exec(e.alt);
    const body = note ? e.alt.slice(0, note.index).trim() : e.alt;
    const parts = body.split(/\s*\/\s*/).map((x) => phraseLink(x, e.id, "alt") ||
      `<a class="alt" href="${esc(WORD_DICT_PAGE + "#q=" + encodeURIComponent(x))}" target="_blank" rel="noopener" data-win="ws_dict" title="Tra trong Words">${esc(x)}</a>`);
    return parts.join(" / ") + (note ? ` <span class="altn">(${esc(note[1])})</span>` : "");
  }
  function waysHtml(e, show) {
    const rows = WAYS.filter(([f]) => e[f] && e[f].length || (f === "al" && e.alt));
    if (!rows.length) return "";
    const fold = window.PhraseSearch.fold;
    const q = fold($("q").value);
    const open = openWays.has(e.id);
    let hidden = 0;
    const html = rows.map(([f, label, n]) => {
      const vi = e[f + "v"] || [];
      const list = (e[f] || []).map((x, k) => {
        const i = f === "b5" ? undefined : byText.get(window.PhraseSearch.cleanPhrase(x));
        const hitVi = q.length > 2 && vi[k] && fold(vi[k]).includes(q);   // found by its Vietnamese: show that meaning
        const hit = hitVi || (q.length > 2 && fold(x).includes(q));
        const name = i !== undefined && items[i].id !== e.id ? `<button type="button" data-a="goto" data-id="${esc(items[i].id)}">${esc(x)}</button>` : `<span>${esc(x)}</span>`;
        const mean = vi[k] ? ` <span class="wv"${hitVi ? "" : ` data-vi="${esc(e.id)}"${show ? "" : " hidden"}`}>${esc(vi[k])}</span>` : "";
        return { hit, html: `<span class="wi">${name}${mean}</span>` };
      });
      list.sort((x, y) => y.hit - x.hit);   // what the search found comes first, the rest keeps its order
      const out = list.map((x) => x.html);
      if (f === "al" && e.alt) out.unshift(`<span class="wi">${altHtml(e)}${e.altv ? ` <span class="wv" data-vi="${esc(e.id)}"${show ? "" : " hidden"}>${esc(e.altv)}</span>` : ""}</span>`);
      if (!open && out.length > n) hidden += out.length - n;
      return `<div class="way way-${f}"><i>${label}</i> ${(open ? out : out.slice(0, n)).join("")}</div>`;
    }).join("");
    const btn = hidden || open ? `<button type="button" class="wmore" data-a="ways" data-id="${esc(e.id)}">${open ? "Thu gọn" : `+ ${hidden} nữa`}</button>` : "";
    return `<div class="ways">${html}${btn}</div>`;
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
    return `<div class="mn" data-vi="${esc(e.id)}"${show ? "" : " hidden"}>${window.PhraseHook.inner(e.mn, (x) => phraseLink(x, e.id, "fam"))}</div>`;
  }

  function storiesHtml(e) {
    const occ = e.occ || [];
    if (!occ.length) return `<div class="st"><div class="sth">Not in any story yet.</div></div>`;
    const rows = occ.map((o) => {
      const href = o.x
        ? `${WORD_STORIES_PAGE}#${encodeURIComponent(o.sid)}?s=${o.n}&w=${encodeURIComponent(o.w)}`
        : `${STORIES_PAGE}#${encodeURIComponent(o.sid)}?s=${o.n}&p=${encodeURIComponent(e.id)}`;
      return `<a class="sl" href="${href}"><span class="sid">${esc(o.sid)}</span>${highlightSurface(o.en, o.sf)}${o.vi ? `<span class="sl-vi">${esc(o.vi)}</span>` : ""}</a>`;
    }).join("");
    return `<div class="st"><div class="sth">In <b>${occ.length}</b> ${occ.length === 1 ? "story sentence" : "story sentences"}:</div>${rows}</div>`;
  }

  // Cards and lessons the phrase comes from: one short line. A course with one card links straight to it;
  // a course with several shows "×3" and opens the list only when tapped. Every code opens that card on its own site.
  const CARD_SITE = {
    V: "https://joyfulsteps.github.io/ielts-voca-cards/#", S: "https://joyfulsteps.github.io/ielts-speaking-cards/#",
    L: "https://joyfulsteps.github.io/ielts-listening-cards/#", R: "https://joyfulsteps.github.io/ielts-reading-cards/#",
    G: GRAMMAR_PAGE, W: WRITING_PAGE,
  };
  const openRefs = new Set();   // "<id>:<course>" lists that are open
  // A lesson code (S-B06, or W07B26 for Grammar) means the phrase is in the lesson text but on no card: no link, just "bài 6"
  const lessonOf = (c, r) => { const m = /^[SLR]-B(\d\d)$/.exec(r) || (c === "G" && /^W\d\dB(\d\d)$/.exec(r)); return m ? `bài ${+m[1]}` : c === "W" && /^(W\d+D\d+|W00)$/.test(r) ? `bài ${r}` : ""; };
  const refLink = (c, r) => lessonOf(c, r)
    ? `<span class="rl" title="Có trong bài học, không có trên thẻ">${lessonOf(c, r)}</span>`
    : `<a href="${esc(CARD_SITE[c] + encodeURIComponent(r))}" target="_blank" rel="noopener" data-win="ws_card">${esc(r)}</a>`;
  function refsLine(e, list, label, f) {
    if (!list || !list.length) return "";
    const by = {};
    for (const r of list) (by[window.PhraseSearch.courseOf(r)] ||= []).push(r);
    let lists = "";
    const parts = Object.keys(COURSE).filter((c) => by[c]).map((c) => {
      const rs = by[c];
      if (rs.length === 1) return `<span class="rg"><b>${COURSE[c]}</b> ${refLink(c, rs[0])}</span>`;
      const on = openRefs.has(`${e.id}:${f}:${c}`);
      if (on) lists += `<div class="rlist"><b>${COURSE[c]}</b> ${rs.map((r) => refLink(c, r)).join(" · ")}</div>`;
      return `<button type="button" class="rg${on ? " on" : ""}" data-a="refs" data-id="${esc(e.id)}" data-f="${f}" data-c="${c}"><b>${COURSE[c]}</b> ×${rs.length} ${on ? "▴" : "›"}</button>`;
    });
    return `<div class="refs${f === "men" ? " men" : ""}"><i>${label}</i> ${parts.join(" · ")}${lists}</div>`;
  }
  // "Thẻ gốc": the cards the phrase was taken from. "Có nhắc ở": cards that only mention it (no card of its own).
  const refsHtml = (e) => refsLine(e, e.refs, "Thẻ gốc", "refs") + refsLine(e, e.men, "Có nhắc ở", "men");

  function whereHtml(e) {
    const names = (s) => [...(s || "")].map((k) => SKILL[k]).join(", ");
    const bits = [];
    if (e.use) bits.push(`Use in <b>${names(e.use)}</b>`);
    if (e.spot) bits.push(`Spot in <b>${names(e.spot)}</b>`);
    if (e.real) bits.push(`<b>${e.real}</b>× in real texts`);
    return bits.length ? `<div class="where">${bits.join(" · ")}</div>` : "";
  }

  // [S + V] slots stand out in a pattern; [sb] [sth] stay quiet in a phrase
  const nameHtml = (e) => (e.g === "pat" ? esc(e.p).replace(/\[([^\]]*)\]/g, '<i class="slot">$1</i>') : esc(e.p));

  function moreHtml(e) {
    if (e.g === "word") return refsHtml(e) + `<div class="acts"><a href="${esc(WORD_DICT_PAGE + "#q=" + encodeURIComponent(e.p))}" target="_blank" rel="noopener" data-win="ws_dict">Word dictionary</a><button type="button" data-a="copy" data-id="${esc(e.id)}">Copy for AI</button></div>`;
    if (e.g === "pat") return whereHtml(e) + `<div class="acts"><button type="button" data-a="copy" data-id="${esc(e.id)}">Copy for AI</button></div>`;
    const cam = "https://dictionary.cambridge.org/dictionary/english/" + encodeURIComponent((e.tts || e.p).toLowerCase().replace(/\s+/g, "-"));
    const gt = "https://translate.google.com/?sl=en&tl=vi&op=translate&text=" + encodeURIComponent(e.ex || e.tts || e.p);
    // Component word links into the 8,662-word dictionary
    const compWords = [...new Set((e.tts || e.p).toLowerCase().match(/[a-z]+/g) || [])].filter((w) => w.length > 2 && !STOPWORDS.has(w)).slice(0, 3);
    const wordLinks = compWords.map((w) => `<a href="${esc(WORD_DICT_PAGE + "#q=" + encodeURIComponent(w))}" target="_blank" rel="noopener" data-win="ws_dict">Word: ${esc(w)}</a>`).join("");
    return whereHtml(e) + refsHtml(e) + `<div class="acts">` +
      `<a href="${esc(cam)}" target="_blank" rel="noopener" data-win="ws_cam">Cambridge</a>` +
      `<a href="${esc(gt)}" target="_blank" rel="noopener" data-win="ws_gt">Google Translate</a>` +
      wordLinks +
      `<button type="button" data-a="copy" data-id="${esc(e.id)}">Copy for AI</button>` +
      `</div>`;
  }

  // VI→EN card: Vietnamese and first letters only; a tap opens it and marks it as remembered
  function hintHtml(e) {
    const bare = e.p.replace(/\[[^\]]*\]/g, " … ").replace(/\s+/g, " ").trim();
    return esc(bare).replace(/[A-Za-z][A-Za-z'’-]*/g, (w) => `${w[0]}<u>${"_".repeat(Math.min(w.length - 1, 7))}</u>`);
  }
  function recallHtml(e) {
    if (known.has(e.id)) return cardHtml(e, true);
    return `<article class="e rc todo" id="p-${esc(e.id)}" data-id="${esc(e.id)}" data-a="open" role="button" tabindex="0">` +
      `<div class="vi">${esc(e.vi)}</div><div class="hint">${hintHtml(e)}</div><div class="tap">Chưa nhớ · chạm để mở</div></article>`;
  }
  const itemHtml = (e) => (recall ? recallHtml(e) : cardHtml(e));

  function cardHtml(e, opened, inSheet) {
    const inSet = tab === "learn" && curSet;   // a starter set always shows the meaning
    const show = opened || inSet || inSheet || showAllVi || openVi.has(e.id);
    const isSaved = saved.has(e.id);
    const occLen = (e.occ || []).length;
    const subLabel = SUBTYPE_LABELS[e.st] || e.st || e.g;
    const regBadge = e.r && e.r !== "neutral" ? `<span class="bd bd-${e.r}">${e.r}</span>` : "";
    const rareBadge = e.tier === 3 && e.g !== "word" ? `<span class="bd bd-rare" title="Level 3: less common">rare</span>` : "";
    const oneBadge = e.tier === 1 && e.g !== "word" ? `<span class="bd bd-one" title="Level 1: common, learn first">1</span>` : "";

    let s = `<article class="e${opened ? " rc done" : ""}"${inSheet ? "" : ` id="p-${esc(e.id)}"`} data-id="${esc(e.id)}"${opened ? ' data-a="close" title="Chạm để ẩn lại"' : ""}>`;
    s += `<span class="tools">` +
      `<button type="button" data-a="play" data-id="${esc(e.id)}" aria-label="Listen" title="${e.has_audio ? "Listen (ElevenLabs)" : "Listen (browser voice)"}"><svg class="ic" aria-hidden="true"><use href="#i-sound"/></svg></button>` +
      (occLen ? `<button type="button" data-a="story" data-id="${esc(e.id)}" class="${openStories.has(e.id) ? "on" : ""}" aria-label="In the stories" title="In the stories"><svg class="ic" aria-hidden="true"><use href="#i-book"/></svg><span class="cnt">${occLen}</span></button>` : "") +
      (opened || inSet || inSheet ? "" : `<button type="button" data-a="vi" data-id="${esc(e.id)}" class="${show ? "on" : ""}" aria-label="Vietnamese">vi</button>`) +
      `<button type="button" data-a="star" data-id="${esc(e.id)}" class="star ${isSaved ? "on" : ""}" aria-label="Bookmark" title="Save to review"><svg class="ic" aria-hidden="true"><use href="#i-star"/></svg></button>` +
      `<button type="button" data-a="more" data-id="${esc(e.id)}" class="${openMore.has(e.id) ? "on" : ""}" aria-label="More"><svg class="ic" aria-hidden="true"><use href="#i-more"/></svg></button>` +
      `</span>`;
    s += `<div class="head"><span class="w${e.g === "pat" ? " pat" : ""}">${nameHtml(e)}</span>`;
    if (e.i) s += `<span class="ipa">/${esc(e.i)}/</span>`;
    s += `<span class="badges">${oneBadge}${e.g === "pat" || e.g === "word" ? "" : `<span class="bd">${esc(subLabel)}</span>`}${regBadge}${rareBadge}` +
      (FN[e.fn] && e.fn !== "name" && e.fn !== cur.fn ? `<button type="button" class="bd bd-fn" data-a="fn" data-id="${esc(e.id)}" title="Show all phrases for this">${esc(FN[e.fn])}</button>` : "") + `</span></div>`;
    if (e.def) s += `<div class="def">${esc(e.def)}</div>`;
    s += `<div class="vi" data-vi="${esc(e.id)}"${show ? "" : " hidden"}>${esc(e.vi)}</div>`;
    s += hookHtml(e, show);
    if (e.ex) s += `<div class="ex">${esc(e.ex)}${e.exa ? ` <button type="button" class="exp" data-a="playex" data-id="${esc(e.id)}" aria-label="Listen to the example"><svg class="ic" aria-hidden="true"><use href="#i-sound"/></svg></button>` : ""}</div>`;
    if (e.ex2) s += `<div class="ex">${esc(e.ex2)}</div>`;
    if (e.ex_vi) s += `<div class="ex-vi" data-vi="${esc(e.id)}"${show ? "" : " hidden"}>${esc(e.ex_vi)}</div>`;
    s += waysHtml(e, show);
    if (e.trap) s += `<div class="trap">${/^❌/.test(e.trap) ? "" : "⚠ "}${esc(e.trap)}</div>`;
    if (e.g === "pat") s += refsHtml(e);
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

  function appendNextChunk(container, upTo) {
    const end = Math.min(Math.max(renderedCount + PAGE_SIZE, upTo || 0), currentHits.length);
    const slice = currentHits.slice(renderedCount, end);
    if (slice.length) {
      container.insertAdjacentHTML("beforeend", slice.map((h) => itemHtml(items[h.idx])).join(""));
      renderedCount = end;
      watchSeen();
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

  // ---------- Bottom bar: where you are, how much you have skimmed, how many are not remembered ----------
  let scope = [];       // ids of the list on screen (one lot, a search, or a starter set), also the part not rendered yet
  let listIds = [];     // ids of the whole list of the tab (all lots), for "Lướt 340 / 1.280"
  let lotInfo = null;   // { lot, lots, start } when the list is split into lots
  let lastNext = null;  // the card the "Chưa nhớ" button went to
  const isList = () => ["phrases", "words", "patterns"].includes(tab) || !!$("q").value.trim();
  function bar() {
    const box = $("hbar");
    const list = isList() && listIds.length;
    box.hidden = !list && (!recall || !scope.length);
    document.body.classList.toggle("recall", !box.hidden);
    if (box.hidden) return;
    const left = recall ? scope.filter((id) => !known.has(id)).length : 0;
    if (!list) {   // a starter set on the Learn tab
      box.innerHTML = `<span class="hs"><b class="ok">✓ ${scope.length - left}</b>${left ? ` · <b class="todo">${left} chưa nhớ</b>` : " · nhớ hết rồi"}</span>` +
        `<button type="button" data-h="reset">Ẩn lại hết</button>` + (left ? `<button type="button" class="hn" data-h="next">Chưa nhớ ↓</button>` : "");
      return;
    }
    const n = listIds.filter((id) => seen.has(id)).length;
    const k = recall ? listIds.filter((id) => known.has(id)).length : 0;
    const pct = (x) => (100 * x / listIds.length).toFixed(1) + "%";
    box.innerHTML = `<span class="pl" aria-hidden="true"><i style="width:${pct(n)}"></i>${recall ? `<b style="width:${pct(k)}"></b>` : ""}</span>` +
      `<button type="button" class="lotbtn" data-h="pick" title="Chọn lô, xem tiến độ">${lotInfo ? `Lô <b>${lotInfo.lot}</b>/${lotInfo.lots} · ` : "#"}<b id="posN">${posNow()}</b>/${nf(scope.length)}</button>` +
      `<span class="hs" title="Số mục đã lướt qua trong cả danh sách">Lướt <b>${nf(n)}</b>/${nf(listIds.length)}</span>` +
      (recall ? (left ? `<button type="button" class="hn" data-h="next">${nf(left)} chưa nhớ ↓</button>` : `<b class="ok">✓ nhớ hết</b>`) : "");
  }
  // The number of the card at the top of the screen, inside the lot or list on screen
  function posNow() {
    const a = anchorNow();
    const i = a ? scope.indexOf(a.id) : -1;
    return i < 0 ? 1 : i + 1;
  }
  let barTick = 0;
  function barSoon() { if (!barTick) barTick = requestAnimationFrame(() => { barTick = 0; bar(); }); }

  // ---------- The card at the top of the screen: saved while you scroll, put back after every render ----------
  function topEdge() {
    const f = $("filters");
    return (f.hidden ? $("tabs") : f).getBoundingClientRect().bottom;
  }
  function anchorNow() {
    const top = topEdge();
    for (const c of $("list").querySelectorAll("article.e")) {
      const r = c.getBoundingClientRect();
      if (r.bottom > top + 4) return { id: c.dataset.id, off: Math.round(r.top - top) };
    }
    return null;
  }
  let restoring = false;
  // Fonts that arrive late (emoji) change card heights after the first render: until they are in, or until you
  // touch the page, the saved card is not overwritten, and it is put back again once they are in.
  let settled = false;
  let moved = false;
  ["touchstart", "wheel", "keydown", "mousedown"].forEach((t) => addEventListener(t, () => { moved = true; }, { passive: true, once: true }));
  let ready = false;   // nothing is saved until the first render has put the old place back
  function keepAnchor() {
    if (!ready || restoring || $("sheet").open || (!settled && !moved)) return;
    const v = vw();
    const a = scrollY < 4 ? null : anchorNow();
    if ($("q").value.trim()) { v.qa = a && a.id; v.qoff = a && a.off; }
    else { v.anchor = a && a.id; v.off = a && a.off; }
    saveView();
    if (history.state && history.state.view && history.state.view.tab === tab) markView();
  }
  function restoreAnchor() {
    const v = vw();
    const q = !!$("q").value.trim();
    const id = q ? v.qa : v.anchor;
    const el = id && document.getElementById("p-" + id);
    restoring = true;
    if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + scrollY - topEdge() - ((q ? v.qoff : v.off) || 0)));
    else window.scrollTo(0, 0);
    requestAnimationFrame(() => { restoring = false; });
  }
  let scrollTick = 0;
  window.addEventListener("scroll", () => {
    if (scrollTick) return;
    scrollTick = setTimeout(() => { scrollTick = 0; keepAnchor(); const p = $("posN"); if (p) p.textContent = posNow(); }, 180);
  }, { passive: true });
  function flushAll() { keepAnchor(); saveView(true); saveSeen(true); }
  window.addEventListener("pagehide", flushAll);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });

  // ---------- Skimmed: a card counts once most of it has stayed on screen for a moment ----------
  const seenWait = new Map();
  const seenObs = "IntersectionObserver" in window ? new IntersectionObserver((ents) => {
    for (const en of ents) {
      const el = en.target;
      const id = el.dataset.id;
      const enough = en.isIntersecting && (en.intersectionRatio >= 0.6 || en.intersectionRect.height > innerHeight * 0.45);
      if (enough && !seen.has(id)) {
        if (!seenWait.has(el)) seenWait.set(el, setTimeout(() => { seenWait.delete(el); markSeen(id); }, 350));
      } else if (seenWait.has(el)) {
        clearTimeout(seenWait.get(el));
        seenWait.delete(el);
      }
    }
  }, { threshold: [0, 0.6, 1] }) : null;
  function watchSeen() {
    if (!seenObs) return;
    $("list").querySelectorAll("article.e[data-id]").forEach((el) => { if (!seen.has(el.dataset.id)) seenObs.observe(el); });
  }
  function markSeen(id) {
    if (seen.has(id)) return;
    seen.add(id);
    saveSeen();
    barSoon();
  }

  // ---------- Lots: 50 cards at a time, a box to pick one, and a fresh round ----------
  function goLot(n) {
    const v = vw();
    v.lot = n;
    v.anchor = null;
    saveView();
    if ($("lots").open) $("lots").close();
    render();
  }
  function openLots() {
    const v = vw();
    const n = listIds.filter((id) => seen.has(id)).length;
    const k = listIds.filter((id) => known.has(id)).length;
    const name = { phrases: "Phrases", words: "Words", patterns: "Patterns" }[tab] || "Tìm kiếm";
    let grid = "";
    if (!$("q").value.trim()) {
      const lots = Math.ceil(listIds.length / LOT);
      for (let i = 1; i <= lots; i++) {
        const ids = listIds.slice((i - 1) * LOT, i * LOT);
        const s = ids.filter((id) => seen.has(id)).length;
        const m = ids.filter((id) => known.has(id)).length;
        const first = items[byId.get(ids[0])];
        grid += `<button type="button" data-go="${i}" class="lot${lotInfo && lotInfo.lot === i ? " here" : ""}${s === ids.length ? " full" : ""}">` +
          `<b>Lô ${i}</b><span class="lr">${nf((i - 1) * LOT + 1)}–${nf((i - 1) * LOT + ids.length)}</span>` +
          `<span class="lf">${esc(first ? first.p.replace(/\[[^\]]*\]/g, "…") : "")}</span>` +
          `<span class="pb"><i style="width:${Math.round((100 * s) / ids.length)}%"></i>${m ? `<u style="width:${Math.round((100 * m) / ids.length)}%"></u>` : ""}</span>` +
          `<span class="ls">${s === ids.length ? "✓ lướt hết" : `lướt ${s}/${ids.length}`}${m ? ` · nhớ ${m}` : ""}</span></button>`;
      }
    }
    const remembered = scope.filter((id) => known.has(id)).length;
    $("lotsBody").innerHTML = `<h2>${esc(name)}${lotInfo ? ` · ${lotInfo.lots} lô` : ""}</h2>` +
      `<p class="fine">Đã lướt <b>${nf(n)}</b> / ${nf(listIds.length)} (${Math.round((100 * n) / Math.max(1, listIds.length))}%) · còn ${nf(listIds.length - n)}${k ? ` · đã nhớ ${nf(k)}` : ""} · lượt ${(v.round || 0) + 1}</p>` +
      (grid ? `<div class="lotgrid">${grid}</div>` +
        `<div class="row"><span class="grow fine">${v.lot === 0 ? "Đang xem liền cả danh sách." : "Muốn cuộn liền một mạch như trước?"}</span><button type="button" data-go="${v.lot === 0 ? 1 : 0}">${v.lot === 0 ? "Chia lô 50" : "Xem liền"}</button></div>` : "") +
      `<h3>Làm lại</h3>` +
      `<div class="row"><span class="grow fine">Lượt lướt mới: bỏ dấu "đã lướt" của ${nf(listIds.length)} mục này. Dấu "đã nhớ" giữ nguyên.</span><button type="button" data-reset="seen">Lượt mới</button></div>` +
      (recall ? `<div class="row"><span class="grow fine">Ẩn lại ${nf(remembered)} thẻ đã nhớ trong ${lotInfo ? `lô ${lotInfo.lot}` : "danh sách này"}.</span><button type="button" data-reset="known">Ẩn lại hết</button></div>` : "");
    $("lots").showModal();
    const here = $("lotsBody").querySelector(".lot.here");
    if (here) here.scrollIntoView({ block: "center" });
  }
  $("lots").addEventListener("click", (ev) => {
    if (ev.target === $("lots")) { $("lots").close(); return; }
    const g = ev.target.closest("[data-go]");
    if (g) { goLot(+g.dataset.go); return; }
    const r = ev.target.closest("[data-reset]");
    if (!r) return;
    $("lots").close();
    if (r.dataset.reset === "seen") {
      const n = listIds.filter((id) => seen.has(id)).length;
      if (!n) { toast("Chưa lướt mục nào"); return; }
      ask(`Bắt đầu lượt mới?`, `Bỏ dấu "đã lướt" của ${nf(n)} mục trong danh sách này. Dấu "đã nhớ" giữ nguyên.`, "Lượt mới", () => {
        listIds.forEach((id) => seen.delete(id));
        const v = vw();
        v.round = (v.round || 0) + 1;
        saveSeen(true);
        saveView(true);
        render();
        watchSeen();
      });
    } else resetKnown();
  });
  function resetKnown() {
    const n = scope.filter((id) => known.has(id)).length;
    if (!n) { toast("Chưa mở thẻ nào"); return; }
    ask(`Ẩn lại hết ${n} thẻ đã nhớ?`, "Các thẻ trong danh sách này sẽ về “chưa nhớ”.", "Ẩn lại hết", () => {
      scope.forEach((id) => known.delete(id));
      lastNext = null;
      saveKnown();
      render();
    });
  }
  // A small "are you sure" box for everything that cannot be undone
  function ask(title, text, yes, then) {
    $("askTitle").textContent = title;
    $("askText").textContent = text;
    $("askYes").textContent = yes;
    const box = $("ask");
    box.returnValue = "";
    box.onclose = () => { if (box.returnValue === "yes") then(); };
    box.showModal();
  }
  function saveKnown() { store.set("recall", [...known]); bar(); }
  $("hbar").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-h]");
    if (!b) return;
    if (b.dataset.h === "reset") { resetKnown(); return; }
    if (b.dataset.h === "pick") { openLots(); return; }
    const cards = [...document.querySelectorAll("#list .rc.todo")];
    if (!cards.length) { const more = $("loadMoreBtn"); if (more) more.click(); return; }
    const from = lastNext && document.contains(lastNext) ? lastNext.getBoundingClientRect().top + 2 : 120;
    const next = cards.find((c) => c.getBoundingClientRect().top > from) || cards[0];
    lastNext = next;
    next.scrollIntoView({ block: "center" });
    next.classList.remove("flash");
    requestAnimationFrame(() => next.classList.add("flash"));
  });
  $("recall").addEventListener("click", () => {
    keepAnchor();
    recall = !recall;
    store.set("recallOn", recall);
    if (recall && tab === "scales") { setTab("learn"); return; }
    render();
  });

  // ---------- Learn: 15 starter sets ----------
  function renderLearn() {
    const list = $("list");
    if (curSet) {
      const set = curSet;
      scope = set.ids.filter((id) => byId.has(id));
      list.innerHTML = `<div class="sec-head"><h2><button type="button" class="back" data-set="">‹</button> ${esc(set.title)}</h2><span>${scope.length} cụm và mẫu câu</span></div>` +
        `<div class="seg mode" role="group" aria-label="Mode"><button type="button" data-mode="see" aria-pressed="${!recall}">1. Xem</button><button type="button" data-mode="recall" aria-pressed="${recall}">2. Tự nhớ</button></div>` +
        `<p class="fine">${recall ? "Nhìn tiếng Việt, nói to tiếng Anh. Nhớ cụm nào thì mở cụm đó." : "Đọc to từng cụm và câu ví dụ một lượt, rồi chuyển sang Tự nhớ."}</p>` +
        `<div class="cols">${scope.map((id) => itemHtml(items[byId.get(id)])).join("")}</div>` +
        `<section class="ask"><h3>Giờ dùng thử</h3><p>${esc(set.ask)}</p><p class="fine">Nói to câu trả lời của bạn, dùng ít nhất 3 cụm ở trên. Chưa nói được thì viết ra trước.</p>` +
        `<button type="button" data-copyset="${set.id}">Copy for AI</button></section>`;
      return;
    }
    scope = [];
    const total = TOOLKIT.reduce((n, s) => n + s.ids.length, 0);
    const done = TOOLKIT.reduce((n, s) => n + s.ids.filter((id) => known.has(id)).length, 0);
    list.innerHTML = `<div class="sec-head"><h2>Bộ học trước</h2><span>✓ ${done} / ${total}</span></div>` +
      `<p class="lead">15 nhóm, mỗi nhóm 10 cụm và 2 mẫu câu hay dùng nhất. Học xong bộ này rồi hãy lo phần còn lại.</p>` +
      `<div class="sets">${TOOLKIT.map((s, i) => {
        const n = s.ids.filter((id) => known.has(id)).length;
        return `<button type="button" class="set${n === s.ids.length ? " full" : ""}" data-set="${s.id}"><b>${i + 1}. ${esc(s.title)}</b><span class="prog"><i style="width:${Math.round((100 * n) / s.ids.length)}%"></i></span><span>${n === s.ids.length ? "✓ nhớ hết" : `✓ ${n} / ${s.ids.length}`}</span></button>`;
      }).join("")}</div>`;
  }

  // ---------- Scales ----------
  // A step opens its own entry, or the shortest phrase or pattern built on it ("is unlikely to" → "[S] is unlikely to [V]")
  const stepCache = new Map();
  function scaleTarget(text) {
    if (stepCache.has(text)) return stepCache.get(text);
    const want = " " + window.PhraseSearch.cleanPhrase(text) + " ";
    const exact = byText.get(window.PhraseSearch.cleanPhrase(text));
    if (exact !== undefined || want.trim().split(" ").length < 2) {   // one word: only its own entry ("could" is not "could have V3")
      const out = exact !== undefined ? items[exact].id : null;
      stepCache.set(text, out);
      return out;
    }
    let best = null;
    items.forEach((e, i) => {
      if (e.g === "word") return;
      const p = " " + window.PhraseSearch.cleanPhrase(e.p) + " ";
      if (p.includes(want) && (best === null || p.length < best[0])) best = [p.length, i];
    });
    const out = best ? items[best[1]].id : null;
    stepCache.set(text, out);
    return out;
  }
  function scaleStep(en) {
    return en.split(/\s*\/\s*/).map((x) => {
      const id = scaleTarget(x);
      return id ? `<button type="button" class="step" data-a="goto" data-id="${esc(id)}">${esc(x)}</button>` : `<b>${esc(x)}</b>`;
    }).join(" / ");
  }
  function renderScales() {
    scope = [];
    $("list").innerHTML = `<div class="sec-head"><h2>Thang mức độ</h2><span>${SCALES.length} thang</span></div><div class="cols">` + SCALES.map((s) =>
      `<article class="scale"><h3>${esc(s.title)}</h3><ol>${s.steps.map(([en, vi, ex], i) =>
        `<li style="--k:${(i / Math.max(1, s.steps.length - 1)).toFixed(2)}"><div>${scaleStep(en)} <span class="sv" data-vi="scale"${showAllVi ? "" : " hidden"}>${esc(vi)}</span></div><div class="ex">${esc(ex)}</div></li>`).join("")}</ol>` +
      `<p class="fine">${esc(s.low)} → ${esc(s.high)}. ${esc(s.note)}</p></article>`).join("") + `</div>`;
  }

  // Put the search box, filters and starter set of a tab back on screen
  function loadView() {
    const v = vw();
    $("q").value = v.q || "";
    for (const [el, k] of Object.entries(FILTERS)) {
      cur[k] = (v.f && v.f[k]) || "all";
      $(el).value = cur[k];
      if ($(el).value !== cur[k]) { cur[k] = "all"; $(el).value = "all"; }
      $(el).classList.toggle("on", cur[k] !== "all");
    }
    savedOnly = !!v.saved;
    $("fSaved").classList.toggle("on", savedOnly);
    $("fSaved").setAttribute("aria-pressed", String(savedOnly));
    curSet = tab === "learn" && v.set ? TOOLKIT.find((s) => s.id === v.set) || null : null;
  }
  function keepView() {
    const v = vw();
    v.q = $("q").value;
    v.f = { ...cur };
    v.saved = savedOnly;
    v.set = curSet ? curSet.id : null;
    saveView();
  }

  function setTab(t) {
    keepAnchor();
    keepView();
    tab = t;
    store.set("tab", t);
    loadView();
    render();
  }
  $("tabs").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-tab]");
    if (b && b.dataset.tab !== tab) setTab(b.dataset.tab);
    else if (b && (tab === "learn" && curSet)) { curSet = null; keepView(); render(); }   // tapping Learn again goes back to the 15 sets
  });

  // "Nguồn thẻ": how many of this tab's items are in each group, shown in the menu (a quick overview); empty groups are hidden
  const LINK_LABEL = { all: "Nguồn thẻ", card: "Có thẻ gốc", men: "Có thẻ nhắc tới", lesson: "Chỉ trong bài học", none: "Chưa có thẻ" };
  const linkTally = {};
  function linkCounts(t) {
    // an offline copy that mixes an older search.js with this page: no filter rather than a blank page
    if (!window.PhraseSearch.linkOf) { $("fLink").hidden = true; return; }
    const kind = { patterns: "pat", words: "word" }[t] || "phr";
    if (!linkTally[kind]) {
      const n = { all: 0, card: 0, men: 0, lesson: 0, none: 0 };
      for (const e of items) {
        if (kind === "pat" ? e.g !== "pat" : kind === "word" ? e.g !== "word" : e.g === "pat" || e.g === "word") continue;
        n.all++;
        n[window.PhraseSearch.linkOf(e)]++;
      }
      linkTally[kind] = n;
    }
    const n = linkTally[kind];
    for (const o of $("fLink").options) {
      o.textContent = o.value === "all" ? LINK_LABEL.all : `${LINK_LABEL[o.value]} (${nf(n[o.value])})`;
      o.hidden = o.disabled = o.value !== "all" && !n[o.value];   // disabled too: Android's picker may still list hidden options
    }
  }

  function render() {
    disconnectMore();
    if (seenObs) seenObs.disconnect();
    seenWait.forEach((t) => clearTimeout(t));
    seenWait.clear();
    lotInfo = null;
    listIds = [];
    const q = $("q").value.trim();
    const t = q && (tab === "learn" || tab === "scales") ? "phrases" : tab; // typing on any tab searches
    document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-current", String(b.dataset.tab === t)));
    $("filters").hidden = t === "learn" || t === "scales";
    const show = { patterns: ["fFn", "fTier", "fSkill", "fLink"], words: ["fTopic", "fSrc", "fLink"], phrases: Object.keys(FILTERS) }[t] || [];
    Object.keys(FILTERS).forEach((x) => { $(x).hidden = !show.includes(x); });
    linkCounts(t);
    $("recall").setAttribute("aria-pressed", String(recall));
    lastNext = null;
    if (t === "learn") { renderLearn(); restoreAnchor(); bar(); return; }
    if (t === "scales") { renderScales(); restoreAnchor(); bar(); return; }

    // A search looks through phrases and patterns together
    let hits = index.search(q, { kind: t === "patterns" ? "pat" : t === "words" ? "word" : q ? "" : "phr", ...Object.fromEntries(show.map((x) => [FILTERS[x], cur[FILTERS[x]]])), savedOnly, savedSet: saved });
    let elsewhere = false;
    if (q && !hits.length && !savedOnly) { // nothing on this tab or under these filters: look everywhere
      hits = index.search(q, {});
      elsewhere = hits.length > 0;
    }
    listIds = hits.map((h) => items[h.idx].id);
    $("fCount").textContent = nf(hits.length);

    const list = $("list");
    if (!hits.length) {
      scope = [];
      list.innerHTML = `<div class="empty">No phrases match your search or filters.</div>`;
      bar();
      window.scrollTo(0, 0);
      return;
    }

    // Without a search the list comes in lots of 50 (lot 0 = everything in one list, as before)
    const v = vw();
    let page = hits;
    if (!q) {
      const lots = Math.ceil(hits.length / LOT);
      if (v.lot === undefined || v.lot === null) v.lot = 1;
      if (v.lot !== 0) {
        const lot = Math.min(Math.max(1, v.lot), lots);
        v.lot = lot;
        lotInfo = { lot, lots, start: (lot - 1) * LOT };
        page = hits.slice(lotInfo.start, lotInfo.start + LOT);
      }
    }
    scope = page.map((h) => items[h.idx].id);
    currentHits = page;
    renderedCount = 0;
    const lotNav = (where) => !lotInfo || lotInfo.lots < 2 ? "" : `<div class="lotnav ${where}">` +
      (lotInfo.lot > 1 ? `<button type="button" data-lot="${lotInfo.lot - 1}">‹ Lô ${lotInfo.lot - 1}</button>` : `<span></span>`) +
      `<button type="button" class="lotpick" data-lot="pick">Lô ${lotInfo.lot} / ${lotInfo.lots} · ${nf(lotInfo.start + 1)}–${nf(lotInfo.start + page.length)}</button>` +
      (lotInfo.lot < lotInfo.lots ? `<button type="button" data-lot="${lotInfo.lot + 1}">Lô ${lotInfo.lot + 1} ›</button>` : `<span></span>`) + `</div>`;
    const first = !lotInfo || lotInfo.lot === 1;
    list.innerHTML = (elsewhere ? `<p class="lead key">Không có trong mục đang chọn. Đây là kết quả ở các mục khác.</p>` : "") + (t === "words" && !q && first ? `<p class="lead key">Từ khóa trên thẻ, kèm cách nói khác và các cụm đi với nó. Muốn tra nghĩa kỹ thì dùng Word dictionary.</p>` : "") + (t === "patterns" && !q && first ? `<p class="lead key"><b>S</b> chủ ngữ · <b>V</b> động từ · <b>V2</b> quá khứ · <b>V3</b> phân từ (done, made) · <b>N</b> danh từ · <b>adj</b> tính từ · <b>sb</b> ai đó · <b>sth</b> cái gì đó</p>` : "") +
      lotNav("top") + `<div class="cols" id="colsRoot"></div>` + lotNav("end");
    // In one long list, draw down to the saved card so the page can go back to it
    const want = q ? v.qa : v.anchor;
    const at = want ? page.findIndex((h) => items[h.idx].id === want) : -1;
    appendNextChunk($("colsRoot"), at < 0 ? 0 : at + 30);
    restoreAnchor();
    bar();
  }

  function setShowAll(on) {
    keepAnchor();
    showAllVi = on;
    store.set("viAll", on);
    $("viAll").setAttribute("aria-pressed", String(on));
    $("setVi").checked = on;
    document.querySelectorAll("[data-vi]").forEach((el) => { el.hidden = !on && !openVi.has(el.dataset.vi) && !(recall && known.has(el.dataset.vi)); });
    document.querySelectorAll('[data-a="vi"]').forEach((b) => b.classList.toggle("on", on || openVi.has(b.dataset.id)));
    if (ready) restoreAnchor();   // meanings make every card taller: stay on the same card
  }

  const withVi = (e, f) => (e[f] || []).map((x, k) => (e[f + "v"] && e[f + "v"][k] ? `${x} (${e[f + "v"][k]})` : x));
  function copyCardText(e) {
    const lines = [
      `${e.p}${e.i ? " /" + e.i + "/" : ""} [${e.g}${e.st ? " · " + e.st : ""}${e.r !== "neutral" ? " · " + e.r : ""}${e.f === "rare" ? " · rare" : ""}]`,
      `Meaning: ${e.vi}${e.def ? ` (${e.def})` : ""}`,
      e.ex ? `Example: ${e.ex}` : "",
      e.ex2 ? `Example: ${e.ex2}` : "",
      e.alt || e.al ? `Other ways: ${[e.alt, ...withVi(e, "al")].filter(Boolean).join("; ")}` : "",
      e.go ? `Goes with: ${withVi(e, "go").join("; ")}` : "",
      e.op ? `Opposite: ${withVi(e, "op").join("; ")}` : "",
      e.trap ? `Trap: ${e.trap}` : "",
    ].filter(Boolean).join("\n");
    copyText(lines, "Copied card for AI");
  }
  function copyText(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast(msg)).catch(() => showCopyBox(text));
    } else {
      showCopyBox(text);
    }
  }
  function copySet(set) {
    const l = set.ids.map((id) => items[byId.get(id)]).filter(Boolean).map((e) => `- ${e.p} (${e.vi})`);
    copyText(["I am practising these English phrases:", ...l, "", `Ask me this question: "${set.ask}"`,
      "I will answer in English. Then: 1) correct only real mistakes, 2) tell me which phrases I used and if they sound natural, 3) ask one follow-up question that makes me use two more of them. Use simple English (B1)."].join("\n"), "Copied set for AI");
  }
  function showCopyBox(text) {
    $("copyText").value = text;
    $("copyBox").showModal();
  }

  // ---------- A card on top of the list: "Cách khác" links and #p= links open here, Back closes it ----------
  let sheetDepth = 0;      // how many cards were stacked with pushState
  let afterSheet = null;   // what to do once the sheet has closed
  function showSheet(id) {
    const i = byId.get(id);
    if (i === undefined) return false;
    $("sheetBody").innerHTML = cardHtml(items[i], false, true);
    if (!$("sheet").open) $("sheet").showModal();
    $("sheet").scrollTop = 0;
    return true;
  }
  function openSheet(id) {
    if (!byId.has(id)) return;
    keepAnchor();
    sheetDepth++;
    history.pushState({ sheet: id, d: sheetDepth }, "");
    showSheet(id);
  }
  function closeSheet(then) {
    if (!$("sheet").open) { if (then) then(); return; }
    if (sheetDepth > 0) { afterSheet = then || null; history.go(-sheetDepth); return; }
    $("sheet").close();   // opened from a #p= link: just drop the link from the address
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    if (then) then();
  }
  window.addEventListener("popstate", (ev) => {
    const st = ev.state;
    if (st && st.sheet && showSheet(st.sheet)) { sheetDepth = st.d || 1; return; }
    sheetDepth = 0;
    const wasSheet = $("sheet").open;
    if (wasSheet) $("sheet").close();
    const f = afterSheet;
    afterSheet = null;
    if (f) { f(); return; }
    if (!wasSheet && st && st.view) applyView(st.view);   // Back (or Forward) to a list left by a "Muốn nói gì" label
  });
  $("sheet").addEventListener("cancel", (ev) => { ev.preventDefault(); closeSheet(); });
  $("sheet").addEventListener("click", (ev) => { if (ev.target === $("sheet")) closeSheet(); });
  $("sheetClose").addEventListener("click", () => closeSheet());

  // Show every phrase with the same "what you want to say" label. It is a new history entry: Back goes to the
  // tab, filters, lot and card you were on (the entry keeps a copy of that tab's place, kept up to date while you scroll).
  const copyOf = (x) => JSON.parse(JSON.stringify(x));
  function markView() {
    try { history.replaceState({ ...(history.state || {}), view: { tab, v: copyOf(vw()) } }, ""); } catch { /* next time */ }
  }
  function applyView(sv) {
    keepAnchor();
    keepView();
    tab = sv.tab;
    store.set("tab", tab);
    view[tab] = copyOf(sv.v);
    saveView();
    loadView();
    render();
  }
  function showFn(e) {
    keepAnchor();
    keepView();
    markView();
    tab = e.g === "pat" ? "patterns" : "phrases";
    store.set("tab", tab);
    const v = vw();
    Object.assign(v, { q: "", qa: null, f: { fn: e.fn }, saved: false, anchor: null, lot: v.lot === 0 ? 0 : 1 });
    loadView();
    render();
    try { history.pushState({ view: { tab, v: copyOf(vw()) } }, ""); } catch { /* no entry: Back leaves the page */ }
  }

  // Event delegation on cards (the list and the card on top)
  function onCards(ev) {
    const a = ev.target.closest("a[data-win]");
    if (a && isDesktop() && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
      ev.preventDefault();
      openSide(a.href, a.dataset.win);
      return;
    }
    const lb = ev.target.closest("[data-lot]");
    if (lb) { if (lb.dataset.lot === "pick") openLots(); else goLot(+lb.dataset.lot); return; }
    const sb = ev.target.closest("[data-set]");
    if (sb) {
      curSet = TOOLKIT.find((s) => s.id === sb.dataset.set) || null;
      if (curSet) { recall = curSet.ids.some((id) => known.has(id)); store.set("recallOn", recall); } // first visit: look; later: recall
      vw().anchor = null;
      keepView();
      render();
      return;
    }
    const md = ev.target.closest("[data-mode]");
    if (md) {
      recall = md.dataset.mode === "recall";
      store.set("recallOn", recall);
      render();
      return;
    }
    const cs = ev.target.closest("[data-copyset]");
    if (cs) { copySet(TOOLKIT.find((s) => s.id === cs.dataset.copyset)); return; }
    const btn = ev.target.closest("[data-a]");
    if (!btn) return;
    if (btn.matches("article")) {
      // the card itself: a tap opens or hides it, but not while text is being selected
      if (ev.target.closest("a, button, select") || String(window.getSelection())) return;
    }
    const id = btn.dataset.id;
    const idx = byId.get(id);
    if (idx === undefined) return;
    const e = items[idx];
    const act = btn.dataset.a;
    const inSheet = !!btn.closest("#sheet");
    const redraw = () => { const card = btn.closest(".e"); card.outerHTML = inSheet ? cardHtml(e, false, true) : itemHtml(e); };

    if (act === "open" || act === "close") {
      if (act === "open") { known.add(id); markSeen(id); } else known.delete(id);
      document.querySelectorAll(".rc.cur").forEach((x) => x.classList.remove("cur"));
      redraw();
      const now = document.getElementById("p-" + id);
      if (act === "open" && now) now.classList.add("cur");
      saveKnown();
    } else if (act === "ways") {
      if (openWays.has(id)) openWays.delete(id); else openWays.add(id);
      redraw();
    } else if (act === "refs") {
      const k = `${id}:${btn.dataset.f || "refs"}:${btn.dataset.c}`;
      if (openRefs.has(k)) openRefs.delete(k); else openRefs.add(k);
      redraw();
    } else if (act === "goto") {
      openSheet(id);
    } else if (act === "fn") {
      closeSheet(() => showFn(e));
    } else if (act === "play") {
      playPhrase(e, btn);
    } else if (act === "playex") {
      playPhrase(e, btn, true);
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
      redraw();
    } else if (act === "more") {
      if (openMore.has(id)) openMore.delete(id);
      else openMore.add(id);
      redraw();
    } else if (act === "star") {
      if (saved.has(id)) saved.delete(id);
      else saved.add(id);
      store.set("saved", [...saved]);
      btn.classList.toggle("on", saved.has(id));
      if (savedOnly && !inSheet) { keepAnchor(); render(); }
    } else if (act === "copy") {
      copyCardText(e);
    }
  }
  $("list").addEventListener("click", onCards);
  $("sheetBody").addEventListener("click", onCards);

  $("list").addEventListener("keydown", (ev) => {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches(".rc.todo")) { ev.preventDefault(); ev.target.click(); }
  });

  // Search & filters. A new search starts at the top; clearing it goes back to where the list was.
  function newSearch() { const v = vw(); v.qa = null; keepView(); render(); }
  $("q").addEventListener("input", newSearch);
  $("qClear").addEventListener("click", () => { $("q").value = ""; $("q").focus(); newSearch(); });
  $("viAll").addEventListener("click", () => setShowAll(!showAllVi));

  // Other filters make another list: start it at lot 1
  function newList() {
    const v = vw();
    if (v.lot !== 0) v.lot = 1;
    v.anchor = null;
    keepView();
    render();
  }
  for (const [el, k] of Object.entries(FILTERS)) {
    $(el).addEventListener("change", (ev) => {
      cur[k] = ev.target.value;
      ev.target.classList.toggle("on", cur[k] !== "all");
      newList();
    });
  }
  $("fSaved").addEventListener("click", () => {
    savedOnly = !savedOnly;
    $("fSaved").classList.toggle("on", savedOnly);
    $("fSaved").setAttribute("aria-pressed", String(savedOnly));
    newList();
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
    $("recState").textContent = `${known.size} opened as remembered`;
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
  $("recClear").addEventListener("click", () => {
    if (!known.size) return;
    ask(`Ẩn lại hết ${known.size} thẻ đã nhớ?`, "Áp dụng cho mọi danh sách. Không hoàn tác được.", "Ẩn lại hết", () => { known.clear(); saveKnown(); $("recState").textContent = "0 opened as remembered"; render(); });
  });
  $("savedClear").addEventListener("click", () => {
    if (!saved.size) return;
    ask(`Xóa ${saved.size} dấu sao?`, "Không hoàn tác được.", "Xóa hết", () => { saved.clear(); store.set("saved", []); $("savedState").textContent = "0 bookmarked phrases"; render(); });
  });
  $("audioAll").addEventListener("click", async () => {
    const withAudio = items.filter((e) => e.has_audio).map((e) => e.s).concat(items.filter((e) => e.exa).map((e) => "ex/" + e.id));
    if (!withAudio.length || !window.caches) return;
    const btn = $("audioAll");
    btn.disabled = true;
    const cache = await caches.open(AUDIO_CACHE);
    let ok = 0;
    for (let i = 0; i < withAudio.length; i++) {
      const url = new URL("../audio/" + withAudio[i] + ".mp3", location.href).href;
      if (!(await cache.match(url))) {
        try { const r = await fetch(url); if (r.ok) { await cache.put(url, r); ok++; } } catch {}
      } else { ok++; }
      $("audioState").textContent = `Caching ${i + 1}/${withAudio.length}...`;
    }
    $("audioState").textContent = `Saved ${ok}/${withAudio.length} audio files offline.`;
    btn.disabled = false;
  });

  // URL hash: #p=<id> opens that card on top of the list (the list keeps its place); #q=<words> searches
  function handleHash() {
    const h = location.hash.slice(1);
    if (!h) return;
    if (h.startsWith("q=")) {
      $("q").value = decodeURIComponent(h.slice(2));
      history.replaceState(null, "", location.pathname + location.search);
      newSearch();
      return;
    }
    const id = h.startsWith("p=") ? decodeURIComponent(h.slice(2)) : decodeURIComponent(h);
    if (byId.has(id)) { sheetDepth = 0; showSheet(id); }
  }
  window.addEventListener("hashchange", handleHash);

  // Register SW
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  }

  loadView();
  setShowAll(showAllVi);
  render();
  ready = true;
  handleHash();
  const again = () => { if (!moved && !$("sheet").open) restoreAnchor(); settled = true; };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(again, 60));
  addEventListener("load", () => setTimeout(again, 60));
  setTimeout(() => { settled = true; }, 2500);
})();
