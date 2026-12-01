/* GRIDLY · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY – widget-grid.js: Drawing the screen
   3. Helpers (archived, pinned, auto-tidy, filter) · 4. Drawing the profile, highlights,
   toolbar and grids · tiles · live Canva designs
   Part of the widget (index.html). Load order: gridly-data.js, then
   widget-state, widget-grid, widget-plan, widget-popup, widget-editor, widget-start.
   All files share the same names (no modules), so a function in one file can use
   anything from another once everything has loaded.
   ============================================================ */

// ---------- 3. HELPER FUNCTIONS ----------
// "2025-11-02" -> "Nov 2"
function formatShortDate(iso) {
  const d = parseDate(iso);
  return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "No date";
}

// "2025-11-02" -> "November 2, 2025"
function formatLongDate(iso) {
  const d = parseDate(iso);
  return d ? d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "No date";
}

// Picks white or dark text so words stay readable on any pillar color
function readableTextColor(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const brightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return brightness > 0.62 ? "#1c1917" : "#ffffff";
}

function getList(kind) {
  if (kind === "post") return posts;
  if (kind === "story") return stories;
  return highlights;
}
function setList(kind, list) {
  if (kind === "post") posts = list;
  else if (kind === "story") stories = list;
  else highlights = list;
}
const isReel = item => item.type === "video";
// Archived = hidden from the grid but kept (like Instagram's Archive)
const isArchived = item => item.hidden === true;
// Pinned posts (up to 3, like Instagram) always come first in the Main Grid
const MAX_PINNED = 3;
const isPinned = item => item.pinned === true;
// Auto-tidy (Settings → "Hide published posts older than"): published posts and stories
// with an older publish date are tidied away. They stay saved; find them in ••• → Archived.
let publishedName = "Published";       // what Notion calls the Published status now (it can be renamed)
const isTidied = item => {
  const before = tidyBefore(settings.tidyAfter);
  return Boolean(before) && !isPinned(item) && !isArchived(item) &&
    item.status === publishedName && Boolean(item.date) && item.date < before;
};
const isActive = item => !isArchived(item) && !isTidied(item);
const shownPosts = () => {
  const shown = posts.filter(isActive);
  return [...shown.filter(isPinned), ...shown.filter(i => !isPinned(i))];
};
const pinnedCount = () => posts.filter(i => isPinned(i) && !isArchived(i)).length;
const shownStories = () => stories.filter(isActive);
const archivedCount = () => posts.filter(isArchived).length + stories.filter(isArchived).length;
const reelPosts = () => posts.filter(i => isReel(i) && isActive(i));
// ----- Grid filter (a temporary view: nothing is changed or saved; reloading clears it) -----
// Ticked statuses and pillars. Within a group = any of them; between the two groups = both.
// Pillars apply to posts and reels only (stories don't have one). "" = "No pillar".
const gridFilter = { statuses: new Set(), pillars: new Set() };
const filterOn = () => gridFilter.statuses.size + gridFilter.pillars.size > 0;
function matchesFilter(item, kind) {
  if (gridFilter.statuses.size && !gridFilter.statuses.has(item.status)) return false;
  if (kind === "post" && gridFilter.pillars.size && !gridFilter.pillars.has(findPillar(item.pillarId) ? item.pillarId : "")) return false;
  return true;
}
const filteredPosts = () => shownPosts().filter(i => matchesFilter(i, "post"));

// How many notes a post has: its loaded notes, or (before they're loaded) Notion's count
const noteCountOf = item => (Array.isArray(item.comments) ? item.comments.length : item.noteCount || 0);
const findItem = (kind, id) => getList(kind).find(item => item.id === id);
const findPillar = id => pillars.find(p => p.id === id);

// Replays the soft fade-in animation on an element
function playEnter(el) {
  el.classList.remove("view-enter");
  void el.offsetWidth;                 // forces the browser to notice the change
  el.classList.add("view-enter");
}

// The posts we actually show (not archived, and the "posts shown" setting). Nothing is deleted.
function visiblePosts() {
  const shown = filteredPosts();
  return settings.postLimit === "all" ? shown : shown.slice(0, settings.postLimit);
}

// ---------- 4. DRAWING THE SCREEN ----------
function renderAll() {
  renderProfile();
  renderHighlights();
  renderChrome();
  renderGrids();
}

// Adds the clickable website link under the bio
function addProfileLink(box, href) {
  if (!href) return;
  const a = document.createElement("a");
  a.href = href;                       // already checked: only http/https links get here
  a.target = "_blank";                 // opens in a new tab
  a.rel = "noopener noreferrer";
  a.textContent = displayUrl(href);
  box.appendChild(a);
}

// Profile block (shown only when "Show bio" is on)
function renderProfile() {
  $("postCount").textContent = shownPosts().length;
  $("reelCount").textContent = reelPosts().length;
  $("storyCount").textContent = shownStories().length;

  profileSection.hidden = !settings.showBio;
  if (profileSection.hidden) return;

  const avatar = $("avatar");
  if (avatar.getAttribute("src") !== profile.avatar) avatar.src = profile.avatar;
  $("username").textContent = profile.username;       // shown without "@", like the design
  $("displayName").textContent = profile.displayName;
  $("displayName").hidden = !profile.displayName;
  $("bio").textContent = profile.bio;
  $("bio").hidden = !profile.bio;

  const links = $("profileLinks");
  links.innerHTML = "";
  addProfileLink(links, profile.website);
  links.hidden = links.children.length === 0;
}

// Round highlights with names (shown only when "Show highlights" is on)
function renderHighlights() {
  highlightsRow.hidden = !settings.showHighlights;
  if (highlightsRow.hidden) return;

  highlightsRow.innerHTML = "";
  highlights.forEach(h => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "highlight";
    const circle = document.createElement("span");
    circle.className = "hl-circle";
    const img = document.createElement("img");
    img.src = h.image;
    img.alt = "";
    img.addEventListener("error", () => { img.style.display = "none"; scheduleRefresh(); });   // expired Notion link → reload
    circle.appendChild(img);
    const label = document.createElement("span");
    label.className = "hl-label";
    label.textContent = h.caption || "Highlight";
    btn.append(circle, label);
    btn.addEventListener("click", () => (planMode ? openForm("highlight", h.id) : openDetail("highlight", h.id)));
    highlightsRow.appendChild(btn);
  });

  // "New" button at the end of the row
  const add = document.createElement("button");
  add.type = "button";
  add.className = "highlight";
  add.setAttribute("aria-label", "Add highlight");
  add.innerHTML = '<span class="hl-circle hl-new">+</span><span class="hl-label">New</span>';
  add.addEventListener("click", () => openForm("highlight"));
  highlightsRow.appendChild(add);
}

// Tabs, menu switches, Plan button, Plan bar
function renderChrome() {
  document.querySelectorAll(".tab").forEach(tab => {
    const isActive = tab.dataset.view === view;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
  });

  $("toggleBio").setAttribute("aria-checked", String(settings.showBio));
  $("toggleHighlights").setAttribute("aria-checked", String(settings.showHighlights));
  const archived = archivedCount();
  $("archiveCount").textContent = archived ? String(archived) : "";

  // Connected to Notion: Notion keeps your content (and its Trash can bring things back),
  // so the backup is a text-only copy and Restore isn't offered (it couldn't put anything back into Notion)
  const notionMode = isConnected();
  $("exportLabel").textContent = notionMode ? "Download a text copy" : "Save a backup";
  $("exportBtn").title = notionMode ? "Captions, dates, statuses, notes and settings as a file. Pictures stay in Notion." : "Everything, including photos and videos, as one file";
  $("importBtn").hidden = notionMode;
  $("notionRestoreNote").hidden = !notionMode;
  // Plan button: green with the words "Plan mode" while Plan mode is on
  const planBtn = $("planBtn");
  planBtn.classList.toggle("on", planMode);
  planBtn.setAttribute("aria-pressed", String(planMode));
  planBtn.setAttribute("aria-label", planMode ? "Leave Plan mode" : "Turn on Plan mode to rearrange posts");
  planBtn.dataset.tip = planMode ? "Leave Plan mode" : "Plan";
  // Filter button: a "Filtered" pill while some posts are filtered out
  const filterBtn = $("filterBtn");
  filterBtn.classList.toggle("is-filtered", filterOn());
  filterBtn.dataset.tip = filterOn() ? "Change or clear the filter" : "Filter";
  filterBtn.setAttribute("aria-label", filterOn() ? "Filter is on. Change or clear it" : "Filter posts");
  // In Plan mode the toolbar becomes the Plan bar (style.css hides Create, the cloud and Refresh)
  $("planActions").hidden = !planMode;
  app.classList.toggle("plan-on", planMode);
  renderSelectBar();                 // Select mode: its buttons and the bar at the bottom

}

// Fills the Status menu in the form (keeps a status that isn't in the list any more)
function fillStatusSelect(current) {
  const select = $("statusSelect");
  select.innerHTML = "";
  const names = statusList.map(s => s.name);
  if (current && !names.includes(current)) names.push(current);
  names.forEach(name => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  });
  select.value = current || defaultStatus();
}

// What an empty tab shows. Plain text = just a quiet line (used by Archived).
// An object = icon, title, one line and a Create button for that type.
function emptyMessage(empty) {
  const div = document.createElement("div");
  div.className = "empty";
  if (typeof empty === "string") { div.textContent = empty; return div; }

  div.classList.add("empty-state");
  // Reuse the tab's own icon, so the empty tab and its tab button always match
  const tabIcon = document.querySelector(`.tab[data-view="${empty.tab}"] svg`);
  if (tabIcon) {
    const circle = document.createElement("span");
    circle.className = "empty-icon";
    circle.appendChild(tabIcon.cloneNode(true));
    div.appendChild(circle);
  }
  const title = document.createElement("p");
  title.className = "empty-title";
  title.textContent = empty.title;
  const line = document.createElement("p");
  line.className = "empty-text";
  line.textContent = empty.text;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-primary";
  if (!empty.plain) button.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  else button.className = "btn btn-outline";       // "Clear filter": a quiet button without the "+"
  button.appendChild(document.createTextNode(empty.button));
  button.addEventListener("click", empty.create);
  div.append(title, line, button);
  return div;
}

const EMPTY = {
  filtered: {
    title: "No posts match this filter", text: "Try other choices, or clear the filter.",
    button: "Clear filter", plain: true, create: () => clearFilter()
  },
  feed: {
    tab: "feed", title: "Start your grid", text: "Plan your first post and see how it fits your feed.",
    button: "Create post", create: () => openForm("post")
  },
  reels: {
    tab: "reels", title: "Plan your first reel", text: "Reels show up here and in your main grid.",
    button: "Create reel", create: () => openForm("post", null, "video")
  },
  stories: {
    tab: "stories", title: "Plan your first story", text: "Stories you plan show up here.",
    button: "Create story", create: () => openForm("story")
  }
};

// Redraws a grid only when something in it actually changed. Rebuilding tiles reloads every
// live Canva design (slow, and they flicker), so things like showing the bio or switching
// back to a tab leave the tiles as they are.
function gridFingerprint(kind, list, mode) {
  const pillarPart = mode === "pillars" ? pillars.map(p => p.id + p.color + p.name).join("|") : "";
  return JSON.stringify([kind, mode, planMode, planMode && selecting, filterOn(), pillarPart, list.map(i => [
    i.id, i.image, i.canva, i.type, i.video, i.slides ? i.slides.length : 0, i.pinned, i.hidden,
    i.status, statusColor(i.status), i.date, i.caption, i.pillarId, noteCountOf(i), isTidied(i)
  ])]);
}

function fillGrid(el, kind, list, mode, emptyText) {
  const fingerprint = gridFingerprint(kind, list, mode);
  if (el.dataset.fingerprint === fingerprint && el.firstElementChild) return;   // nothing changed
  el.dataset.fingerprint = fingerprint;
  el.innerHTML = "";   // clear old tiles
  if (list.length === 0) {
    el.appendChild(emptyMessage(emptyText));
    return;
  }
  list.forEach(item => el.appendChild(buildTile(item, kind, mode)));
}

// Only one grid is visible at a time. The Main Grid also serves the Pillars view.
function renderGrids() {
  const showMain = view === "feed" || view === "pillars";
  grid.hidden = !showMain;
  reelGrid.hidden = view !== "reels";
  storyGrid.hidden = view !== "stories";
  $("archiveView").hidden = view !== "archive";

  const shown = visiblePosts();
  // With a filter on, an empty tab says "No posts match this filter" (with a Clear filter button)
  const emptyFor = normal => (filterOn() ? { ...EMPTY.filtered, tab: normal.tab } : normal);
  if (showMain) fillGrid(grid, "post", shown, view === "pillars" ? "pillars" : "feed", emptyFor(EMPTY.feed));
  // Reels tab: every post of type Reel, tall like on Instagram (they're in the Main Grid too)
  if (view === "reels") fillGrid(reelGrid, "post", reelPosts().filter(i => matchesFilter(i, "post")), "reels", emptyFor(EMPTY.reels));
  if (view === "stories") fillGrid(storyGrid, "story", shownStories().filter(i => matchesFilter(i, "story")), "feed", emptyFor(EMPTY.stories));
  if (view === "archive") renderArchive();
  layoutCanvaFrames();
  loadCanvaSizes();

  // "Showing 12 of 15 posts" line (only when some posts are hidden by the setting)
  const note = $("limitNote");
  const total = filteredPosts().length;
  note.hidden = !(showMain && shown.length < total);
  $("limitText").textContent = `Showing ${shown.length} of ${total} ${filterOn() ? "matching " : ""}posts ·`;
}

// Pin / Unpin the post open in the pop-up (up to 3 pinned, like Instagram)
function togglePin(kind, id, { stay = false } = {}) {   // stay: keep the edit pop-up open
  const item = findItem(kind, id);
  if (!item || kind !== "post" || isArchived(item)) return;
  const pin = !isPinned(item);
  if (pin && pinnedCount() >= MAX_PINNED) {
    showToast(`You can pin up to ${MAX_PINNED} posts. Unpin one first.`, true);
    return;
  }
  if (pin) item.pinned = true;
  else delete item.pinned;
  saveList(kind);
  queueRequest(pin ? "Pinning" : "Unpinning", "PATCH", "/api/items/" + item.id, { kind, item: { pinned: pin } });
  if (!stay) closeDetail();
  renderAll();
  if (stay) renderEditorButtons();
  const noun = isReel(item) ? "Reel" : "Post";
  showToast(pin ? `${noun} pinned to the top of your grid.` : `${noun} unpinned.`);
}

// ⋯ menu → Archived: posts and stories hidden from the grid
function renderArchive() {
  const archivedPosts = posts.filter(isArchived);
  const archivedStories = stories.filter(isArchived);
  fillGrid($("archiveGrid"), "post", archivedPosts, "feed", archiveLoading ? "" : "Nothing archived. Open a post and click Archive to hide it from your grid.");
  $("archiveStoriesTitle").hidden = archivedStories.length === 0;
  $("archiveStoryGrid").hidden = archivedStories.length === 0;
  fillGrid($("archiveStoryGrid"), "story", archivedStories, "feed", "");
  // "Older published": tidied away by auto-tidy (still saved)
  const olderPosts = posts.filter(isTidied);
  const olderStories = stories.filter(isTidied);
  $("olderSection").hidden = olderPosts.length + olderStories.length === 0;
  $("olderGrid").hidden = olderPosts.length === 0;
  $("olderStoryGrid").hidden = olderStories.length === 0;
  fillGrid($("olderGrid"), "post", olderPosts, "feed", "");
  fillGrid($("olderStoryGrid"), "story", olderStories, "feed", "");
  $("archiveLoading").hidden = !archiveLoading;
}

// Notion mode (newer bridge): archived and tidied-away posts aren't loaded with the grid,
// so they're fetched when you open ••• → Archived, and added to the lists from then on.
let archiveLoading = false;
async function loadArchived() {
  if (!isConnected() || PREVIEW || !notesOnDemand || archiveLoading) return;
  archiveLoading = true;
  renderArchive();
  try {
    const before = tidyBefore(settings.tidyAfter);
    const data = await bridgeFetch("/api/archived" + (before ? "?before=" + before : ""));
    if (typeof data.published === "string" && data.published) publishedName = data.published;
    for (const [kind, list] of [["post", data.posts], ["story", data.stories]]) {
      const have = new Set(getList(kind).map(i => i.id));
      const extra = (list || []).map(i => normalizeItem(i, kind)).filter(i => i && !have.has(i.id));
      if (!extra.length) continue;
      // Kept in grid order (by position number), not just added at the end: Plan mode works out
      // a moved post's new number from its neighbours in this list, so they must be in order.
      const place = i => (typeof i.order === "number" ? i.order : Infinity);
      setList(kind, [...getList(kind), ...extra].sort((a, b) => (place(a) === place(b) ? 0 : place(a) < place(b) ? -1 : 1)));
    }
  } catch (error) {
    console.warn("Couldn’t load the Archived list", error);
    showToast("Couldn’t load your archived posts: " + error.message, true);
  } finally {
    archiveLoading = false;
  }
  renderAll();
}

// Archive / Unarchive the item open in the pop-up
function toggleArchive(kind, id, { stay = false } = {}) {   // stay: keep the edit pop-up open
  const item = findItem(kind, id);
  if (!item || kind === "highlight") return;
  const archive = !isArchived(item);
  const changes = { hidden: archive };
  if (archive) {
    item.hidden = true;
    if (isPinned(item)) { delete item.pinned; changes.pinned = false; }   // archived posts aren't pinned
  } else {
    delete item.hidden;
  }
  saveList(kind);
  queueRequest(archive ? "Archiving" : "Unarchiving", "PATCH", "/api/items/" + item.id, { kind, item: changes });
  if (!stay) closeDetail();
  renderAll();
  if (stay) renderEditorButtons();
  const noun = kind === "post" && isReel(item) ? "Reel" : kind === "story" ? "Story" : "Post";
  showToast(archive ? `${noun} archived. Find it in ⋯ → Archived.` : `${noun} is back in your grid.`);
}

// Builds one tile. We create elements one by one (instead of pasting text
// into the HTML) so anything you type, like a caption, can never break the page.
function buildTile(item, kind, mode) {
  const tile = document.createElement("div");
  tile.className = "tile" + (KIND[kind].tall || mode === "reels" ? " tall" : "");
  tile.dataset.id = item.id;
  tile.dataset.kind = kind;
  tile.tabIndex = 0;                 // lets keyboard users reach it
  tile.setAttribute("role", "button");
  const noun = kind === "post" && isReel(item) ? "reel" : KIND[kind].noun;
  tile.setAttribute("aria-label", noun + ": " + (item.caption || "no caption"));

  if (mode === "pillars") {
    // Pillars view: colored block with the pillar's name instead of the photo
    const pillar = findPillar(item.pillarId);
    const label = document.createElement("span");
    label.className = "pillar-label";
    tile.classList.add("pillar-tile");
    if (pillar) {
      tile.style.background = pillar.color;
      tile.style.color = readableTextColor(pillar.color);
      label.textContent = pillar.name || "Unnamed";
    } else {
      tile.classList.add("no-pillar");
      label.textContent = "No pillar";
    }
    tile.appendChild(label);
    // Pointing at the block quickly fades it to the post's photo (see .pillar-photo in style.css)
    if (item.image) {
      const photo = document.createElement("img");
      photo.className = "pillar-photo";
      photo.src = item.image;
      photo.alt = "";
      photo.loading = "lazy";
      photo.referrerPolicy = "no-referrer";
      photo.addEventListener("error", () => photo.remove());
      tile.appendChild(photo);
    }
  } else {
    if (item.image) {
      const img = document.createElement("img");
      img.src = item.image;
      img.alt = item.caption || "Image";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      // If a photo fails to load (no internet), show a plain beige square
      img.addEventListener("error", () => { img.style.display = "none"; scheduleRefresh(); });   // expired Notion link → reload
      tile.appendChild(img);
    } else if (!item.canva) {
      // No picture (e.g. a reel added straight in Notion): show the video's first frame
      const firstVideo = item.video ||
        (item.slides && item.slideKinds && item.slideKinds[0] === "video" ? item.slides[0] : "");
      if (firstVideo) tile.appendChild(videoFrame(firstVideo));
    }
    // A live Canva design on top of the photo (the photo shows while it loads)
    if (item.canva) tile.appendChild(canvaFrame(item, "tile-canva"));

    // Corner icon: reel or carousel (not needed in the Reels tab, where everything is a reel)
    const typeKey = kind === "post" && mode !== "reels" ? item.type : null;
    if (typeKey === "video" || typeKey === "carousel") {
      const badge = document.createElement("span");
      badge.className = "type-icon";
      badge.title = typeKey === "video" ? "Reel" : "Carousel";
      badge.innerHTML = ICONS[typeKey];
      tile.appendChild(badge);
      tile.classList.add("has-type");
    }

    // Normal view, on a computer: pointing at a tile dims it a little and shows
    // how many notes the post has (speech bubble + number), if it has any
    if (!planMode) {
      const hover = document.createElement("span");
      hover.className = "tile-hover";
      const count = noteCountOf(item);
      if (count) {
        hover.title = count + (count === 1 ? " note" : " notes");
        hover.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.6A8.4 8.4 0 1 1 21 11.5z"/></svg>';
        const number = document.createElement("span");
        number.textContent = String(count);
        hover.appendChild(number);
      }
      tile.appendChild(hover);
    }
  }

  // Pinned posts get a pin in the corner (Main Grid only, like Instagram)
  if (kind === "post" && mode !== "reels" && isPinned(item) && !isArchived(item)) {
    tile.classList.add("is-pinned");
    const pin = document.createElement("span");
    pin.className = "pin-icon";
    pin.title = "Pinned";
    pin.innerHTML = ICONS.pin;
    tile.appendChild(pin);
  }

  // Plan mode only: three small dark labels on the tile. The date itself is never deleted.
  if (planMode) {
    // Top-left: short date ("Nov 2")
    const badge = document.createElement("span");
    badge.className = "tile-label date-badge";
    badge.textContent = formatShortDate(item.date);
    tile.appendChild(badge);

    // Bottom-left: the status as words with a small colored dot ("● Scheduled").
    // Long status names are cut short with "…" (style.css); pointing at it shows the full name.
    if (item.status) {
      const status = document.createElement("span");
      status.className = "tile-label status-label";
      status.title = item.status;
      const dot = document.createElement("i");
      dot.className = "status-dot";
      dot.style.background = statusColor(item.status);
      const name = document.createElement("span");
      name.className = "status-name";
      name.textContent = item.status;
      status.append(dot, name);
      tile.appendChild(status);
    }

    // Top-right: number of notes (speech bubble + number), only when the post has notes
    const count = noteCountOf(item);
    if (count) {
      const c = document.createElement("span");
      c.className = "tile-label notes-label";
      c.title = count + (count === 1 ? " note" : " notes");
      c.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.6A8.4 8.4 0 1 1 21 11.5z"/></svg>';
      c.appendChild(document.createTextNode(String(count)));
      tile.appendChild(c);
    }
  }

  // Selecting (Plan mode → Select): a tick circle in the bottom-right corner; tapping ticks it
  const picking = planMode && selecting && view !== "archive";
  if (picking) {
    tile.classList.add("selectable");
    const tick = document.createElement("span");
    tick.className = "select-tick";
    tick.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4L18 8.5"/></svg>';
    tile.appendChild(tick);
    markTile(tile);
  }

  // Normal mode: view it (and its notes). Plan mode: open the edit pop-up to change it.
  // Selecting: tick or untick it.
  const open = () => (picking ? toggleSelected(tile) : planMode ? openForm(kind, item.id) : openDetail(kind, item.id));
  tile.addEventListener("click", open);
  tile.addEventListener("keydown", e => {
    if (e.key === "Enter" || (picking && e.key === " ")) { e.preventDefault(); open(); }
  });

  // Dragging is ONLY switched on when Plan mode is ON (and paused while selecting)
  if (planMode && !picking) {
    tile.draggable = true;
    addDragEvents(tile);   // mouse dragging
    addTouchDrag(tile);    // finger dragging
  } else if (mode !== "pillars" && item.video) {
    // Outside Plan mode, videos play on hover (or touch and hold)
    addVideoPreview(tile, item.video);
  }
  return tile;
}

// A still frame from a video, used as the picture when a post has no cover
function videoFrame(ref) {
  const video = document.createElement("video");
  video.className = "tile-video";
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.setAttribute("aria-hidden", "true");
  video.addEventListener("error", () => { video.remove(); scheduleRefresh(); });   // expired Notion link → reload
  mediaSrc(ref).then(src => { if (src) video.src = src + "#t=0.1"; });          // a tiny bit in, so it isn't black
  return video;
}

// A Canva design, live, in a frame (Canva's own "smart embed" page)
function canvaFrame(item, className) {
  const frame = document.createElement("iframe");
  frame.className = className;
  frame.src = item.canva;
  frame.title = "Canva design: " + (item.caption || "no caption");
  // Tiles load when scrolled into view; the pop-up loads right away
  // (it's built while the pop-up is still hidden, and "lazy" would never start it)
  frame.loading = className === "tile-canva" ? "lazy" : "eager";
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.allow = "fullscreen";
  frame.setAttribute("allowfullscreen", "");
  frame.dataset.canva = item.canva;
  if (className === "tile-canva") {
    frame.tabIndex = -1;                 // the tile itself is what you click / tab to
    frame.setAttribute("aria-hidden", "true");
  } else {
    // Pop-up: the frame takes the design's own shape (no dark bars), up to 9:16
    const size = canvaSizes[item.canva];
    if (size) frame.style.aspectRatio = `${size.width} / ${Math.min(size.height, size.width * 16 / 9)}`;
  }
  return frame;
}

// ----- Fitting Canva designs into tiles -----
// Canva's viewer shrinks a design to fit its frame (dark bars around it) and puts its
// toolbar over the bottom. Once we know the design's real size (the bridge asks Canva),
// the frame gets exactly the design's shape and is zoomed to fill the tile, centered,
// like a photo. The toolbar is cropped off.
const CANVA_SIZES_KEY = "gridly-canva-sizes";
const CANVA_VIEW_WIDTH = 600;            // the frame is drawn this wide, then zoomed
const CANVA_TOOLBAR = 64;                // height of Canva's toolbar inside the frame
let canvaSizes = (() => {
  try { return JSON.parse(localStorage.getItem(CANVA_SIZES_KEY) || "{}") || {}; } catch (error) { return {}; }
})();
const canvaAsking = new Set();

function layoutCanvaFrames() {
  document.querySelectorAll(".tile-canva").forEach(frame => {
    const size = canvaSizes[frame.dataset.canva];
    const tile = frame.parentElement;
    const tw = tile ? tile.clientWidth : 0;
    const th = tile ? tile.clientHeight : 0;
    if (!size || !tw || !th) return;      // unknown size or not on screen: keep the simple layout
    const w = CANVA_VIEW_WIDTH;
    const h = w * size.height / size.width;              // the design fills the frame exactly
    const visible = Math.max(h - CANVA_TOOLBAR, h * 0.5); // the part above the toolbar
    const s = Math.max(tw / w, th / visible) * 1.01;    // a hair bigger, so no thin edge shows
    const x = (tw - w * s) / 2;
    const y = (th - visible * s) / 2;
    frame.classList.add("fitted");
    frame.style.width = w + "px";
    frame.style.height = h + "px";
    frame.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  });
}

// Asks the bridge (once per design) how big each Canva design is
async function loadCanvaSizes() {
  if (!isConnected() || PREVIEW) return;
  const wanted = [...new Set([...posts, ...stories].map(i => i.canva).filter(c => c && !canvaSizes[c] && !canvaAsking.has(c)))];
  for (const embed of wanted) {
    canvaAsking.add(embed);
    try {
      const size = await bridgeFetch("/api/canva-size?url=" + encodeURIComponent(canvaOpenUrl(embed)));
      canvaSizes[embed] = { width: size.width, height: size.height };
      try { localStorage.setItem(CANVA_SIZES_KEY, JSON.stringify(canvaSizes)); } catch (error) { /* ignore */ }
      layoutCanvaFrames();
    } catch (error) {
      console.warn("Couldn't get the Canva design's size", error);   // the simple layout is kept
    }
  }
}

let canvaResizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(canvaResizeTimer);
  canvaResizeTimer = setTimeout(layoutCanvaFrames, 150);
});

// Plays a tile's video, muted, while the mouse is over it or a finger holds it.
// (In Plan mode touch-and-hold is used for dragging instead, so this is off there.)
function addVideoPreview(tile, ref) {
  let video = null;
  let wanted = false;
  let holdTimer = null;
  let held = false;
  let startX = 0, startY = 0;

  async function start() {
    wanted = true;
    const src = await mediaSrc(ref);
    if (!wanted || video || !src || !tile.isConnected) return;
    video = document.createElement("video");
    video.className = "tile-video";
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute("aria-hidden", "true");
    video.src = src;
    tile.insertBefore(video, tile.querySelector(".type-icon"));
    tile.classList.add("previewing");
    video.play().catch(() => {});
  }
  function stop() {
    wanted = false;
    if (video) { video.pause(); video.remove(); video = null; }
    tile.classList.remove("previewing");
  }

  // Mouse: hover. Phones also send a fake "hover" when tapped, so ignore those.
  tile.addEventListener("mouseenter", () => { if (Date.now() - lastTouch > 800) start(); });
  tile.addEventListener("mouseleave", stop);
  tile.addEventListener("click", stop);

  // Touch: press and hold to play, let go to stop
  tile.addEventListener("touchstart", e => {
    lastTouch = Date.now();
    if (e.touches.length !== 1) return;
    held = false;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    holdTimer = setTimeout(() => {
      held = true;
      start();
      if (navigator.vibrate) navigator.vibrate(15);
    }, 300);
  }, { passive: true });
  tile.addEventListener("touchmove", e => {
    const t = e.touches[0];
    if (!held && (Math.abs(t.clientX - startX) > 10 || Math.abs(t.clientY - startY) > 10)) clearTimeout(holdTimer);
  }, { passive: true });
  tile.addEventListener("touchend", e => {
    lastTouch = Date.now();
    clearTimeout(holdTimer);
    if (held) {
      e.preventDefault();          // a hold shouldn't also open the pop-up
      held = false;
      stop();
    }
  });
  tile.addEventListener("touchcancel", () => { clearTimeout(holdTimer); held = false; stop(); });
  tile.addEventListener("contextmenu", e => { if (held || wanted) e.preventDefault(); });
}

