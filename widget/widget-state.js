/* GRIDLY · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY – widget-state.js: State, saving and loading, and saving to Notion through the bridge
   1. State · 2. Saving and loading · Notion mode (the waiting line of changes, re-sending unsent
   changes, loading from Notion) · grid order numbers · files for Notion
   Part of the widget (index.html). Load order: gridly-data.js, then
   widget-state, widget-grid, widget-plan, widget-popup, widget-editor, widget-start.
   All files share the same names (no modules), so a function in one file can use
   anything from another once everything has loaded.
   ============================================================ */

// ---------- 1. STATE ----------
// Small icons drawn on top of tiles (fixed text we wrote ourselves, so it is safe)
const ICONS = {
  video: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  carousel: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="8" y="3" width="13" height="13" rx="3"/><path d="M4 8v8.5A4.5 4.5 0 0 0 8.5 21H17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 2.5l6 6-2.2.9-3.4 3.4.4 4.6-1.8 1.8-4.2-4.2-5.1 5.1-1.2-1.2 5.1-5.1-4.2-4.2 1.8-1.8 4.6.4 3.4-3.4z"/></svg>'
};

// The live data. These lists are what we draw on screen.
// Reels are posts with type "video": they show in the Main Grid AND the Reels tab.
let posts = [];
let stories = [];
let highlights = [];
let pillars = [];
let profile = blankProfile();
let settings = defaultSettings();   // saved on the Settings page
let view = "feed";                  // the tab you are looking at (the default tab is a setting)

// Plan mode is NEVER saved: it always starts OFF when the page opens.
let planMode = false;
let planSnapshot = null;     // the order when Plan mode was switched on (used by Cancel)

// Things we need to remember while the app runs
let dragged = null;          // which tile is being dragged: { kind, id }
let current = null;          // which item is open in the details pop-up
let editing = null;          // which item the form is editing: { kind, id (or null if new) }
// What's been chosen in the item form so far:
//   cover  – the picture shown in the grid (text data or a web address)
//   slides – carousel photos: [{ ref, blob, src }] (ref = already saved, blob = new file)
//   video  – { ref, blob, name } or null
let pending = emptyPending();
let imageBusy = false;       // true while a photo/video is being prepared
let saving = false;          // true while the form is saving files
let detailToken = 0;         // makes sure a slow-loading pop-up doesn't show the wrong item
let lastTouch = 0;           // when the screen was last touched (to ignore fake mouse hovers)

function emptyPending() {
  return { cover: null, coverFrom: null, slides: [], video: null };   // coverFrom: a story whose cover is reused
}

// Shown inside another page (the Notion embed)? Notion puts its own small toolbar over the
// top-right corner when you point at the embed, so Gridly leaves a little room up there.
// (Not in the Settings page preview.)
try { if (window.self !== window.top && !PREVIEW) document.documentElement.classList.add("in-embed"); } catch (error) { /* ignore */ }

// Page elements we control
const app = $("app");
const grid = $("grid");
const reelGrid = $("reelGrid");
const storyGrid = $("storyGrid");
const profileSection = $("profileSection");
const highlightsRow = $("highlightsRow");
const detailModal = $("detailModal");
const formModal = $("formModal");
const confirmModal = $("confirmModal");

// ---------- 2. SAVING AND LOADING ----------
const savePillars = () => writeStorage(KEYS.pillars, pillars);
const saveProfile = () => writeStorage(KEYS.profile, profile);
const saveList = kind => writeStorage(KIND[kind].key, getList(kind));

// Older versions kept reels in their own list. Move them into posts as Reels
// (added at the end of the grid; rearrange them in Plan mode).
function moveOldReels() {
  const oldReels = loadList("reel");
  if (!oldReels) return;
  const have = new Set(posts.map(p => p.id));
  oldReels.forEach(r => {
    if (!have.has(r.id)) posts.push({ ...r, pillarId: "", type: "video" });
  });
  if (!PREVIEW && saveList("post")) {
    try { localStorage.removeItem(KEYS.reels); } catch (error) { /* ignore */ }
  }
}

function loadAll() {
  pillars = loadPillars();
  settings = loadSettings();
  applyTheme(settings.theme);
  profile = loadProfile();

  if (isConnected()) {
    // Notion mode: start from the quick-start copy, then fetch the latest
    posts = loadList("post") || [];
    stories = loadList("story") || [];
    highlights = loadList("highlight") || [];
    notesOnDemand = [...posts, ...stories].some(i => "noteCount" in i);   // until Notion answers
    return;
  }

  // Not connected (only the Settings page's preview gets here now): what this browser has, or nothing
  posts = loadList("post") || [];
  moveOldReels();
  stories = loadList("story") || [];
  highlights = loadList("highlight") || [];
}

// ---------- NOTION MODE: loading and saving through the bridge ----------
// Changes appear on screen right away and are sent to Notion one at a time
// in the background. The cloud in the toolbar shows saving, saved, or a red "Retry".
const syncQueue = [];
let syncRunning = false;
let syncError = null;
let syncLabel = "";
let syncSavedTimer = null;
let syncLoading = false;          // true while the very first load from Notion is running
let lastRefresh = 0;
let refreshWanted = false;
let notesOnDemand = false;        // newer bridge: notes load when a post is opened (only counts come first)
let orderLimit = null;            // the position number of the first older post that wasn't loaded (see placeBetween)

// ----- Unsent changes are written down, so closing the page doesn't lose them -----
// Every waiting change is also written into this browser (as plain instructions) until
// Notion confirms it. If Gridly closes first, the next time it opens it sends them again
// (see resendUnsent). New photos and videos can't be kept this way (those files only
// exist while the page is open), so Gridly says so instead of losing them silently.
const isNotionId = id => typeof id === "string" && /^[0-9a-f-]{32,36}$/i.test(id);
let pendingList = (isConnected() && !PREVIEW && readStorage(KEYS.pending)) || [];
if (!Array.isArray(pendingList)) pendingList = [];
const savePending = () => { if (isConnected() && !PREVIEW) writeStorage(KEYS.pending, pendingList); };
function addPending(entry) {
  entry.token = uid();
  entry.at = Date.now();
  pendingList.push(entry);
  savePending();
}
function dropPending(entry) {
  if (!entry) return;
  pendingList = pendingList.filter(e => e.token !== entry.token);
  savePending();
}
// A new post (or note) got its real Notion ID: use it in the changes still waiting too
function renamePending(oldId, newId) {
  if (!oldId || !newId || oldId === newId) return;
  pendingList.forEach(e => Object.assign(e, JSON.parse(JSON.stringify(e).split(oldId).join(newId))));
  savePending();
}

// entry = the change written down as { method, path, body } (+ files: true when new photos/videos are part of it)
function queueSync(label, task, entry = null) {
  if (!isConnected() || PREVIEW) return;
  if (entry) { entry.label = label; if (!entry.token) addPending(entry); }
  syncQueue.push({ label, task, entry, failures: 0 });
  runSync();
}

// The usual kind of change: one request to the bridge. It reads the written-down copy
// when it runs, so a post that just got its Notion ID is sent with the right one.
function queueRequest(label, method, path, body, onDone) {
  const entry = { method, path, body };
  queueSync(label, async () => {
    const res = await bridgeFetch(entry.path, { method: entry.method, body: entry.body });
    if (onDone) onDone(res);
  }, entry);
}

async function runSync() {
  if (syncRunning || syncError) { renderSyncStatus(); return; }
  syncRunning = true;
  while (syncQueue.length) {
    const job = syncQueue[0];
    syncLabel = job.label;
    renderSyncStatus();
    try {
      await job.task();
      syncQueue.shift();
      dropPending(job.entry);              // Notion has it: no need to remember it any more
    } catch (error) {
      console.error(error);
      job.failures++;
      syncError = error;
      syncRunning = false;
      renderSyncStatus();
      showToast("Couldn’t save to Notion: " + error.message, true);
      return;
    }
  }
  syncRunning = false;
  saveCaches();
  renderSyncStatus(true);
  if (refreshWanted) refreshFromNotion();
}

// Shows progress in the cloud's tip (e.g. while a reel preview is being made)
function syncProgress(text) {
  syncLabel = text;
  renderSyncStatus();
}

// The Notion cloud in the toolbar (only shown when connected to Notion):
//   check inside     = everything is saved
//   fading in / out  = saving (or loading) right now
//   red "Retry"      = saving failed; click to try again
// Pointing at it shows the full message.
function renderSyncStatus(justSaved = false) {
  const el = $("syncStatus");
  if (!el) return;
  clearTimeout(syncSavedTimer);
  el.classList.remove("error", "saved", "saving", "show-label");
  if (!isConnected() || PREVIEW) { el.hidden = true; return; }
  el.hidden = false;
  const label = el.querySelector(".tool-label");
  let tip;
  if (syncError) {
    label.textContent = "Retry";
    tip = "Not saved. " + syncError.message +
      (syncQueue[0] && syncQueue[0].failures >= 2 ? " Click to try again or skip this change." : " Click to try again.");
    el.classList.add("error", "show-label");
  } else if (syncRunning || syncQueue.length || syncLoading) {
    label.textContent = "";
    tip = syncLoading && !syncRunning && !syncQueue.length ? "Loading from Notion…"
      : (syncLabel || "Saving to Notion") + "…" + (syncQueue.length > 1 ? ` ${syncQueue.length} changes waiting.` : "");
    el.classList.add("saving");
  } else {
    label.textContent = "Saved to Notion";
    tip = "Connected to Notion. Everything is saved. (To see changes made in Notion, use Refresh.)";
    el.classList.add("saved");
    if (justSaved) flashSavedLabel();
  }
  el.dataset.tip = tip;
  el.setAttribute("aria-label", tip);
}

// Shows the words "Saved to Notion" next to the cloud for about 2 seconds
function flashSavedLabel() {
  const el = $("syncStatus");
  clearTimeout(syncSavedTimer);
  el.classList.add("show-label");
  syncSavedTimer = setTimeout(() => el.classList.remove("show-label"), 2000);
}

const syncBusy = () => syncRunning || syncQueue.length > 0 || syncError !== null;

// Keeps the quick-start copy in this browser up to date
function saveCaches() {
  if (!isConnected()) return;
  ["post", "story", "highlight"].forEach(saveList);
  savePillars();
  saveProfile();
}

// Fetches everything from Notion and redraws. Waits if changes are still being saved,
// or if a form or Plan mode is open, so nothing you're doing gets overwritten.
async function refreshFromNotion({ force = false } = {}) {
  if (!isConnected() || PREVIEW) return;
  if (!force && (syncBusy() || isOpen(formModal) || planMode)) { refreshWanted = true; return; }
  refreshWanted = false;
  const firstLoad = posts.length + stories.length + highlights.length === 0;
  if (firstLoad) { syncLoading = true; renderSyncStatus(); }
  try {
    // Only active posts are loaded (auto-tidy tells the bridge which old published ones to skip)
    const before = tidyBefore(settings.tidyAfter);
    const data = await bridgeFetch("/api/all" + (before ? "?before=" + before : ""));
    syncLoading = false;
    if (syncBusy() || isOpen(formModal) || planMode) { refreshWanted = true; renderSyncStatus(); return; }   // something changed meanwhile
    // Newer bridges send note counts and load notes when a post is opened; older ones send every note
    notesOnDemand = data.notesOnDemand === true;
    if (typeof data.published === "string" && data.published) publishedName = data.published;
    orderLimit = typeof data.orderLimit === "number" ? data.orderLimit : null;
    posts = (data.posts || []).map(i => normalizeItem(i, "post")).filter(Boolean);
    stories = (data.stories || []).map(i => normalizeItem(i, "story")).filter(Boolean);
    highlights = (data.highlights || []).map(i => normalizeItem(i, "highlight")).filter(Boolean);
    pillars = cleanPillars(data.pillars) || [];
    if (data.statuses) setStatusList(data.statuses);       // your Status choices from Notion
    // Your settings, as kept in Notion (they win over this browser's copy, which iPhones wipe)
    if ("settings" in data) {
      settings = adoptNotionSettings(data.settings);
      applyTheme(settings.theme);
    }
    if (data.profile) {
      const p = cleanProfile(data.profile);
      if (!data.profile.avatar) p.avatar = profile.avatar;       // keep the old picture if none in Notion
      profile = p;
    } else {
      profile = blankProfile();                                  // the Profile tab in Notion is empty
    }
    lastRefresh = Date.now();
    saveCaches();
    renderAll();
    renderSyncStatus();
    if (view === "archive") loadArchived();          // the Archived list is loaded separately
    if (isOpen(detailModal) && current) {
      if (findItem(current.kind, current.id)) openDetail(current.kind, current.id);
      else closeDetail();
    }
    return true;                     // tells the Refresh button it really reloaded
  } catch (error) {
    syncLoading = false;
    renderSyncStatus();
    if (error.setup) { runSetup(); return; }        // your first visit: build the database
    console.error(error);
    showToast("Couldn’t load from Notion: " + error.message, true);
  }
}

// ---------- First-time setup ----------
// The first time you open your Gridly link, the bridge builds the Gridly database in
// the empty Notion page they shared (about 30 seconds). This shows a pop-up meanwhile.
let setupRunning = false;
let setupTries = 0;
let setupDone = false;
const PRIVATE_PAGE_WARNING = "One important thing: keep this Notion page private. Don’t publish it to the web or share it " +
  "with people you don’t trust, because anyone who can open the page can see and change your Gridly.";
function showSetup(title, text, { busy = true, retry = false } = {}) {
  $("setupTitle").textContent = title;
  $("setupText").textContent = text;
  $("setupSpinner").hidden = !busy;
  $("setupActions").hidden = !retry;
  showModal($("setupModal"));
  if (retry) $("setupRetry").focus();
}
async function runSetup() {
  if (setupRunning) return;
  setupRunning = true;
  setupTries++;
  showSetup("Setting up your Gridly…", "Gridly is making its database in your Notion page. This takes about 30 seconds. Please keep this page open.");
  try {
    await bridgeFetch("/api/setup", { method: "POST", body: {} });
    setupRunning = false;
    showSetup("Your Gridly is ready!", "Loading your grid…");
    // Cloudflare can take a few seconds to pass the news on, so a "not set up yet" answer
    // right after this just runs the (quick) setup check again. After 4 tries: ask to reload.
    if (setupTries > 4) {
      showSetup("Almost ready", "Notion is still catching up. Please reload this page in a minute.", { busy: false, retry: true });
      $("setupRetry").textContent = "Reload";
      return;
    }
    await refreshFromNotion({ force: true });
    if (setupRunning) return;                        // still catching up: the setup check runs again
    // Ready: stays open with the "keep it private" warning until "Got it"
    setupDone = true;
    showSetup("Your Gridly is ready!", PRIVATE_PAGE_WARNING, { busy: false, retry: true });
    $("setupRetry").textContent = "Got it";
  } catch (error) {
    setupRunning = false;
    if (error.status === 423) {                      // already being set up in another window
      showSetup("Almost there…", "Gridly is being set up in another window. Waiting a moment…");
      setTimeout(runSetup, 20000);
      return;
    }
    showSetup("Setup didn’t finish", error.message, { busy: false, retry: true });
    $("setupRetry").textContent = "Try again";
  }
}
$("setupRetry").addEventListener("click", () => {
  if (setupDone) hideModal($("setupModal"));
  else if (setupTries > 4) location.reload();
  else runSetup();
});

// Notion's picture links expire after about an hour: reload before that happens
let refreshSoonTimer = null;
function scheduleRefresh() {
  if (!isConnected() || refreshSoonTimer || Date.now() - lastRefresh < 2 * 60 * 1000) return;
  refreshSoonTimer = setTimeout(() => { refreshSoonTimer = null; refreshFromNotion(); }, 1500);
}
setInterval(() => {
  if (isConnected() && !document.hidden && Date.now() - lastRefresh > 40 * 60 * 1000) refreshFromNotion();
}, 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (isConnected() && !document.hidden && Date.now() - lastRefresh > 40 * 60 * 1000) refreshFromNotion();
});

// ----- Grid order numbers (Notion keeps the order in a "Grid order" column) -----
// Makes sure every item in a list has a number. Gives back the items that changed.
function ensureOrders(list) {
  if (list.every(i => typeof i.order === "number")) return [];
  list.forEach((item, index) => { item.order = index + 1; });
  return list.slice();
}

// Sends order numbers for these items (their IDs are read when it's their turn,
// so items that were just created already have their Notion ID)
// kind "highlight" tells the bridge to use the Highlights tab's "Order" column.
// Sent in small batches (up to 40 at a time), so the bridge stays within Cloudflare's free limits.
function queueOrder(items, kind) {
  for (let i = 0; i < items.length; i += 40) {
    const changes = items.slice(i, i + 40).map(item => ({ id: item.id, order: item.order }));
    queueRequest("Saving order", "POST", "/api/order", { kind: kind === "highlight" ? "highlight" : "content", changes });
  }
}

// When Gridly opens: send again whatever was still waiting when it last closed.
// It first looks at Notion, so nothing is added twice (e.g. a post or note that did arrive).
async function resendUnsent() {
  // Very new ones may belong to another Gridly that's open right now (e.g. a second tab)
  const waiting = pendingList.filter(e => Date.now() - e.at > 60 * 1000);
  if (!waiting.length) return;
  let fresh;
  try { fresh = await bridgeFetch("/api/all"); } catch (error) { return; }     // offline: try again next time
  const all = [...(fresh.posts || []), ...(fresh.stories || []), ...(fresh.highlights || [])];
  const byGridlyId = new Map(all.filter(i => i.gridlyId).map(i => [i.gridlyId, i.id]));
  let lostNew = 0, lostFiles = 0;
  for (const e of waiting) {
    const body = e.body || {};
    if (e.method === "POST" && e.path === "/api/items") {
      const gid = body.item && body.item.gridlyId;
      if (gid && byGridlyId.has(gid)) { renamePending(gid, byGridlyId.get(gid)); dropPending(e); continue; }   // it did arrive
      if (e.files) { lostNew++; dropPending(e); continue; }                     // its photo/video is gone
    } else if (e.files) {
      lostFiles++;                                                              // the words are sent again; the new file isn't
    }
    if (e.method === "POST" && e.path === "/api/notes") {
      const post = all.find(i => i.id === body.postId);
      if (!isNotionId(body.postId)) { dropPending(e); continue; }              // its post never reached Notion
      // Did it arrive after all? (A newer bridge sends notes only on request.)
      let notes = post && Array.isArray(post.comments) ? post.comments : null;
      if (!notes && fresh.notesOnDemand) {
        try { notes = (await bridgeFetch("/api/notes?post=" + encodeURIComponent(body.postId))).notes || []; } catch (error) { notes = null; }
      }
      if (notes && notes.some(n => n.text === body.text && n.author === body.author)) { dropPending(e); continue; }
    }
    if (e.path === "/api/order") {
      body.changes = (body.changes || []).filter(c => isNotionId(c.id));
      if (!body.changes.length) { dropPending(e); continue; }
    }
    const last = e.path.split("/").pop();
    if (/^\/api\/(items|notes)\/[^/]+$/.test(e.path) && !isNotionId(last)) { dropPending(e); continue; }   // never reached Notion
    queueSync(e.label || "Saving to Notion", async () => {
      try {
        await bridgeFetch(e.path, { method: e.method, body: e.method === "DELETE" ? undefined : e.body });
      } catch (error) {
        if (error.status === 404 && e.method !== "POST") return;               // already gone from Notion: nothing to do
        throw error;
      }
    }, e);
  }
  if (lostNew || lostFiles) {
    const parts = [];
    if (lostNew) parts.push(`${lostNew} new ${lostNew === 1 ? "post" : "posts"}`);
    if (lostFiles) parts.push(`${lostFiles} photo/video ${lostFiles === 1 ? "change" : "changes"}`);
    showToast(`Gridly closed before ${parts.join(" and ")} reached Notion. Please add ${lostNew + lostFiles === 1 ? "it" : "them"} again.`, true);
  }
}

// A number between the item's new neighbours, so only that one item has to change
function placeBetween(list, index) {
  const before = list[index - 1];
  const after = list[index + 1];
  if (before && after) return (before.order + after.order) / 2;
  // Moved to the very end: stay above the first older post that wasn't loaded (archived or tidied)
  if (before && orderLimit !== null && before.order + 1 >= orderLimit && orderLimit > before.order) return (before.order + orderLimit) / 2;
  if (before) return before.order + 1;
  if (after) return after.order - 1;
  return 1;
}

// ----- Files for Notion -----
// What to send for a cover picture: an upload, a copy of another item's cover, or a web address
async function coverSpec(src, copyFrom) {
  if (copyFrom) return { copyFrom: copyFrom.id };
  if (src.startsWith("data:")) return uploadToNotion(await dataUrlToBlob(src), "cover.jpg");
  if (src.startsWith("blob:")) return uploadToNotion(await (await fetch(src)).blob(), "cover.jpg");
  return { url: src, name: "photo.jpg" };
}

// A new photo/video for Notion. Videos get a small preview copy first.
async function mediaSpec(blob, baseName, isVideo) {
  if (isVideo) {
    const preview = await makeVideoPreview(blob, p => syncProgress(`Preparing video preview ${Math.round(p * 100)}%`));
    syncProgress("Uploading video");
    return uploadToNotion(preview.blob, `${baseName}.${preview.ext}`);
  }
  syncProgress("Uploading photo");
  return uploadToNotion(blob, `${baseName}.jpg`);
}

// Puts what Notion sent back (its ID and fresh picture links) into the item on screen
function applyFromNotion(item, saved) {
  item.id = saved.id;
  if (saved.image) item.image = saved.image;
  if (saved.slides) { item.slides = saved.slides; item.slideKinds = saved.slideKinds; }
  if (saved.video) item.video = saved.video;
  delete item.keepPhoto; delete item.keepVideo;
  if (Number.isInteger(saved.keepPhoto)) item.keepPhoto = saved.keepPhoto;
  if (Number.isInteger(saved.keepVideo)) item.keepVideo = saved.keepVideo;
}

