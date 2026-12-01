/* GRIDLY · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY – settings.js
   Everything you change here is a DRAFT until you press
   "Save Changes". The preview shows the draft; nothing is
   written to localStorage until you save.
   ============================================================ */

const TABS = ["general", "profile", "pillars", "connection"];
const PALETTE = ["#9db8c9", "#d8a7a0", "#b5c4a1", "#e0b872", "#c4a9c9", "#a9c4c0", "#c9a98f"];
const TRASH_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';

// Posts are only read here (to count pillars and clean up after a deleted pillar)
let posts = loadList("post") || [];

let draft = null;       // the settings being edited: { settings, profile, pillars }
let savedJson = "";     // what was last saved, as text (used to spot changes)
let imageBusy = false;

// ---------- Draft handling ----------
function startFromSaved() {
  const state = { settings: loadSettings(), profile: loadProfile(), pillars: loadPillars() };
  draft = JSON.parse(JSON.stringify(state));   // a separate copy we can change freely
  savedJson = JSON.stringify(state);
}

const isDirty = () => JSON.stringify(draft) !== savedJson;

// Called after every change
function changed() {
  renderSaveBar();
  sendPreview();
}

// Sends the draft to the preview frame (the widget redraws itself).
// The preview only exists once you've clicked "Preview" (it never opens by itself).
function sendPreview() {
  const frame = $("previewFrame");
  if (!frame.getAttribute("src") || !frame.contentWindow) return;
  frame.contentWindow.postMessage({
    type: "gridly-preview",
    settings: draft.settings,
    profile: draft.profile,
    pillars: draft.pillars
  }, location.origin);                  // only Gridly's own page (the preview) may receive it
}
$("previewFrame").addEventListener("load", sendPreview);

// "Preview" in the bottom bar: opens the real widget (showing your unsaved changes) in a pop-up
function openPreview() {
  const frame = $("previewFrame");
  if (!frame.getAttribute("src")) frame.src = "index.html?preview=1";   // loaded the first time only
  else sendPreview();
  showModal($("previewModal"));
  $("previewClose").focus();
}
function closePreview() { hideModal($("previewModal")); }
$("previewBtn").addEventListener("click", openPreview);
$("previewClose").addEventListener("click", closePreview);
$("previewModal").addEventListener("click", e => { if (e.target === $("previewModal")) closePreview(); });

// ---------- Tabs ----------
function showTab(name) {
  if (!TABS.includes(name)) name = "general";
  TABS.forEach(t => { $("panel-" + t).hidden = t !== name; });
  document.querySelectorAll(".s-tab").forEach(btn => {
    const on = btn.dataset.tab === name;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", String(on));
  });
  try { history.replaceState(null, "", "#" + name); } catch (error) { /* ignore */ }
}
document.querySelectorAll(".s-tab").forEach(btn =>
  btn.addEventListener("click", () => showTab(btn.dataset.tab)));

// ---------- General tab ----------
// A row of choice buttons. Clicking one changes the draft.
function buildSeg(id, options, setValue) {
  const box = $(id);
  box.innerHTML = "";
  options.forEach(([value, label]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "seg-btn";
    btn.textContent = label;
    btn.dataset.value = String(value);
    btn.addEventListener("click", () => { setValue(value); renderGeneral(); changed(); });
    box.appendChild(btn);
  });
}

function paintSeg(id, current) {
  document.querySelectorAll("#" + id + " .seg-btn").forEach(btn => {
    const on = btn.dataset.value === String(current);
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  });
}

function renderGeneral() {
  const s = draft.settings;
  $("setBio").setAttribute("aria-checked", String(s.showBio));
  $("setHighlights").setAttribute("aria-checked", String(s.showHighlights));
  paintSeg("segTheme", s.theme);
  $("viewSelect").value = s.defaultView;
  $("limitSelect").value = String(s.postLimit);
  $("tidySelect").value = s.tidyAfter;
}

// Theme is the one setting that applies RIGHT AWAY (no need to press Save changes):
// the page changes at once and the choice is saved straight into this browser.
// Your other unsaved changes stay unsaved.
buildSeg("segTheme", [["light", "Light"], ["dark", "Dark"], ["auto", "Auto"]], v => {
  draft.settings.theme = v;
  updateSettings({ theme: v });                       // saved now, keeping every other saved setting as it was
  const saved = JSON.parse(savedJson);
  saved.settings.theme = v;                           // so the theme never counts as an "unsaved change"
  savedJson = JSON.stringify(saved);
  applyTheme(v);
});

// "Opens on" and "Posts shown" are dropdowns
$("viewSelect").addEventListener("change", () => {
  draft.settings.defaultView = $("viewSelect").value;
  changed();
});
// Auto-tidy: published posts and stories older than this are hidden (and not loaded). Pinned ones stay.
$("tidySelect").addEventListener("change", () => {
  draft.settings.tidyAfter = $("tidySelect").value;
  changed();
});
$("limitSelect").addEventListener("change", () => {
  const v = $("limitSelect").value;
  draft.settings.postLimit = v === "all" ? "all" : Number(v);
  changed();
});

$("setBio").addEventListener("click", () => {
  draft.settings.showBio = !draft.settings.showBio;
  renderGeneral(); changed();
});
$("setHighlights").addEventListener("click", () => {
  draft.settings.showHighlights = !draft.settings.showHighlights;
  renderGeneral(); changed();
});

// ---------- Profile & bio tab ----------
function setAvatarPreview(src) {
  if (src) {
    $("avatarPreview").src = src;
    $("avatarPreview").hidden = false;
    $("avatarPreviewText").hidden = true;
  } else {
    $("avatarPreview").removeAttribute("src");
    $("avatarPreview").hidden = true;
    $("avatarPreviewText").hidden = false;
  }
}

// Fills the boxes from the draft (used at the start, after Save and after Discard)
function renderProfileFields() {
  const p = draft.profile;
  $("usernameInput").value = p.username;
  $("displayNameInput").value = p.displayName;
  $("bioInput").value = p.bio;
  $("websiteInput").value = p.website;
  updateBioCount();
  setAvatarPreview(p.avatar);
}

// "24 / 150" under the bio
function updateBioCount() {
  $("bioCount").textContent = `${$("bioInput").value.length} / ${$("bioInput").maxLength}`;
}

const cleanUsername = text => text.trim().replace(/^@+/, "").replace(/\s+/g, "");

$("usernameInput").addEventListener("input", () => {
  draft.profile.username = cleanUsername($("usernameInput").value);
  changed();
});
$("usernameInput").addEventListener("blur", () => { $("usernameInput").value = draft.profile.username; });
$("displayNameInput").addEventListener("input", () => { draft.profile.displayName = $("displayNameInput").value; changed(); });
$("bioInput").addEventListener("input", () => { draft.profile.bio = $("bioInput").value; updateBioCount(); changed(); });
$("websiteInput").addEventListener("input", () => { draft.profile.website = $("websiteInput").value; changed(); });

$("avatarInput").addEventListener("change", async () => {
  const file = $("avatarInput").files[0];
  if (!file) return;
  $("profileError").textContent = "";
  imageBusy = true;
  try {
    draft.profile.avatar = await readAndResizeImage(file, IMAGE_MAX_SIDE.avatar, 2 * 1024 * 1024);
    setAvatarPreview(draft.profile.avatar);
    changed();
  } catch (error) {
    $("profileError").textContent = error.message;   // friendly message, no crash
  } finally {
    imageBusy = false;
    $("avatarInput").value = "";
  }
});

// ---------- Pillars tab ----------
function renderPillarRows() {
  const list = $("pillarRows");
  list.innerHTML = "";

  if (draft.pillars.length === 0) {
    const note = document.createElement("p");
    note.className = "empty-note";
    note.textContent = "No pillars yet. Add your first one below.";
    list.appendChild(note);
  }

  draft.pillars.forEach(p => {
    const row = document.createElement("div");
    row.className = "row-card";

    const color = document.createElement("input");
    color.type = "color";
    color.className = "color-input";
    color.value = p.color;
    color.setAttribute("aria-label", "Color for " + (p.name || "this pillar"));
    color.addEventListener("input", () => { p.color = color.value; hex.value = color.value.toUpperCase(); hex.classList.remove("invalid"); changed(); });

    // Hex box: type a code like #E1306C directly (the swatch opens the full picker)
    const hex = document.createElement("input");
    hex.type = "text";
    hex.className = "hex-input";
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.value = p.color.toUpperCase();
    hex.title = "Hex color code, e.g. #E1306C";
    hex.setAttribute("aria-label", "Hex color for " + (p.name || "this pillar"));
    hex.addEventListener("input", () => {
      let v = hex.value.trim();
      if (v && v[0] !== "#") v = "#" + v;
      if (/^#[0-9a-f]{3}$/i.test(v)) v = "#" + v.slice(1).split("").map(c => c + c).join("");
      const ok = /^#[0-9a-f]{6}$/i.test(v);
      hex.classList.toggle("invalid", !ok);
      if (ok) { p.color = v.toLowerCase(); color.value = p.color; changed(); }
    });
    hex.addEventListener("blur", () => { hex.value = p.color.toUpperCase(); hex.classList.remove("invalid"); });

    const name = document.createElement("input");
    name.type = "text";
    name.maxLength = 30;
    name.value = p.name;
    name.placeholder = "Pillar name";
    name.setAttribute("aria-label", "Pillar name");
    name.addEventListener("input", () => { p.name = name.value; changed(); });

    const used = posts.filter(post => post.pillarId === p.id).length;
    const count = document.createElement("span");
    count.className = "row-count";
    count.textContent = used + (used === 1 ? " post" : " posts");

    const del = document.createElement("button");
    del.type = "button";
    del.className = "icon-btn";
    del.title = "Delete pillar";
    del.setAttribute("aria-label", "Delete " + (p.name || "pillar"));
    del.innerHTML = TRASH_ICON;                 // fixed icon we wrote ourselves
    del.addEventListener("click", () => deletePillar(p.id));

    row.append(color, hex, name, count, del);
    list.appendChild(row);
  });
}

async function deletePillar(id) {
  const pillar = draft.pillars.find(p => p.id === id);
  if (!pillar) return;
  const used = posts.filter(post => post.pillarId === id).length;
  const label = pillar.name.trim() ? `the “${pillar.name.trim()}” pillar` : "this pillar";
  const message = used > 0
    ? `Delete ${label}? ${used} post${used === 1 ? "" : "s"} will become “No pillar”. (Applied when you save.)`
    : `Delete ${label}? (Applied when you save.)`;
  const ok = await askConfirm(message, "Delete");
  if (!ok) return;
  draft.pillars = draft.pillars.filter(p => p.id !== id);
  renderPillarRows();
  changed();
}

$("addPillar").addEventListener("click", () => {
  draft.pillars.push({ id: uid(), name: "", color: PALETTE[draft.pillars.length % PALETTE.length] });
  renderPillarRows();
  const inputs = document.querySelectorAll("#pillarRows input[type='text']");
  if (inputs.length) inputs[inputs.length - 1].focus();
  changed();
});

// ---------- Save bar ----------
// "● Unsaved changes" in the header, and Discard / Save changes switched on, after any change
function renderSaveBar() {
  const dirty = isDirty();
  const status = $("saveStatus");
  status.textContent = "Unsaved changes";
  status.hidden = !dirty;
  $("saveBtn").disabled = !dirty;
  $("discardBtn").disabled = !dirty;
}

// Checks everything. Returns the first problem found, or null if all is fine.
function findProblem() {
  const p = draft.profile;
  if (!p.username) return { tab: "profile", box: "profileError", text: "Please enter a username." };
  if (normalizeUrl(p.website) === null)
    return { tab: "profile", box: "profileError", text: "That website address doesn’t look right. Example: yourwebsite.com" };

  const seen = new Set();
  for (const pillar of draft.pillars) {
    const name = pillar.name.trim();
    if (!name) return { tab: "pillars", box: "pillarsError", text: "Every pillar needs a name." };
    if (seen.has(name.toLowerCase()))
      return { tab: "pillars", box: "pillarsError", text: `You have two pillars called “${name}”.` };
    seen.add(name.toLowerCase());
  }
  return null;
}

// Notion mode: sends the pillar and profile changes to Notion (before saving them here)
// New pillars that already reached Notion in a save that then failed partway (e.g. the internet
// dropped). Pressing Save again must update them, not make them a second time.
const pillarsMadeInNotion = new Set();
async function saveSettingsToNotion() {
  const before = JSON.parse(savedJson);
  const oldPillars = new Map(before.pillars.map((p, i) => [p.id, { ...p, index: i }]));
  for (const [i, p] of draft.pillars.entries()) {
    const old = oldPillars.get(p.id);
    const pillar = { name: p.name, color: p.color, order: i + 1 };
    if (!old && !pillarsMadeInNotion.has(p.id)) {
      const saved = await bridgeFetch("/api/pillars", { method: "POST", body: { pillar } });
      p.id = saved.id;                                     // now it has its Notion ID
      pillarsMadeInNotion.add(p.id);
    } else if (!old || old.name !== p.name || old.color !== p.color || old.index !== i) {
      await bridgeFetch("/api/pillars/" + p.id, { method: "PATCH", body: { pillar } });
    }
  }
  const removed = before.pillars.filter(o => !draft.pillars.some(p => p.id === o.id)).map(o => o.id);
  for (const id of removed) await bridgeFetch("/api/pillars/" + id, { method: "DELETE" });
  // Posts that used a deleted pillar become "No pillar" in Notion too
  for (const post of posts.filter(p => removed.includes(p.pillarId))) {
    await bridgeFetch("/api/items/" + post.id, { method: "PATCH", body: { kind: "post", item: { pillarId: "" } } });
  }

  const p = draft.profile;
  const profileChanged = ["username", "displayName", "bio", "website", "avatar"]
    .some(k => p[k] !== before.profile[k]);
  if (profileChanged) {
    const profile = { username: p.username, displayName: p.displayName, bio: p.bio, website: p.website };
    if (p.avatar !== before.profile.avatar) {
      profile.avatar = p.avatar.startsWith("data:")
        ? await uploadToNotion(await dataUrlToBlob(p.avatar), "profile-picture.jpg")
        : (p.avatar ? { url: p.avatar } : null);
    }
    await bridgeFetch("/api/profile", { method: "PUT", body: { profile } });
  }
}

async function saveChanges() {
  if (!isDirty()) return;
  if (imageBusy) { showToast("Please wait, the photo is still being prepared.", true); return; }

  $("profileError").textContent = "";
  $("pillarsError").textContent = "";
  const problem = findProblem();
  if (problem) {
    showTab(problem.tab);
    $(problem.box).textContent = problem.text;
    return;
  }

  // Tidy up what was typed
  const p = draft.profile;
  p.displayName = p.displayName.trim();
  p.bio = p.bio.trim();
  p.website = normalizeUrl(p.website);
  draft.pillars.forEach(pillar => { pillar.name = pillar.name.trim(); });

  if (isConnected()) {
    const btn = $("saveBtn");
    btn.disabled = true;
    $("saveStatus").textContent = "Saving to Notion…";
    $("saveStatus").hidden = false;
    try {
      await saveSettingsToNotion();
    } catch (error) {
      console.error(error);
      showToast("Couldn’t save to Notion: " + error.message, true);
      renderSaveBar();
      return;
    }
  }

  // Posts that used a deleted pillar become "No pillar"
  const stillThere = new Set(draft.pillars.map(pillar => pillar.id));
  let postsChanged = false;
  posts.forEach(post => {
    if (post.pillarId && !stillThere.has(post.pillarId)) { post.pillarId = ""; postsChanged = true; }
  });

  const ok =
    writeStorage(KEYS.settings, draft.settings) &&
    writeStorage(KEYS.profile, draft.profile) &&
    writeStorage(KEYS.pillars, draft.pillars) &&
    (!postsChanged || writeStorage(KEYS.posts, posts));
  if (!ok) return;                 // writeStorage already showed an error message

  savedJson = JSON.stringify(draft);
  applyTheme(draft.settings.theme);
  renderProfileFields();
  renderPillarRows();
  renderSaveBar();
  sendPreview();
  showToast(isConnected() ? "Settings saved to Notion ✓" : "Settings saved ✓");
}

async function discardChanges() {
  if (!isDirty()) return;
  const ok = await askConfirm("Your settings changes haven’t been saved.", "Discard",
    { title: "Discard changes?", cancelLabel: "Keep editing" });
  if (!ok) return;
  startFromSaved();
  renderAll();
  sendPreview();
}

$("saveBtn").addEventListener("click", saveChanges);
$("discardBtn").addEventListener("click", discardChanges);

// Back arrow with unsaved changes: Gridly asks itself, because the browser's own
// warning (below) often doesn't show inside Notion
document.querySelector(".back-link").addEventListener("click", async e => {
  if (!isDirty()) return;
  e.preventDefault();
  const href = e.currentTarget.href;
  const ok = await askConfirm("Your settings changes haven’t been saved.", "Discard",
    { title: "Discard changes?", cancelLabel: "Keep editing" });
  if (!ok) return;
  startFromSaved();                                  // drop the draft, so the browser doesn't ask again
  location.href = href;
});

// Closing or reloading the page with unsaved changes (only where the browser allows it)
window.addEventListener("beforeunload", e => {
  if (isDirty()) { e.preventDefault(); e.returnValue = ""; }
});

// Escape closes the "Are you sure?" box, or the preview
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (isOpen($("confirmModal"))) closeConfirm(false);
  else if (isOpen($("previewModal"))) closePreview();
});

// ---------- CONNECTION TAB: connect to Notion through the bridge ----------
// Not connected: only the Notion card (grey cloud, the form).
// Connected: green cloud card with "Edit connection" / "Disconnect", the embed link, and the copy tool.
function renderConnection() {
  const on = isConnected();
  $("connNotCard").hidden = on;
  $("connDone").hidden = !on;
  // Pointing at the green cloud shows which bridge Gridly uses
  if (on) $("connUrlTip").title = "Bridge: " + CONNECTION.url.replace(/^https?:\/\//, "");
  renderEmbedBox();
  renderMoveCard();
}

// "Edit connection": shows the same form inside the Connected card (click again to hide it)
$("editConnBtn").addEventListener("click", () => {
  const slot = $("editConnSlot");
  const open = !slot.contains($("connForm"));
  if (open) {
    slot.appendChild($("connForm"));
    $("bridgeUrl").value = CONNECTION.url;
    $("bridgeCode").value = "";
    $("connError").textContent = "";
    $("connectBtn").textContent = "Save connection";
    $("bridgeUrl").focus();
  } else {
    $("connNotCard").appendChild($("connForm"));
  }
  $("editConnBtn").setAttribute("aria-expanded", String(open));
});

// The eye button shows or hides the access code
$("showCode").addEventListener("click", () => {
  const box = $("bridgeCode");
  const show = box.type === "password";
  box.type = show ? "text" : "password";
  $("showCode").setAttribute("aria-pressed", String(show));
  $("showCode").setAttribute("aria-label", show ? "Hide the access code" : "Show the access code");
  $("showCode").title = show ? "Hide" : "Show";
});

// ----- Link for a Notion "Embed" block -----
// Gridly's online address + the bridge details after "#". (The part after "#"
// never leaves the browser, and Gridly removes it from the address bar after reading it.)
const isOnline = () => location.protocol === "https:";

function embedLink() {
  // Online, Cloudflare shortens "settings.html" to "settings", so both are removed
  const app = location.origin + location.pathname.replace(/settings(\.html)?$/, "");
  // The bridge address is only added when it differs from the one in config.js
  const bridge = CONNECTION.url === CONFIG_BRIDGE_URL ? "" : `bridge=${encodeURIComponent(CONNECTION.url)}&`;
  return `${app}#${bridge}code=${encodeURIComponent(CONNECTION.code)}`;
}

function renderEmbedBox() {
  if (!isConnected()) return;
  // Online: just the button (the message after copying says what to do next).
  // Opened from the files on this computer: the link can't be made, so a note explains why.
  $("embedBtn").hidden = !isOnline();
  $("embedNote").hidden = isOnline();
  $("embedNote").textContent = "Open Gridly from its online address (after you put it on Cloudflare Pages or GitHub Pages) to get this link. It isn't available when Gridly is opened from the files on your computer.";
}

$("embedBtn").addEventListener("click", async () => {
  const link = embedLink();
  const box = $("embedLink");
  box.value = link;
  try {
    await navigator.clipboard.writeText(link);
    showToast("Link copied ✓ In Notion, type /embed, paste the link and press Embed link.");
  } catch (error) {
    // Some browsers block copying: show the link so it can be copied by hand
    box.hidden = false;
    box.focus();
    box.select();
    showToast("Press Ctrl+C to copy the selected link.");
  }
});

$("connectBtn").addEventListener("click", async () => {
  const errorBox = $("connError");
  errorBox.textContent = "";
  let url = $("bridgeUrl").value.trim();
  if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
  try { url = new URL(url).origin; } catch (error) { url = ""; }       // just the address, no extra path
  const conn = cleanConnection({ url, code: $("bridgeCode").value });
  if (!conn) { errorBox.textContent = "Please enter the bridge address (https://…workers.dev) and your access code."; return; }

  const btn = $("connectBtn");
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Checking…";
  try {
    await bridgeFetch("/api/ping", {}, conn);       // (a new Gridly's database is made when it first opens)
  } catch (error) {
    errorBox.textContent = error.status === 401 ? "The bridge didn’t accept that access code." : error.message;
    btn.disabled = false;
    btn.textContent = label;
    return;
  }
  if (isDirty() && !(await askConfirm("You have unsaved settings. Connect anyway and lose them?", "Connect"))) {
    btn.disabled = false;
    btn.textContent = label;
    return;
  }
  saveConnection(conn);
  savedJson = JSON.stringify(draft);                 // no "unsaved changes" warning while reloading
  location.hash = "connection";
  location.reload();
});

$("disconnectBtn").addEventListener("click", async () => {
  const ok = await askConfirm("Gridly will show what’s saved in this browser again. Nothing in Notion is deleted.", "Disconnect",
    { title: "Disconnect from Notion?" });
  if (!ok) return;
  forgetConnection();
  savedJson = JSON.stringify(draft);
  location.hash = "connection";
  location.reload();
});

// ----- Copy what's in this browser into Notion -----
// (Older Gridly versions came with sample posts, which may still be saved in a browser: never copied)
const isSample = item => /picsum\.photos\/seed\/gridly/.test(item.image || "");

// What's saved in this browser (not in Notion)
function localContent() {
  return {
    posts: loadList("post", true) || [],
    stories: loadList("story", true) || [],
    highlights: loadList("highlight", true) || [],
    pillars: cleanPillars(readStorage(KEYS.pillars, true)) || [],
    profile: loadProfile(true)
  };
}

// Only YOUR posts are copied (the sample posts Gridly came with are always skipped)
function renderMoveCard() {
  if (!isConnected()) return;
  const c = localContent();
  const mine = [...c.posts, ...c.stories, ...c.highlights].filter(item => !isSample(item));
  $("moveBtn").disabled = mine.length === 0;
  if (mine.length === 0 && !$("moveStatus").textContent) {
    $("moveStatus").textContent = "There’s nothing saved in this browser to copy.";
  }
}

let stopMove = false;

// A file for Notion from what's saved in this browser
async function localFileSpec(src, baseName, progress) {
  if (!src) return null;
  if (src.startsWith("data:")) return uploadToNotion(await dataUrlToBlob(src), baseName + ".jpg");
  if (/^https:\/\//i.test(src)) return { url: src };
  if (isMediaRef(src)) {
    const blob = await mediaGet(src);
    if (!blob) return null;                                   // file missing on this device
    if ((blob.type || "").startsWith("video/")) {
      const preview = await makeVideoPreview(blob, p => progress(`making video preview ${Math.round(p * 100)}%`));
      return uploadToNotion(preview.blob, `${baseName}.${preview.ext}`);
    }
    return uploadToNotion(blob, baseName + ".jpg");
  }
  return null;
}

async function moveToNotion() {
  const includeSamples = false;          // sample posts are never copied
  const status = $("moveStatus");
  const say = text => { status.textContent = text; };
  stopMove = false;
  $("moveBtn").hidden = true;
  $("moveStop").hidden = false;

  try {
    say("Checking what's already in Notion…");
    const existing = await bridgeFetch("/api/all");
    const done = new Set([...existing.posts, ...existing.stories, ...existing.highlights].map(i => i.gridlyId).filter(Boolean));
    const c = localContent();

    // 1. Pillars (matched by name, so they aren't created twice)
    const pillarIds = {};
    const byName = new Map(existing.pillars.map(p => [p.name.trim().toLowerCase(), p.id]));
    for (const [i, p] of c.pillars.entries()) {
      const key = p.name.trim().toLowerCase();
      if (!byName.has(key)) {
        say(`Copying pillar “${p.name}”…`);
        const saved = await bridgeFetch("/api/pillars", { method: "POST", body: { pillar: { name: p.name, color: p.color, order: existing.pillars.length + i + 1, gridlyId: p.id } } });
        byName.set(key, saved.id);
      }
      pillarIds[p.id] = byName.get(key);
    }

    // 2. Profile (only if Notion doesn't have one yet)
    if (!existing.profile) {
      say("Copying your profile…");
      const p = c.profile;
      const profile = { username: p.username, displayName: p.displayName, bio: p.bio, website: p.website };
      const avatar = await localFileSpec(p.avatar, "profile-picture", () => {});
      if (avatar) profile.avatar = avatar;
      await bridgeFetch("/api/profile", { method: "PUT", body: { profile } });
    }

    // 3. Posts, stories, highlights (in your grid order, after anything already in Notion)
    const lists = [["post", c.posts, existing.posts], ["story", c.stories, existing.stories], ["highlight", c.highlights, existing.highlights]];
    const todo = [];
    lists.forEach(([kind, list, already]) => {
      const start = Math.max(0, ...already.map(i => i.order || 0));
      list.forEach((item, index) => {
        if (!done.has(item.id) && (includeSamples || !isSample(item))) todo.push({ kind, item, order: start + index + 1 });
      });
    });
    let copied = 0;
    for (const { kind, item, order } of todo) {
      if (stopMove) { say(`Stopped. ${copied} copied. Press “Copy to Notion” to continue later.`); return; }
      const label = (item.caption || KIND[kind].noun).slice(0, 40);
      const step = text => say(`Copying ${copied + 1} of ${todo.length}: “${label}” (${text})…`);
      step("uploading");
      const payload = { caption: item.caption, order, gridlyId: item.id };
      if (kind !== "highlight") {
        payload.date = item.date; payload.status = item.status;
        if (item.hidden) payload.hidden = true;
        if (kind === "post" && item.pinned && !item.hidden) payload.pinned = true;
        if (item.canva) payload.canva = item.canva;
      }
      if (kind === "post") { payload.type = item.type; payload.pillarId = pillarIds[item.pillarId] || ""; }
      const cover = await localFileSpec(item.image, "cover", step);
      if (cover) payload.cover = cover;
      if (kind === "post" && item.type === "carousel" && item.slides) {
        payload.slides = [];
        for (const [i, ref] of item.slides.entries()) {
          const spec = await localFileSpec(ref, `slide-${i + 1}`, step);
          if (spec) payload.slides.push(spec);
        }
      }
      if (kind === "post" && item.type === "video" && item.video) {
        const video = await localFileSpec(item.video, "reel-preview", step);
        if (video) payload.video = video;
      }
      const saved = await bridgeFetch("/api/items", { method: "POST", body: { kind, item: payload } });
      for (const note of item.comments || []) {
        await bridgeFetch("/api/notes", { method: "POST", body: { postId: saved.id, text: note.text, author: note.author } });
      }
      copied++;
    }
    say(todo.length ? `✅ Done! ${copied} items copied into Notion.` : "✅ Everything is already in Notion.");
    await loadFromNotion();
  } catch (error) {
    console.error(error);
    say("❌ Stopped: " + error.message + " Press “Copy to Notion” to try again (copied items are skipped).");
  } finally {
    $("moveBtn").hidden = false;
    $("moveStop").hidden = true;
  }
}

$("moveBtn").addEventListener("click", moveToNotion);
$("moveStop").addEventListener("click", () => { stopMove = true; $("moveStatus").textContent = "Stopping after this item…"; });

// Notion mode: get the latest pillars, profile and posts when the page opens
async function loadFromNotion() {
  if (!isConnected()) return;
  try {
    const data = await bridgeFetch("/api/all");
    posts = (data.posts || []).map(i => normalizeItem(i, "post")).filter(Boolean);
    writeStorage(KEYS.posts, posts);
    writeStorage(KEYS.stories, (data.stories || []).map(i => normalizeItem(i, "story")).filter(Boolean));
    writeStorage(KEYS.highlights, (data.highlights || []).map(i => normalizeItem(i, "highlight")).filter(Boolean));
    writeStorage(KEYS.pillars, cleanPillars(data.pillars) || []);
    // Your settings, as kept in Notion (they win over this browser's copy, which iPhones wipe)
    if ("settings" in data) applyTheme(adoptNotionSettings(data.settings).theme);
    if (data.profile) {
      const p = cleanProfile(data.profile);
      if (!data.profile.avatar) p.avatar = loadProfile().avatar;
      writeStorage(KEYS.profile, p);
    } else {
      writeStorage(KEYS.profile, blankProfile());               // the Profile tab in Notion is empty
    }
    if (!isDirty()) { startFromSaved(); renderAll(); }
    // Redraw the preview with the latest (only if it has been opened)
    if ($("previewFrame").getAttribute("src")) $("previewFrame").src = "index.html?preview=1";
  } catch (error) {
    showToast("Couldn’t load from Notion: " + error.message, true);
  }
}

// ---------- START ----------
function renderAll() {
  renderGeneral();
  renderProfileFields();
  renderPillarRows();
  renderSaveBar();
  renderConnection();
}

// The connect form starts with the bridge address from config.js
if (!$("bridgeUrl").value) $("bridgeUrl").value = CONNECTION ? CONNECTION.url : CONFIG_BRIDGE_URL;

// The back arrow keeps the Notion connection (the Notion iPhone app forgets it between pages)
document.querySelector(".back-link").href = linkWithConnection("index.html");

startFromSaved();
renderAll();
showTab(location.hash.slice(1));   // settings.html#pillars opens the Pillars tab
// No Gridly link: Settings is only reached through Gridly in Notion, so just the notice
if (!isConnected()) showNoLinkNotice();
else loadFromNotion();
