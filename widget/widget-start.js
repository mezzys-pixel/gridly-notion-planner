/* GRIDLY · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY – widget-start.js: Buttons, menus, backup and start-up (loaded LAST)
   9. Settings preview · 10. Toolbar buttons, ••• menu, filter menu, keyboard · backup and restore ·
   starting the app. This file runs the start-up, so it must load after all the others.
   Part of the widget (index.html). Load order: gridly-data.js, then
   widget-state, widget-grid, widget-plan, widget-popup, widget-editor, widget-start.
   All files share the same names (no modules), so a function in one file can use
   anything from another once everything has loaded.
   ============================================================ */

// ---------- 9. SETTINGS PREVIEW ----------
// When this page is shown inside the Settings page, it listens for the draft
// settings, shows them, and never saves or changes anything.
let previewDefaultView = null;

if (PREVIEW) {
  document.addEventListener("click", e => {
    if (!e.target.closest(".tabs")) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener("keydown", e => {
    if (!e.target.closest(".tabs")) e.stopPropagation();
  }, true);

  window.addEventListener("message", e => {
    const d = e.data;
    // Only messages from Gridly's own Settings page (same address) are accepted
    if (e.source !== window.parent || e.origin !== location.origin || !d || d.type !== "gridly-preview") return;
    try {
      settings = cleanSettings(d.settings);
      profile = cleanProfile(d.profile);
      pillars = cleanPillars(d.pillars) || pillars;
      if (settings.defaultView !== previewDefaultView) {   // only jump tabs when that setting changes
        view = settings.defaultView;
        previewDefaultView = settings.defaultView;
      }
      applyTheme(settings.theme);
      renderAll();
    } catch (error) {
      console.warn("Preview could not update", error);
    }
  });
}

// ---------- 10. BUTTONS AND START ----------
// Opens or closes the small display menu
function setMenu(open) {
  $("menu").hidden = !open;
  $("menuBtn").setAttribute("aria-expanded", String(open));
}

$("menuBtn").addEventListener("click", async e => {
  e.stopPropagation();               // so the "click outside" rule below doesn't instantly close it
  setCreateMenu(false);
  setFilterMenu(false);
  // Opening ••• leaves Plan mode first (and asks, if you moved posts without saving)
  if (planMode && !(await leavePlan())) return;
  setMenu($("menu").hidden);
});
// Clicking anywhere outside the menu closes it
document.addEventListener("click", e => {
  if (!$("menu").hidden && !$("menu").contains(e.target)) setMenu(false);
});

// Quick switches: they apply right away and are saved with the other settings
$("toggleBio").addEventListener("click", () => {
  settings = updateSettings({ showBio: !settings.showBio });
  renderAll();
  if (settings.showBio) playEnter(profileSection);
});
$("toggleHighlights").addEventListener("click", () => {
  settings = updateSettings({ showHighlights: !settings.showHighlights });
  renderAll();
  if (settings.showHighlights) playEnter(highlightsRow);
});

// Tabs: Main Grid / Reels / Stories / Content Pillars
// Switching tabs never turns Plan mode on or off and never changes the order of anything.
// If Plan mode is on, it stays on in the new tab (so you can rearrange posts, then reels,
// then stories), and ONE Save (or Cancel) covers the moves made in every tab.
document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    if (view === tab.dataset.view) return;
    view = tab.dataset.view;
    renderAll();
    const visible = view === "reels" ? reelGrid : view === "stories" ? storyGrid : grid;
    playEnter(visible);
  });
});

// Plan button: starts Plan mode, or leaves it (asking first if you moved posts without saving).
// Save keeps the new order. Cancel leaves the same way the Plan button does.
$("planBtn").addEventListener("click", () => {
  if (planMode) leavePlan();
  else { setCreateMenu(false); setMenu(false); startPlan(); }
});
$("planSave").addEventListener("click", () => endPlan(orderChanged() ? "New order saved." : ""));
$("planCancel").addEventListener("click", leavePlan);
// Select: tick several posts, then Archive or Delete them together
$("planSelect").addEventListener("click", startSelecting);
$("selectDone").addEventListener("click", stopSelecting);
$("selectAll").addEventListener("click", toggleSelectAll);
$("selectArchive").addEventListener("click", archiveSelected);
$("selectDelete").addEventListener("click", deleteSelected);

// Create button: opens a small menu to choose Post or Story
function setCreateMenu(open) {
  $("createMenu").hidden = !open;
  $("addBtn").setAttribute("aria-expanded", String(open));
}

// ----- Filter button and its menu -----
function setFilterMenu(open) {
  $("filterMenu").hidden = !open;
  $("filterBtn").setAttribute("aria-expanded", String(open));
  if (open) renderFilterMenu();
}
// One row per choice: colored dot, name, and a check mark when it's ticked
function filterRow(name, color, ticked, onToggle) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "menu-row filter-row";
  row.setAttribute("role", "menuitemcheckbox");
  row.setAttribute("aria-checked", String(ticked));
  const dot = document.createElement("i");
  dot.className = "filter-dot" + (color ? "" : " none");
  if (color) dot.style.background = color;
  const label = document.createElement("span");
  label.className = "menu-label";
  label.textContent = name;
  row.append(dot, label);
  row.insertAdjacentHTML("beforeend", '<svg class="icon filter-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>');
  row.addEventListener("click", e => { e.stopPropagation(); onToggle(); });
  return row;
}
function renderFilterMenu() {
  const toggle = (set, value) => () => {
    if (set.has(value)) set.delete(value); else set.add(value);
    renderFilterMenu();
    renderAll();
  };
  const statusBox = $("filterStatuses");
  statusBox.innerHTML = "";
  statusList.forEach(s => statusBox.appendChild(
    filterRow(s.name, NOTION_COLORS[s.color] || NOTION_COLORS.default, gridFilter.statuses.has(s.name), toggle(gridFilter.statuses, s.name))));
  const pillarBox = $("filterPillars");
  pillarBox.innerHTML = "";
  pillars.forEach(p => pillarBox.appendChild(
    filterRow(p.name || "Unnamed", p.color, gridFilter.pillars.has(p.id), toggle(gridFilter.pillars, p.id))));
  pillarBox.appendChild(filterRow("No pillar", "", gridFilter.pillars.has(""), toggle(gridFilter.pillars, "")));
  $("filterClear").hidden = !filterOn();
}
function clearFilter() {
  gridFilter.statuses.clear();
  gridFilter.pillars.clear();
  if (!$("filterMenu").hidden) renderFilterMenu();
  renderAll();
}
$("filterBtn").addEventListener("click", e => {
  e.stopPropagation();
  setMenu(false);
  setCreateMenu(false);
  setFilterMenu($("filterMenu").hidden);
});
$("filterClear").addEventListener("click", e => { e.stopPropagation(); clearFilter(); setFilterMenu(false); $("filterBtn").focus(); });
document.addEventListener("click", e => {
  if (!$("filterMenu").hidden && !$("filterMenu").contains(e.target)) setFilterMenu(false);
});
$("addBtn").addEventListener("click", e => {
  e.stopPropagation();
  setMenu(false);
  setFilterMenu(false);
  setCreateMenu($("createMenu").hidden);
  if (!$("createMenu").hidden) $("createPost").focus();
});
document.addEventListener("click", e => {
  if (!$("createMenu").hidden && !$("createMenu").contains(e.target)) setCreateMenu(false);
});
// A post can be a photo, carousel or reel (from the Reels tab it starts as a reel)
$("createPost").addEventListener("click", () => {
  setCreateMenu(false);
  openForm("post", null, view === "reels" ? "video" : null);
});
$("createStory").addEventListener("click", () => {
  setCreateMenu(false);
  openForm("story");
});

// Refresh: reload everything from saved data and redraw
// While it works: the icon spins and "Refreshing…" appears to the left of it.
// When done: "Refreshed" for about 1.5 seconds, then just the icon again.
let refreshLabelTimer = null;
function setRefreshLabel(text, busy = false) {
  const btn = $("refreshBtn");
  clearTimeout(refreshLabelTimer);
  btn.querySelector(".tool-label").textContent = text || btn.querySelector(".tool-label").textContent;
  btn.classList.toggle("show-label", Boolean(text));
  btn.classList.toggle("busy", busy);
  if (text && !busy) refreshLabelTimer = setTimeout(() => setRefreshLabel(""), 1500);
}
$("refreshBtn").addEventListener("click", async () => {
  if ($("refreshBtn").classList.contains("busy")) return;       // already refreshing
  if (isConnected()) {
    if (syncBusy()) { showToast("Still saving to Notion. It will refresh when that’s done."); refreshWanted = true; return; }
    setRefreshLabel("Refreshing…", true);
    const done = await refreshFromNotion();
    if (done) setRefreshLabel("Refreshed");
    else {
      setRefreshLabel("");
      // Put off because Plan mode or a form is open (a real error shows its own message)
      if (refreshWanted) showToast("It will refresh when you’re done here.");
    }
    return;
  }
  setRefreshLabel("Refreshing…", true);
  await new Promise(resolve => setTimeout(resolve, 450));       // long enough to see the spin
  try {
    loadAll();
    renderAll();
    setRefreshLabel("Refreshed");
  } catch (error) {
    console.error(error);
    setRefreshLabel("");
    showToast("Couldn’t refresh. Your saved data is untouched.", true);
  }
});

// Details pop-up buttons
$("closeBtn").addEventListener("click", closeDetail);
detailModal.addEventListener("click", e => { if (e.target === detailModal) closeDetail(); });
$("editBtn").addEventListener("click", () => {
  if (!current) return;
  const { kind, id } = current;
  closeDetail();
  openForm(kind, id);
});
$("deleteBtn").addEventListener("click", () => {
  if (current) deleteItem(current.kind, current.id);
});
$("archiveBtn").addEventListener("click", () => {
  if (current) toggleArchive(current.kind, current.id);
});

// ⋯ menu → Archived, and its "Back to grid" button
$("archiveLink").addEventListener("click", () => {
  setMenu(false);
  view = "archive";
  renderAll();
  playEnter($("archiveView"));
  loadArchived();
});
$("archiveBack").addEventListener("click", () => {
  view = "feed";
  renderAll();
  playEnter(grid);
});

// Cancel button of the add/edit form
$("formCancel").addEventListener("click", requestCloseForm);
$("formClose").addEventListener("click", requestCloseForm);
formModal.addEventListener("click", e => { if (e.target === formModal) requestCloseForm(); });

// Edit pop-up: Post type switch, status dot and caption counter
document.querySelectorAll(".type-opt").forEach(btn => btn.addEventListener("click", () => {
  if ($("typeSelect").value === btn.dataset.type) return;
  $("typeSelect").value = btn.dataset.type;
  $("typeSelect").dispatchEvent(new Event("change"));
}));
$("statusSelect").addEventListener("change", updatePreviewStatus);
$("captionInput").addEventListener("input", updateCaptionCount);
$("dateInput").addEventListener("input", updateDateChip);
$("dateInput").addEventListener("change", updateDateChip);

// Edit pop-up: Pin / Archive change right away (the editor stays open); Delete asks first
const editingTarget = () => (editing && editing.id ? editing : null);
$("formPin").addEventListener("click", () => { const t = editingTarget(); if (t) togglePin(t.kind, t.id, { stay: true }); });
$("formArchive").addEventListener("click", () => { const t = editingTarget(); if (t) toggleArchive(t.kind, t.id, { stay: true }); });
$("formDelete").addEventListener("click", () => { const t = editingTarget(); if (t) deleteItem(t.kind, t.id); });

// Notes inside the edit pop-up can be folded away (click "Notes")
document.querySelector("#commentsBox .comments-title").addEventListener("click", () => {
  const box = $("commentsBox");
  if (box.classList.contains("collapsible")) box.classList.toggle("collapsed");
});

// Pressing Escape closes the top-most open pop-up (or the menu)
document.addEventListener("keydown", e => {
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && isOpen(detailModal) &&
      !isOpen(confirmModal) && !isOpen(formModal) && !["VIDEO", "INPUT", "TEXTAREA"].includes(e.target.tagName)) {
    stepSlide(e.key === "ArrowLeft" ? -1 : 1);
    return;
  }
  if (e.key !== "Escape") return;
  if (isOpen(confirmModal)) closeConfirm(false);
  else if (isOpen(formModal)) requestCloseForm();
  else if (isOpen(detailModal)) closeDetail();
  else if (!$("menu").hidden) { setMenu(false); $("menuBtn").focus(); }
  else if (!$("createMenu").hidden) { setCreateMenu(false); $("addBtn").focus(); }
  else if (!$("filterMenu").hidden) { setFilterMenu(false); $("filterBtn").focus(); }
  else if (planMode && selecting) { stopSelecting(); $("planSelect").focus(); }
});

// ---------- BACKUP: download everything as one file, and restore it ----------
// The file holds posts, stories, highlights, pillars, profile, settings, notes,
// and the uploaded photos/videos themselves, so nothing is lost.
async function exportBackup() {
  setMenu(false);
  showToast("Preparing your backup…");
  try {
    // Notion mode (newer bridge): the grid only holds active posts and no note texts, so the
    // text copy also fetches the archived / tidied posts and every note, to be complete.
    let allPosts = posts, allStories = stories;
    if (isConnected() && notesOnDemand) {
      // (?before = the auto-tidy date, so the "older published" posts are included too)
      const before = tidyBefore(settings.tidyAfter);
      const [hiddenData, notesData] = await Promise.all([
        bridgeFetch("/api/archived" + (before ? "?before=" + before : "")), bridgeFetch("/api/notes")]);
      const byPost = {};
      (notesData.notes || []).forEach(n => { (byPost[n.postId] = byPost[n.postId] || []).push(n); });
      const withNotes = list => list.map(i => (byPost[i.id] ? { ...i, comments: byPost[i.id] } : i));
      const merge = (mine, extra) => withNotes([...mine, ...(extra || []).filter(x => !mine.some(m => m.id === x.id))]);
      allPosts = merge(posts, hiddenData.posts);
      allStories = merge(stories, hiddenData.stories);
    }
    const data = {
      posts: allPosts, stories: allStories, highlights, pillars, profile,
      settings: loadSettings(),
      noteAuthor: readStorage(KEYS.noteAuthor)
    };
    const refs = new Set();
    [...posts, ...stories].forEach(item => itemMediaRefs(item).forEach(ref => refs.add(ref)));

    // Built in pieces, so big videos don't have to fit into one giant piece of text
    const parts = ['{"app":"gridly","version":1,"exportedAt":' + JSON.stringify(new Date().toISOString()) +
                   ',"data":' + JSON.stringify(data) + ',"media":{'];
    let first = true;
    let missing = 0;
    for (const ref of refs) {
      const blob = await mediaGet(ref);
      if (!blob) { missing++; continue; }
      parts.push((first ? "" : ",") + JSON.stringify(ref) + ":" + JSON.stringify(await blobToDataURL(blob)));
      first = false;
    }
    parts.push("}}");

    const file = new Blob(parts, { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = `gridly-backup-${todayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    const mb = (file.size / 1048576).toFixed(1);
    if (isConnected()) showToast("Text copy downloaded ✓ (your pictures stay safe in Notion)");
    else showToast(`Backup downloaded (${mb} MB)` + (missing ? ` · ${missing} file(s) were missing on this device` : ""));
  } catch (error) {
    console.error(error);
    showToast("Couldn’t create the backup. Please try again.", true);
  }
}

async function importBackup(file) {
  setMenu(false);
  if (isConnected()) {
    // Restoring would only change this browser's copy; the next refresh from Notion would undo it
    showToast("Connected to Notion: restore deleted posts from Notion’s Trash instead.", true);
    return;
  }
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch (error) {
    showToast("That file couldn’t be read. Please choose a Gridly backup (.json).", true);
    return;
  }
  if (!backup || backup.app !== "gridly" || !backup.data || typeof backup.data !== "object") {
    showToast("That isn’t a Gridly backup file.", true);
    return;
  }

  // Clean everything first, so a damaged file can't break the app
  const d = backup.data;
  const cleanList = (list, kind) => Array.isArray(list) ? list.map(i => normalizeItem(i, kind)).filter(Boolean) : [];
  const next = {
    posts: cleanList(d.posts, "post"),
    stories: cleanList(d.stories, "story"),
    highlights: cleanList(d.highlights, "highlight"),
    pillars: cleanPillars(d.pillars) || [],
    profile: cleanProfile(d.profile),
    settings: cleanSettings(d.settings)
  };
  const when = new Date(backup.exportedAt);          // shown in your own time zone
  const whenText = isNaN(when.getTime()) ? "" :
    " from " + when.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const ok = await askConfirm(
    `Restore the backup${whenText}? ` +
    `It has ${next.posts.length} posts, ${next.stories.length} stories and ${next.highlights.length} highlights, ` +
    `and it will REPLACE everything currently in Gridly. This can’t be undone.`, "Restore");
  if (!ok) return;

  showToast("Restoring…");
  try {
    // 1. Put the photos/videos back
    const media = backup.media && typeof backup.media === "object" ? backup.media : {};
    for (const [ref, url] of Object.entries(media)) {
      if (!isMediaRef(ref) || typeof url !== "string" || !url.startsWith("data:")) continue;
      await mediaPutWithKey(ref, await (await fetch(url)).blob());
    }
    // 2. Replace the lists and settings
    posts = next.posts;
    stories = next.stories;
    highlights = next.highlights;
    pillars = next.pillars;
    profile = next.profile;
    settings = next.settings;
    const saved = [saveList("post"), saveList("story"), saveList("highlight"),
                   savePillars(), saveProfile(), writeStorage(KEYS.settings, settings)].every(Boolean);
    if (typeof d.noteAuthor === "string" && d.noteAuthor.trim()) writeStorage(KEYS.noteAuthor, d.noteAuthor.trim());
    applyTheme(settings.theme);
    planMode = false;
    planSnapshot = null;
    renderAll();
    if (saved) {
      cleanUpMedia(0);                 // removes files only the old content used
      showToast("Backup restored ✓");
    } else {
      showToast("Restored, but the browser ran out of space while saving. Some items may be missing after a reload.", true);
    }
  } catch (error) {
    console.error(error);
    showToast("Couldn’t restore that backup. Your current content is unchanged after a reload.", true);
  }
}

$("exportBtn").addEventListener("click", exportBackup);

// Notion cloud: after an error, click to try saving again. When everything is saved,
// clicking just shows "Saved to Notion" for a moment. (Reloading from Notion is the Refresh button's job.)
// If the same change has failed twice (for example its post was deleted in Notion meanwhile),
// Retry offers to skip just that change, so everything after it can still be saved.
$("syncStatus").addEventListener("click", async () => {
  if (!syncError) {
    if ($("syncStatus").classList.contains("saved")) flashSavedLabel();
    return;
  }
  const job = syncQueue[0];
  if (job && job.failures >= 2) {
    const skip = await askConfirm(
      `“${job.label}” keeps failing (${syncError.message}). Skip it? Your other changes will then be saved, and Gridly reloads from Notion so the screen matches.`,
      "Skip this change", { title: "One change can’t be saved", cancelLabel: "Try again" });
    if (skip && syncQueue[0] === job) {
      syncQueue.shift();
      dropPending(job.entry);
      refreshWanted = true;                // afterwards, show what Notion really has
    }
  }
  syncError = null;
  runSync();
});
// Don't close the page while changes are still being sent to Notion
window.addEventListener("beforeunload", e => {
  if (isConnected() && syncBusy()) { e.preventDefault(); e.returnValue = ""; }
});
$("importInput").addEventListener("change", () => {
  const file = $("importInput").files[0];
  $("importInput").value = "";
  if (file) importBackup(file);
});
// The "Restore" row is a label for the hidden file box; let Enter/Space open it too
$("importBtn").addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("importInput").click(); }
});

// Removes stored videos/photos that no saved post or reel uses any more
// (e.g. left behind if the page closed mid-save). Files newer than
// minAgeMs are skipped, in case another open tab is saving them right now.
async function cleanUpMedia(minAgeMs = 10 * 60 * 1000) {
  if (PREVIEW) return;
  try {
    // Always checks the browser-only content (local = true): in Notion mode those
    // files are still needed, to copy them into Notion.
    const used = new Set();
    ["post", "reel", "story", "highlight"].forEach(kind =>
      (loadList(kind, true) || []).forEach(item => itemMediaRefs(item).forEach(ref => used.add(ref))));
    const now = Date.now();
    const unused = (await mediaKeys()).filter(ref => {
      if (used.has(ref)) return false;
      const made = parseInt(String(ref).slice("media:i".length, "media:i".length + 8), 36);
      return !(now - made < minAgeMs);
    });
    if (unused.length) mediaDelete(unused);
  } catch (error) {
    console.warn("Media clean-up skipped", error);
  }
}

// ---------- START THE APP ----------
// ••• → Settings keeps the Notion connection (the Notion iPhone app forgets it between pages)
$("settingsLink").href = linkWithConnection("settings.html");
$("limitSettingsLink").href = linkWithConnection("settings.html");   // "Change in Settings" under the grid
// No Gridly link (the website address opened on its own): only the "Open Gridly from Notion" notice
// (The Settings page's preview of the widget is the one exception.)
if (!isConnected() && !PREVIEW) showNoLinkNotice();
else try {
  loadAll();
  view = settings.defaultView;     // open on the tab chosen in Settings
  // Notion mode: no "Restore from backup" (your content lives in Notion)
  if (isConnected()) $("importBtn").hidden = true;
  renderAll();
  renderSyncStatus();
  // Notion mode: first send anything that didn't arrive last time, then load the latest
  if (isConnected()) resendUnsent().catch(error => console.warn(error)).finally(() => refreshFromNotion());
  else cleanUpMedia();
} catch (error) {
  // Last safety net: if anything unexpected goes wrong, start empty and ask for a reload
  // (nothing in Notion is touched)
  console.error("Gridly failed to start normally:", error);
  posts = [];
  stories = [];
  highlights = [];
  pillars = [];
  profile = blankProfile();
  settings = defaultSettings();
  view = settings.defaultView;
  renderAll();
  showToast("Something went wrong opening Gridly. Please reload the page. Your posts in Notion are safe.", true);
}
