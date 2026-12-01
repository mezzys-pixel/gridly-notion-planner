/* GRIDLY · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY – gridly-data.js
   Shared by index.html (the widget) and settings.html.
   Holds: names, starting settings, saving/loading, small helpers.
   It must be loaded BEFORE the widget files (widget-*.js) and settings.js.
   ============================================================ */

// Shortcut so we can write $("name") instead of document.getElementById("name")
const $ = id => document.getElementById(id);

// Preview mode: the widget is shown inside the Settings page preview.
// In this mode nothing is ever saved.
const PREVIEW = new URLSearchParams(location.search).get("preview") === "1";

// Names of the "drawers" we use inside the browser's localStorage
const KEYS = {
  posts: "gridly-posts",
  reels: "gridly-reels",
  stories: "gridly-stories",
  highlights: "gridly-highlights",
  pillars: "gridly-pillars",
  profile: "gridly-profile",
  settings: "gridly-settings",
  noteAuthor: "gridly-note-author", // the name notes are signed with on this device
  pending: "gridly-notion-pending"  // changes not yet confirmed by Notion (re-sent next time if the page closed)
};
// ---------- NOTION CONNECTION (through the bridge) ----------
// When connected, Gridly reads and saves everything in Notion (via the bridge),
// and the browser only keeps a quick-start copy. Without a connection, Gridly only shows the
// "Open Gridly from Notion" notice (see showNoLinkNotice); the one exception is the Settings
// page's preview, which shows unsaved settings and never saves anything.
// The connection can come from:
//   1. the page address, e.g. index.html#code=…  (used for the Notion embed, because browsers often
//      wipe saved data inside embeds). The bridge address comes from config.js; a link may also
//      carry its own (#bridge=https://…workers.dev&code=…), which then wins.
//   2. this browser tab (after 1. was used once)
//   3. this browser (after connecting on the Settings page)
const CONNECTION_KEY = "gridly-connection";

// The bridge address typed into config.js ("" while it's still the blank)
const CONFIG_BRIDGE_URL = (() => {
  let url = (typeof BRIDGE_URL === "string" ? BRIDGE_URL : "").trim().replace(/\/+$/, "");
  if (!url || url.includes("PASTE_YOUR")) return "";
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  return url;
})();

function cleanConnection(c) {
  if (!c || typeof c.url !== "string" || typeof c.code !== "string" || !c.code) return null;
  const url = c.url.trim().replace(/\/+$/, "");
  const okUrl = /^https:\/\/[^\s/]+$/i.test(url) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(url);
  return okUrl ? { url, code: c.code } : null;
}

function getConnection() {
  try {
    const hash = location.hash.slice(1);
    if (hash.includes("code=")) {
      const params = new URLSearchParams(hash);
      const fromHash = cleanConnection({ url: params.get("bridge") || CONFIG_BRIDGE_URL, code: params.get("code") || "" });
      if (fromHash) {
        // An embed link that points at the Settings page (Cloudflare shortens
        // settings.html to /settings): open the main widget instead.
        // (Not when Gridly itself opened Settings: those links carry "&stay=1", see linkWithConnection.)
        if (/\/settings(\.html)?$/.test(location.pathname) && !params.get("stay")) {
          location.replace(location.pathname.replace(/settings(\.html)?$/, "") + "#" + hash);
          return fromHash;
        }
        sessionStorage.setItem(CONNECTION_KEY, JSON.stringify(fromHash));
        // Take the code out of the address bar so it isn't copied or shared by accident
        history.replaceState(null, "", location.pathname + location.search);
        return fromHash;
      }
    }
  } catch (error) { /* ignore */ }
  for (const store of [() => sessionStorage, () => localStorage]) {
    try {
      const saved = cleanConnection(JSON.parse(store().getItem(CONNECTION_KEY) || "null"));
      if (saved) return saved;
    } catch (error) { /* ignore */ }
  }
  return null;
}

function saveConnection(conn) {
  const clean = cleanConnection(conn);
  if (!clean) return false;
  try {
    localStorage.setItem(CONNECTION_KEY, JSON.stringify(clean));
    sessionStorage.setItem(CONNECTION_KEY, JSON.stringify(clean));
    return true;
  } catch (error) { return false; }
}

function forgetConnection() {
  try { localStorage.removeItem(CONNECTION_KEY); } catch (error) { /* ignore */ }
  try { sessionStorage.removeItem(CONNECTION_KEY); } catch (error) { /* ignore */ }
}

const CONNECTION = getConnection();            // decided once when the page opens
const isConnected = () => CONNECTION !== null;

// A link to another Gridly page (grid ⇄ Settings) that keeps the Notion connection.
// Inside the Notion iPhone app, the page's short-term memory (where the connection is kept)
// is lost when Gridly moves to another page, so the connection travels in the address instead,
// like in the embed link. It's taken out of the address again as soon as the page opens.
function linkWithConnection(page) {
  if (!CONNECTION || PREVIEW) return page;
  return `${page}#bridge=${encodeURIComponent(CONNECTION.url)}&code=${encodeURIComponent(CONNECTION.code)}&stay=1`;
}

// One browser can open several Gridly links (e.g. two different Gridlys, both inside
// the Notion app). Their quick-start copies must never mix: switching to a different link
// clears the copy of the previous one, and puts its not-yet-saved changes aside (they're
// sent again only when that link is opened again, never to another Gridly).
// The link is remembered as a short fingerprint, not the access code itself.
(function keepLinksApart() {
  if (!CONNECTION || PREVIEW) return;
  let h = 5381;
  for (const ch of CONNECTION.url + "|" + CONNECTION.code) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  const mine = h.toString(36);
  try {
    const last = localStorage.getItem("gridly-notion-link");
    if (last === mine) return;
    // First time with this version of Gridly: the copy belongs to this link, keep it
    if (!last) { localStorage.setItem("gridly-notion-link", mine); return; }
    const pending = localStorage.getItem("gridly-notion-pending");
    if (last && pending && pending !== "[]") localStorage.setItem("gridly-notion-pending-" + last, pending);
    Object.keys(localStorage).filter(k => k.startsWith("gridly-notion-") && !k.startsWith("gridly-notion-pending-"))
      .forEach(k => localStorage.removeItem(k));
    const parked = localStorage.getItem("gridly-notion-pending-" + mine);
    if (parked) { localStorage.setItem("gridly-notion-pending", parked); localStorage.removeItem("gridly-notion-pending-" + mine); }
    localStorage.setItem("gridly-notion-link", mine);
  } catch (error) { /* storage blocked: nothing is kept anyway */ }
})();

// While connected, content is cached under different names, so the
// browser-only content stays untouched (it's needed to copy it into Notion).
const SYNCED_KEYS = [KEYS.posts, KEYS.stories, KEYS.highlights, KEYS.pillars, KEYS.profile];
function storageKey(key, local = false) {
  return CONNECTION && !local && SYNCED_KEYS.includes(key) ? key.replace("gridly-", "gridly-notion-") : key;
}

// ----- Statuses (when connected, they come from Notion, including your own) -----
// Notion's color names → the colors Gridly shows (gray/orange/green match the original look)
const NOTION_COLORS = {
  default: "#b8b8b8", gray: "#b8b8b8", brown: "#a7825f", orange: "#f0a53c", yellow: "#e6c34a",
  green: "#5fb878", blue: "#5b9bd5", purple: "#9b7ad4", pink: "#e27aa8", red: "#e0675f"
};
const DEFAULT_STATUS_LIST = [{ name: "Draft", color: "gray" }, { name: "Scheduled", color: "orange" }, { name: "Published", color: "green" }];
const STATUS_LIST_KEY = "gridly-notion-statuses";

function cleanStatusList(list) {
  if (!Array.isArray(list)) return null;
  const clean = list.filter(s => s && typeof s.name === "string" && s.name.trim())
    .slice(0, 100)
    .map(s => ({ name: s.name.slice(0, 100), color: NOTION_COLORS[s.color] ? s.color : "default" }));
  return clean.length ? clean : null;
}
let statusList = (() => {
  if (typeof CONNECTION === "undefined" || !CONNECTION) return DEFAULT_STATUS_LIST;
  try { return cleanStatusList(JSON.parse(localStorage.getItem(STATUS_LIST_KEY) || "null")) || DEFAULT_STATUS_LIST; }
  catch (error) { return DEFAULT_STATUS_LIST; }
})();
function setStatusList(list) {
  const clean = cleanStatusList(list);
  if (!clean) return;
  statusList = clean;
  try { localStorage.setItem(STATUS_LIST_KEY, JSON.stringify(clean)); } catch (error) { /* ignore */ }
}
// The color for a status name (unknown → gray)
function statusColor(name) {
  const hit = statusList.find(s => s.name === name);
  return NOTION_COLORS[hit ? hit.color : "default"];
}
// The status new posts start with: "Draft" if you have it, otherwise your first choice
function defaultStatus() {
  return (statusList.find(s => s.name === "Draft") || statusList[0] || { name: "Draft" }).name;
}

const POST_TYPES = ["image", "carousel", "video"];
const VIEWS = ["feed", "reels", "stories", "pillars"];
const POST_LIMITS = [9, 12, 18, 24, "all"];

// What we need to know about each kind of item
const KIND = {
  post:      { key: KEYS.posts,      noun: "post",      tall: false },
  reel:      { key: KEYS.reels,      noun: "reel",      tall: true  },   // old separate list; only read once to move reels into posts
  story:     { key: KEYS.stories,    noun: "story",     tall: true  },
  highlight: { key: KEYS.highlights, noun: "highlight", tall: false }
};
// Longest side (pixels) that uploaded photos are shrunk to, so storage doesn't fill up
const IMAGE_MAX_SIDE = { post: 800, reel: 960, story: 960, highlight: 300, avatar: 300, slide: 1080 };
const MAX_SLIDES = 20;                         // Instagram's carousel limit
const MAX_VIDEO_MB = 150;
const MAX_COMMENT = 500;                       // characters per comment

// ---------- STARTING SETTINGS ----------
// (Gridly starts empty: no sample posts. A new Gridly has an empty grid and a blank profile.)
function defaultSettings() {
  // Theme "auto" follows the device's light/dark mode (like the Notion app), so it also looks
  // right on iPhones, where the Notion app wipes Gridly's memory when it closes
  return { theme: "auto", showBio: false, showHighlights: false, defaultView: "feed", postLimit: 12, tidyAfter: "never" };
}

// ----- Auto-tidy: hide published posts and stories older than a chosen time -----
// They stay saved (in Notion, or in this browser); Gridly just doesn't show or load them.
// Find them in ••• → Archived → "Older published". Pinned posts are never tidied away.
const TIDY_CHOICES = { never: 0, "1m": 1, "3m": 3, "6m": 6, "1y": 12 };     // months
// The day before which published posts count as old, as "YYYY-MM-DD" ("" = never tidy)
function tidyBefore(choice) {
  const months = TIDY_CHOICES[choice] || 0;
  if (!months) return "";
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---------- SAVING AND LOADING ----------
// Read one drawer from localStorage. Returns null if empty or unreadable.
// local = true reads the browser-only copy even while connected to Notion.
function readStorage(key, local = false) {
  try {
    const raw = localStorage.getItem(storageKey(key, local));
    return raw === null ? null : JSON.parse(raw);
  } catch (error) {
    console.warn("Could not read saved data for " + key, error);
    return null;
  }
}

// Write one drawer. Returns true if it worked, false if the browser refused.
function writeStorage(key, value) {
  if (PREVIEW) return true;          // the preview never saves anything
  if (key === KEYS.settings) pushSettingsSoon(value);   // connected: settings are kept in Notion too
  try {
    localStorage.setItem(storageKey(key), JSON.stringify(value));
    return true;
  } catch (error) {
    // Usually means the browser's storage (about 5 MB) is full
    console.warn("Could not save " + key, error);
    showToast("⚠️ Couldn’t save – browser storage is full. Delete some photos you no longer need.", true);
    return false;
  }
}

// ----- Links from other sites -----
// A Canva link → the "smart embed" address Canva allows inside other pages.
// Accepts the smart embed link itself, or a "view" share link. Gives back "" if it isn't a Canva design.
function canvaEmbedUrl(input) {
  let url;
  try { url = new URL(String(input || "").trim()); } catch (error) { return ""; }
  if (!/^(www\.)?canva\.com$/i.test(url.hostname)) return "";
  const m = url.pathname.match(/^\/design\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?\/(view|watch|edit)\/?$/);
  if (!m) return "";
  return `https://www.canva.com/design/${m[1]}${m[2] ? "/" + m[2] : ""}/view?embed`;
}
// Same link, for opening the design in Canva (without "?embed")
function canvaOpenUrl(embed) {
  return String(embed || "").replace(/\?embed$/, "");
}

// A picture link → an address that shows just the picture.
// Google Drive and Dropbox share links are changed automatically. Gives back "" if it's not a web link.
function imageLinkUrl(input) {
  let url;
  try { url = new URL(String(input || "").trim()); } catch (error) { return ""; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  const host = url.hostname.toLowerCase();
  // Google Drive: …/file/d/ID/view, …/open?id=ID, …/uc?id=ID
  if (host === "drive.google.com" || host === "docs.google.com") {
    const id = (url.pathname.match(/\/d\/([A-Za-z0-9_-]{10,})/) || [])[1] || url.searchParams.get("id");
    return id && /^[A-Za-z0-9_-]+$/.test(id) ? `https://drive.google.com/thumbnail?id=${id}&sz=w1600` : "";
  }
  // Dropbox: ?dl=0 shows a web page; raw=1 gives the picture itself
  if (host === "dropbox.com" || host.endsWith(".dropbox.com")) {
    url.searchParams.delete("dl");
    url.searchParams.set("raw", "1");
    url.protocol = "https:";
    return url.toString();
  }
  url.protocol = "https:";                 // Notion and embeds need secure links
  return url.toString();
}

// Checks a picture link really opens as a picture (resolves true/false)
function imageLoads(src, timeoutMs = 15000) {
  return new Promise(resolve => {
    const img = new Image();
    const timer = setTimeout(() => { img.src = ""; resolve(false); }, timeoutMs);
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0); };
    img.onerror = () => { clearTimeout(timer); resolve(false); };
    img.referrerPolicy = "no-referrer";
    img.src = src;
  });
}

// ----- Cleaning up saved data so a damaged save can't break the app -----
function todayISO() {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

function parseDate(iso) {
  const d = new Date(iso + "T00:00:00");
  return isNaN(d.getTime()) ? null : d;
}

function normalizeItem(item, kind) {
  if (!item || typeof item !== "object") return null;
  if (typeof item.id !== "string" || typeof item.image !== "string") return null;
  const clean = {
    id: item.id,
    image: item.image,
    caption: typeof item.caption === "string" ? item.caption : ""
  };
  if (kind !== "highlight") {
    clean.date = typeof item.date === "string" ? item.date : todayISO();
    // Any status name is kept (your own Notion statuses too); none → the default
    clean.status = typeof item.status === "string" && item.status.trim() ? item.status.slice(0, 100) : defaultStatus();
  }
  if (kind === "post") {
    clean.pillarId = typeof item.pillarId === "string" ? item.pillarId : "";
    clean.type = POST_TYPES.includes(item.type) ? item.type : "image";
    if (clean.type === "carousel" && Array.isArray(item.slides)) {
      const slides = item.slides.filter(s => typeof s === "string" && s).slice(0, MAX_SLIDES);
      if (slides.length) clean.slides = slides;
      // From Notion: which slides are videos ("image" / "video")
      if (Array.isArray(item.slideKinds) && item.slideKinds.length === slides.length) {
        clean.slideKinds = item.slideKinds.map(k => k === "video" ? "video" : "image");
      }
    }
  }
  // Video file for reels: kept in this browser ("media:…") or in Notion (a web address)
  if ((kind === "reel" || (kind === "post" && clean.type === "video")) &&
      (isMediaRef(item.video) || /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:/])/i.test(item.video || ""))) {
    clean.video = item.video;
  }
  // The post's title in Notion (only shown in Notion, e.g. on calendar cards; never in Gridly's grid)
  if (kind !== "highlight" && typeof item.title === "string" && item.title) clean.title = item.title.slice(0, 200);
  // Archived = hidden from the grid but kept (like Instagram's Archive)
  if (kind !== "highlight" && item.hidden === true) clean.hidden = true;
  // Pinned = stays at the top of the Main Grid (posts only, up to 3)
  if (kind === "post" && item.pinned === true) clean.pinned = true;
  // Notion's Media column: which file is the photo / the reel video (so editing can keep it)
  for (const key of ["keepPhoto", "keepVideo"]) {
    if (kind !== "highlight" && Number.isInteger(item[key]) && item[key] >= 0) clean[key] = item[key];
  }
  // A Canva design shown live instead of the picture
  if (kind !== "highlight" && typeof item.canva === "string") {
    const canva = canvaEmbedUrl(item.canva);
    if (canva) clean.canva = canva;
  }
  // Position in the grid (Notion)
  if (typeof item.order === "number" && Number.isFinite(item.order)) clean.order = item.order;
  // Notes on a post, reel or story
  if (kind !== "highlight" && Array.isArray(item.comments)) {
    const comments = item.comments.filter(c => c && typeof c.text === "string" && c.text.trim())
      .slice(0, 200)
      .map(c => ({
        id: typeof c.id === "string" ? c.id : uid(),
        text: c.text.slice(0, MAX_COMMENT),
        author: typeof c.author === "string" ? c.author : "",
        at: typeof c.at === "string" ? c.at : new Date().toISOString(),
        ...(typeof c.edited === "string" ? { edited: c.edited } : {})
      }));
    if (comments.length) clean.comments = comments;
  }
  // How many notes a post has (from Notion), when its notes haven't been loaded yet
  if (kind !== "highlight" && Number.isInteger(item.noteCount) && item.noteCount >= 0) clean.noteCount = item.noteCount;
  return clean;
}

// Returns a cleaned list, or null if nothing valid was saved
// (local = true reads the browser-only list even while connected to Notion)
function loadList(kind, local = false) {
  const saved = readStorage(KIND[kind].key, local);
  if (!Array.isArray(saved)) return null;
  return saved.map(item => normalizeItem(item, kind)).filter(Boolean);
}

function isValidPillar(p) {
  return p && typeof p.id === "string" && typeof p.name === "string" &&
         typeof p.color === "string" && /^#[0-9a-f]{6}$/i.test(p.color);
}

// Returns a clean list of pillars, or null if there is nothing usable
function cleanPillars(saved) {
  if (!Array.isArray(saved)) return null;
  return saved.filter(isValidPillar).map(p => ({ id: p.id, name: p.name, color: p.color }));
}
function loadPillars(local = false) {
  const saved = cleanPillars(readStorage(KEYS.pillars, local));
  if (saved) return saved;
  return [];                                             // none yet
}

// Turns what a person typed into a safe web address.
// "" = empty, null = not a valid address, otherwise the full https:// address.
function normalizeUrl(text) {
  const raw = typeof text === "string" ? text.trim() : "";
  if (!raw) return "";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : "https://" + raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;  // blocks javascript: etc.
    if (!url.hostname.includes(".")) return null;
    return url.href;
  } catch (error) {
    return null;
  }
}

// "https://www.yourwebsite.com/" -> "yourwebsite.com"
function displayUrl(href) {
  return href.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
}

function cleanProfile(saved) {
  // Empty fields stay empty (a blank profile: your.username and a grey picture)
  const base = blankProfile();
  if (!saved || typeof saved !== "object") return base;
  return {
    username: typeof saved.username === "string" && saved.username ? saved.username : base.username,
    displayName: typeof saved.displayName === "string" ? saved.displayName : base.displayName,
    bio: typeof saved.bio === "string" ? saved.bio : base.bio,
    avatar: typeof saved.avatar === "string" && saved.avatar ? saved.avatar : base.avatar,
    // (An Instagram link saved by older versions is simply left out: only the website is used now)
    website: normalizeUrl(saved.website) || ""
  };
}
function loadProfile(local = false) {
  const saved = readStorage(KEYS.profile, local);
  // Nothing known yet: a blank profile
  if (!saved) return blankProfile();
  return cleanProfile(saved);
}

// ----- The Notion title of a post -----
// Without a title of your own, the bridge makes one from the caption's first line (or
// "Post (no caption)"). This works out that automatic title, so Gridly can tell it apart from
// one you typed yourself (only your own title is shown in the "Title in Notion" box).
function autoTitle(caption) {
  const first = String(caption || "").split("\n")[0].trim();
  if (!first) return "Post (no caption)";
  return first.length > 60 ? first.slice(0, 57) + "…" : first;
}
function isOwnTitle(item) {
  const t = (item && item.title || "").trim();
  return Boolean(t) && t !== autoTitle(item.caption) &&
    !/^(Post|Photo|Reel|Carousel|Story) \(no caption\)$|^Untitled( post)?$/i.test(t);
}

// ----- Opened without a Gridly link -----
// Gridly only works inside a Notion page (through the link in its Gridly box). Opening the
// website address on its own shows this short notice instead of Gridly.
function showNoLinkNotice() {
  document.documentElement.classList.add("no-link");
  const view = document.createElement("main");
  view.className = "no-link-view";
  const card = document.createElement("div");
  card.className = "no-link-card";
  const logo = document.createElement("p");
  logo.className = "no-link-logo";
  logo.textContent = "GRIDLY";
  const title = document.createElement("h1");
  title.textContent = "Open Gridly from Notion";
  const text = document.createElement("p");
  text.textContent = CONFIG_BRIDGE_URL
    ? "Gridly works inside Notion. Open it from the Gridly box in your Notion page."
    : "Almost there: config.js still has no bridge address. Paste yours into it, then upload the widget folder again.";
  card.append(logo, title, text);
  // (A link can't be made from files opened straight off your computer: Notion couldn't reach them)
  if (CONFIG_BRIDGE_URL && location.protocol !== "file:") card.appendChild(makeLinkMaker());
  view.appendChild(card);
  document.body.appendChild(view);
}

// First-time setup, on the notice above: type your access code, and Gridly checks it with your
// bridge, then copies the link to paste into Notion. The code isn't saved here.
function makeLinkMaker() {
  const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const form = make("form", { className: "link-maker" });
  const label = make("label", { className: "field-label", htmlFor: "linkCode", textContent: "Setting it up? Type your access code" });
  const field = make("div", { className: "field" });
  const input = make("input", { id: "linkCode", type: "password", autocomplete: "off", placeholder: "The code you saved in Cloudflare" });
  field.appendChild(input);
  const button = make("button", { type: "submit", className: "btn btn-primary", textContent: "Copy my Notion link" });
  const message = make("p", { className: "link-message" });
  message.setAttribute("role", "status");
  const result = make("div", { className: "field", hidden: true });
  const linkBox = make("input", { type: "text", readOnly: true });
  linkBox.setAttribute("aria-label", "Your Notion link");
  result.appendChild(linkBox);
  form.append(label, field, button, message, result);

  const say = (words, isError = false) => {
    message.textContent = words;
    message.classList.toggle("error", isError);
  };
  input.addEventListener("input", () => { say(""); result.hidden = true; });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    result.hidden = true;
    const conn = cleanConnection({ url: CONFIG_BRIDGE_URL, code: input.value.trim() });
    if (!input.value.trim()) { say("Type your access code first.", true); return; }
    if (!conn) { say("The bridge address in config.js doesn’t look right. It should look like https://….workers.dev", true); return; }
    button.disabled = true;
    say("Checking…");
    try {
      await bridgeFetch("/api/ping", {}, conn);
    } catch (error) {
      say(error.status === 401 ? "That access code isn’t right. Check the ACCESS_CODE secret in Cloudflare." : error.message, true);
      return;
    } finally {
      button.disabled = false;
    }
    // This website's address (Settings is a page inside it, so that part is removed)
    const site = location.origin + location.pathname.replace(/(settings(\.html)?|index\.html)$/, "");
    linkBox.value = `${site}#code=${encodeURIComponent(conn.code)}`;
    result.hidden = false;
    try {
      await navigator.clipboard.writeText(linkBox.value);
      say("Link copied ✓ In Notion, type /embed, paste it and press Embed link. Never share this link.");
    } catch (error) {
      // Some browsers block copying: the link is selected, ready to copy by hand
      linkBox.focus();
      linkBox.select();
      say("Copy the link below (Ctrl+C, or ⌘C on a Mac). Then in Notion, type /embed and paste it. Never share this link.");
    }
  });
  return form;
}

// The profile of a Gridly whose Notion Profile tab is still empty (e.g. a brand new Gridly)
const BLANK_AVATAR = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='#e7e4df'/>" +
  "<circle cx='50' cy='40' r='17' fill='#b5aea6'/><path d='M16 92c4-20 18-30 34-30s30 10 34 30z' fill='#b5aea6'/></svg>");
function blankProfile() {
  return { username: "your.username", displayName: "", bio: "", avatar: BLANK_AVATAR, website: "" };
}

function cleanSettings(saved) {
  const s = defaultSettings();
  if (saved && typeof saved === "object") {
    if (["light", "dark", "auto"].includes(saved.theme)) s.theme = saved.theme;
    s.showBio = saved.showBio === true;
    s.showHighlights = saved.showHighlights === true;
    if (VIEWS.includes(saved.defaultView)) s.defaultView = saved.defaultView;
    if (POST_LIMITS.includes(saved.postLimit)) s.postLimit = saved.postLimit;
    if (saved.tidyAfter in TIDY_CHOICES) s.tidyAfter = saved.tidyAfter;
  }
  return s;
}
function loadSettings() {
  return cleanSettings(readStorage(KEYS.settings));
}

// ----- Settings kept in Notion (connected only) -----
// The browser's copy can disappear (the Notion iPhone app wipes it when it closes), so when
// connected, Gridly's settings are also saved in a hidden "Gridly settings" column on the
// Profile tab. Any change is sent a second later; on loading, Notion's copy wins.
let settingsTimer = null;
let settingsWaiting = null;                // a change not sent yet
let settingsFromNotion = false;            // true while Notion's copy is being put in place (no echo)
function sendSettings(keepalive = false) {
  clearTimeout(settingsTimer);
  if (!settingsWaiting) return;
  const settings = settingsWaiting;
  settingsWaiting = null;
  bridgeFetch("/api/settings", { method: "PUT", body: { settings }, keepalive })
    .catch(error => console.warn("Couldn’t keep the settings in Notion", error));   // older bridge: kept in this browser only
}
// Every change is time-stamped ("changedAt"), so an older copy (e.g. a computer that still
// remembers Light) can never overwrite a newer change made on another device.
const SETTINGS_AT_KEY = "gridly-notion-settings-at";     // per Gridly link (cleared when switching links)
const settingsChangedAt = () => { try { return Number(localStorage.getItem(SETTINGS_AT_KEY)) || 0; } catch (error) { return 0; } };
function setSettingsChangedAt(at) { try { localStorage.setItem(SETTINGS_AT_KEY, String(at)); } catch (error) { /* ignore */ } }
function pushSettingsSoon(value, at = 0) {
  if (!CONNECTION || PREVIEW || settingsFromNotion) return;
  const changedAt = at || Date.now();
  setSettingsChangedAt(changedAt);
  settingsWaiting = { ...cleanSettings(value), changedAt };
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(sendSettings, 250);   // quick clicks (e.g. two switches) go out together
}
// Leaving the page (back to the grid, closing Notion): send a waiting change right now.
// keepalive lets it finish even though the page is closing.
window.addEventListener("pagehide", () => sendSettings(true));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") sendSettings(true); });
// Called with the settings that came from Notion (/api/all → settings).
// Gives back the settings to use now: whichever copy was changed LAST wins.
//   Nothing in Notion yet          → this browser's settings are sent there
//   Notion's is newer (or the same) → Notion's are used here (e.g. after an iPhone wiped Gridly)
//   this browser's is newer         → kept, and sent to Notion again (it may not have arrived)
function adoptNotionSettings(remote) {
  const local = loadSettings();
  const localAt = settingsChangedAt();
  if (!remote || typeof remote !== "object") { pushSettingsSoon(local, localAt || Date.now()); return local; }
  const remoteAt = Number(remote.changedAt) || 0;
  if (localAt > remoteAt) { pushSettingsSoon(local, localAt); return local; }
  const merged = cleanSettings(remote);
  settingsFromNotion = true;
  writeStorage(KEYS.settings, merged);
  settingsFromNotion = false;
  setSettingsChangedAt(remoteAt);
  return merged;
}

// Changes only the settings you name and keeps the rest exactly as saved
function updateSettings(patch) {
  const merged = Object.assign(loadSettings(), patch);
  writeStorage(KEYS.settings, merged);
  return merged;
}

// ---------- SMALL HELPERS USED BY BOTH PAGES ----------
// Makes a unique id for every new item
function uid() {
  return "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// Light or dark colors for the whole page.
// "auto" follows the device's light/dark setting (Notion does the same by default),
// and switches by itself when the device changes.
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
let chosenTheme = "light";
function applyTheme(theme) {
  chosenTheme = theme;
  const dark = theme === "dark" || (theme === "auto" && darkQuery && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
if (darkQuery && darkQuery.addEventListener) {
  darkQuery.addEventListener("change", () => { if (chosenTheme === "auto") applyTheme("auto"); });
}
applyTheme(loadSettings().theme);     // runs right away so there is no flash

// ---------- MEDIA STORE (videos and carousel photos) ----------
// localStorage only holds about 5 MB, so big files live in the browser's
// IndexedDB instead. Posts keep a short reference to them like "media:i8x2…".
// These stay in this browser. They're from the time before Notion: today they're only read
// by Settings → "Copy posts from this browser to Notion".
const MEDIA_DB = "gridly-media";
const MEDIA_STORE = "files";
const isMediaRef = s => typeof s === "string" && s.startsWith("media:");
let mediaDbPromise = null;
const mediaUrlCache = new Map();     // reference -> temporary blob: address for <img>/<video>

function openMediaDb() {
  if (!mediaDbPromise) {
    mediaDbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error("This browser can’t store videos.")); return; }
      const req = indexedDB.open(MEDIA_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(MEDIA_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Couldn’t open media storage."));
    });
    mediaDbPromise.catch(() => { mediaDbPromise = null; });   // allow a retry later
  }
  return mediaDbPromise;
}

// Runs one request inside a transaction and gives back its result
async function mediaRequest(mode, makeRequest) {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, mode);
    const req = makeRequest(tx.objectStore(MEDIA_STORE));
    let result;
    req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error("Media storage failed."));
  });
}

// Saves a file and gives back its new reference
async function mediaPut(blob) {
  const ref = "media:" + uid();
  if (PREVIEW) return ref;
  await mediaRequest("readwrite", store => store.put(blob, ref));
  return ref;
}

// Saves a file under a reference it already has (used when restoring a backup)
async function mediaPutWithKey(ref, blob) {
  if (PREVIEW || !isMediaRef(ref)) return;
  await mediaRequest("readwrite", store => store.put(blob, ref));
}

// Turns a file into text (a "data:" address) so it can go inside a backup file
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Couldn’t read a file."));
    reader.readAsDataURL(blob);
  });
}

async function mediaGet(ref) {
  if (!isMediaRef(ref)) return null;
  try { return (await mediaRequest("readonly", store => store.get(ref))) || null; }
  catch (error) { console.warn("Could not read media " + ref, error); return null; }
}

async function mediaDelete(refs) {
  const list = refs.filter(isMediaRef);
  if (PREVIEW || list.length === 0) return;
  list.forEach(ref => {
    const url = mediaUrlCache.get(ref);
    if (url) { URL.revokeObjectURL(url); mediaUrlCache.delete(ref); }
  });
  try {
    const db = await openMediaDb();
    const tx = db.transaction(MEDIA_STORE, "readwrite");
    list.forEach(ref => tx.objectStore(MEDIA_STORE).delete(ref));
  } catch (error) { console.warn("Could not delete media", error); }
}

async function mediaKeys() {
  try { return (await mediaRequest("readonly", store => store.getAllKeys())) || []; }
  catch (error) { return []; }
}

// Turns a reference (or a normal web address) into something <img>/<video> can show
async function mediaSrc(ref) {
  return (await mediaInfo(ref)).src;
}

// Same, plus whether the file is a video: { src, isVideo }
const mediaVideoCache = new Map();
async function mediaInfo(ref) {
  if (!isMediaRef(ref)) return { src: ref || "", isVideo: false };
  if (mediaUrlCache.has(ref)) return { src: mediaUrlCache.get(ref), isVideo: mediaVideoCache.get(ref) === true };
  const blob = await mediaGet(ref);
  if (!blob) return { src: "", isVideo: false };
  const url = URL.createObjectURL(blob);
  mediaUrlCache.set(ref, url);
  mediaVideoCache.set(ref, (blob.type || "").startsWith("video/"));
  return { src: url, isVideo: mediaVideoCache.get(ref) };
}

// Every media reference an item uses (so we can delete files nobody needs)
function itemMediaRefs(item) {
  return [...(item.slides || []), item.video].filter(isMediaRef);
}

// Loads an image file and draws it on a canvas no bigger than maxSide
function loadImageToCanvas(file, maxSide, maxBytes) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Please choose an image file (JPG, PNG, WebP…)."));
      return;
    }
    if (file.size > maxBytes) {
      reject(new Error(`That image is over ${Math.round(maxBytes / 1048576)} MB. Please choose a smaller one.`));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file couldn’t be opened as an image.")); };
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        resolve(drawToCanvas(img, img.width, img.height, maxSide));
      } catch (error) {
        reject(new Error("Couldn’t process that image."));
      }
    };
    img.src = url;
  });
}

function drawToCanvas(source, width, height, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";                 // white behind transparent PNGs
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Same as readAndResizeImage, but gives back a file (Blob) for the media store
async function readAndResizeImageBlob(file, maxSide, maxBytes = 20 * 1024 * 1024) {
  const canvas = await loadImageToCanvas(file, maxSide, maxBytes);
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => b ? resolve(b) : reject(new Error("Couldn’t process that image.")), "image/jpeg", 0.85));
}

// A video element for working on a file in the background. iPhones (and the Notion phone app)
// only load a video that is on the page, muted and "inline", so it's added there, invisible.
function hiddenVideo(url) {
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.setAttribute("muted", "");
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.preload = "auto";
  video.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(video);
  video.src = url;
  video.load();
  return video;
}
function dropVideo(video, url) {
  video.removeAttribute("src");
  video.load();
  video.remove();
  URL.revokeObjectURL(url);
}

// Grabs a frame near the start of a video to use as its cover (as text data)
function videoCoverFrame(file, maxSide) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = hiddenVideo(url);
    let done = false;
    let seekAsked = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(nudge);
      dropVideo(video, url);
      fn(value);
    };
    const fail = () => finish(reject, new Error("This video can’t be played in this browser. Try an MP4 file."));
    const timer = setTimeout(fail, 20000);
    video.onerror = fail;
    // A tiny bit in, so we skip a black first frame
    const seek = () => {
      if (seekAsked) return;
      seekAsked = true;
      video.currentTime = Math.min(0.5, (video.duration || 1) / 10);
    };
    video.onloadedmetadata = seek;
    video.onloadeddata = seek;
    // Some iPhones wait for "play" before loading anything: a silent play-and-pause wakes them up
    const nudge = setTimeout(() => {
      if (done || video.videoWidth) return;
      const playing = video.play();
      if (playing && playing.then) playing.then(() => { video.pause(); seek(); }).catch(() => {});
    }, 1500);
    video.onseeked = () => {
      try {
        if (!video.videoWidth) { fail(); return; }
        const canvas = drawToCanvas(video, video.videoWidth, video.videoHeight, maxSide);
        finish(resolve, canvas.toDataURL("image/jpeg", 0.8));
      } catch (error) { fail(); }
    };
  });
}

// Shrinks a photo from your computer and turns it into text that
// localStorage can store. Returns a "promise" (a result that arrives a moment later).
async function readAndResizeImage(file, maxSide, maxBytes = 20 * 1024 * 1024) {
  const canvas = await loadImageToCanvas(file, maxSide, maxBytes);
  return canvas.toDataURL("image/jpeg", 0.8);
}

// ---------- TALKING TO THE BRIDGE (Notion mode) ----------
// Every request carries the access code. Errors come back with a friendly message.
async function bridgeFetch(path, { method = "GET", body, raw, headers = {}, keepalive = false } = {}, conn = CONNECTION) {
  if (!conn) throw new Error("Gridly isn’t connected to Notion.");
  const init = { method, headers: { "X-Gridly-Code": conn.code, ...headers } };
  if (keepalive) init.keepalive = true;          // may finish after the page has closed
  if (raw) init.body = raw;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers["Content-Type"] = "application/json"; }
  let res;
  try {
    res = await fetch(conn.url + path, init);
  } catch (error) {
    throw new Error("Couldn’t reach Gridly’s server. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  // setup = your Gridly database isn't made yet (Gridly then shows its setup screen)
  if (!res.ok) throw Object.assign(new Error(data.error || "Gridly’s server had a problem (" + res.status + "). Please try again."), { status: res.status, setup: data.setup === true });
  return data;
}

// Sends one file to Notion. Gives back { upload, name } to attach to a post.
async function uploadToNotion(blob, filename, conn = CONNECTION) {
  return bridgeFetch("/api/upload", {
    method: "POST",
    raw: blob,
    headers: { "Content-Type": blob.type || "application/octet-stream", "X-Filename": filename }
  }, conn);
}

// "data:image/jpeg;base64,…" → a file (Blob)
async function dataUrlToBlob(dataUrl) {
  return (await fetch(dataUrl)).blob();
}

// ---------- REEL PREVIEW COPIES (Notion Free allows 5 MB per file) ----------
// Makes a small, silent copy of a video for hover-play and the pop-up.
// Short MP4/WebM files that already fit are used as they are. Otherwise the video
// is played (muted) and re-recorded at a smaller size, which takes about as long
// as the clip itself (up to 60 seconds). Keep the tab open meanwhile.
const PREVIEW_MAX_BYTES = Math.floor(4.6 * 1024 * 1024);
const PREVIEW_MAX_SECONDS = 60;

async function makeVideoPreview(file, onProgress = () => {}, maxBytes = PREVIEW_MAX_BYTES) {
  if (file.size <= maxBytes && /^video\/(mp4|webm)/.test(file.type)) {
    return { blob: file, ext: file.type.includes("webm") ? "webm" : "mp4" };
  }
  // MP4 (H.264) first: it plays everywhere, including iPhones and the Notion phone app.
  // WebM only if this browser can't make MP4.
  const mime = ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4",
                "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
    .find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  const canvas = document.createElement("canvas");
  if (!mime || !canvas.captureStream) {
    throw new Error("This browser can’t make video previews. Please try Chrome or Edge.");
  }
  const url = URL.createObjectURL(file);
  const video = hiddenVideo(url);             // on the page, so iPhones load it
  try {
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error("This video can’t be played in this browser. Try an MP4 file."));
    });
    const seconds = Math.min(video.duration || PREVIEW_MAX_SECONDS, PREVIEW_MAX_SECONDS);
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(2, Math.round(video.videoWidth * scale / 2) * 2);
    canvas.height = Math.max(2, Math.round(video.videoHeight * scale / 2) * 2);
    const ctx = canvas.getContext("2d");
    let bitrate = Math.max(150000, Math.min(1500000, Math.floor(maxBytes * 8 * 0.85 / seconds)));

    for (let attempt = 1; attempt <= 2; attempt++) {
      const chunks = [];
      const recorder = new MediaRecorder(canvas.captureStream(24), { mimeType: mime, videoBitsPerSecond: bitrate });
      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const stopped = new Promise(resolve => { recorder.onstop = resolve; });
      if (video.currentTime > 0) {                       // back to the start (2nd try)
        const seeked = new Promise(resolve => { video.onseeked = resolve; });
        video.currentTime = 0;
        await seeked;
      }
      await video.play();
      recorder.start(500);
      await new Promise(resolve => {
        const timer = setInterval(() => {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          onProgress(Math.min(1, video.currentTime / seconds));
          if (video.ended || video.currentTime >= seconds) { clearInterval(timer); resolve(); }
        }, 1000 / 24);
      });
      video.pause();
      recorder.stop();
      await stopped;
      const blob = new Blob(chunks, { type: mime.split(";")[0] });
      if (blob.size <= maxBytes) return { blob, ext: mime.includes("webm") ? "webm" : "mp4" };
      bitrate = Math.floor(bitrate * 0.55);              // still too big: try once more, smaller
    }
    throw new Error("Couldn’t make this video small enough for Notion (5 MB). Try a shorter clip.");
  } finally {
    dropVideo(video, url);
  }
}

// ----- Pop-ups, the "Are you sure?" box and the small message bar -----
// While a pop-up is open:
//  • the keyboard stays inside it (Tab goes round its buttons, never to the page behind)
//  • the page behind doesn't scroll
//  • when it closes, the keyboard goes back to whatever opened it (e.g. the post you clicked)
const openModals = [];                       // newest last
const FOCUSABLE = 'button:not([disabled]):not([hidden]), [href], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const visibleIn = el => [...el.querySelectorAll(FOCUSABLE)].filter(x => x.offsetParent !== null || x === document.activeElement);

function showModal(el) {
  if (isOpen(el)) return;
  el.classList.remove("hidden");
  openModals.push({ el, back: document.activeElement });
  document.documentElement.classList.add("modal-open");
  // Put the keyboard inside the pop-up (each pop-up may then choose a better spot itself)
  if (!el.contains(document.activeElement)) {
    const content = el.querySelector(".modal-content") || el;
    if (!content.hasAttribute("tabindex")) content.setAttribute("tabindex", "-1");
    content.focus({ preventScroll: true });
  }
}
function hideModal(el) {
  if (!isOpen(el)) return;
  el.classList.add("hidden");
  const i = openModals.findIndex(m => m.el === el);
  const entry = i >= 0 ? openModals.splice(i, 1)[0] : null;
  if (!openModals.length) document.documentElement.classList.remove("modal-open");
  // Back to what opened it (if it's still on the page)
  if (entry && entry.back && document.contains(entry.back) && typeof entry.back.focus === "function") {
    entry.back.focus({ preventScroll: true });
  }
}
const isOpen = el => !el.classList.contains("hidden");

// Tab / Shift+Tab go round the buttons of the top pop-up only
document.addEventListener("keydown", e => {
  if (e.key !== "Tab" || !openModals.length) return;
  const top = openModals[openModals.length - 1].el;
  const items = visibleIn(top);
  if (!items.length) { e.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  if (!top.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && (document.activeElement === first || !items.includes(document.activeElement))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

let confirmResolver = null;
let toastTimer = null;

// Shows an "Are you sure?" box. Gives back true (confirmed) or false (cancelled).
// Optional extras: a bold title above the message, and different words on the "no" button.
function askConfirm(message, okLabel = "Delete", { title = "", cancelLabel = "Cancel" } = {}) {
  return new Promise(resolve => {
    const titleEl = $("confirmTitle");
    if (titleEl) { titleEl.textContent = title; titleEl.hidden = !title; }
    $("confirmModal").classList.toggle("has-title", Boolean(title && titleEl));
    $("confirmText").textContent = message;
    $("confirmOk").textContent = okLabel;
    $("confirmCancel").textContent = cancelLabel;
    confirmResolver = resolve;
    showModal($("confirmModal"));
    $("confirmCancel").focus();
  });
}

function closeConfirm(result) {
  hideModal($("confirmModal"));
  if (confirmResolver) {
    const resolve = confirmResolver;
    confirmResolver = null;
    resolve(result);
  }
}

// The two confirm buttons (this file loads before the page exists,
// so we listen on the whole document and check what was clicked)
document.addEventListener("click", e => {
  if (e.target.id === "confirmCancel") closeConfirm(false);
  else if (e.target.id === "confirmOk") closeConfirm(true);
});

// action (optional) = { label: "Undo", run: () => … }: a button in the message, which then
// stays a little longer (6 seconds)
function showToast(message, isError = false, action = null) {
  const toast = $("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.className = "toast show" + (isError ? " error" : "") + (action ? " has-action" : "");
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toast-action";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      toast.classList.remove("show", "has-action");
      clearTimeout(toastTimer);
      action.run();
    }, { once: true });
    toast.append(" · ", button);
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show", "has-action"), action ? 6000 : 3500);
}
