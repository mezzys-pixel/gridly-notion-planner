/* GRIDLY · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY – widget-plan.js: Plan mode and drag and drop
   5. Plan mode (start, save, leave) · 6. Dragging with the mouse and with a finger
   7. Selecting several posts (Archive or Delete them together)
   Part of the widget (index.html). Load order: gridly-data.js, then
   widget-state, widget-grid, widget-plan, widget-popup, widget-editor, widget-start.
   All files share the same names (no modules), so a function in one file can use
   anything from another once everything has loaded.
   ============================================================ */

// ---------- 5. PLAN MODE ----------
const idsOf = list => list.map(i => i.id);

// Remember the current order of everything that can be rearranged
function snapshotOrder() {
  const orders = {};                   // Notion mode: each item's order number, to undo on Cancel
  [...posts, ...stories].forEach(i => { orders[i.id] = i.order; });
  return { post: idsOf(posts), story: idsOf(stories), orders };
}

// Did the order change since Plan mode started? (Adding/deleting is ignored.)
function orderChanged() {
  if (!planSnapshot) return false;
  return ["post", "story"].some(kind => {
    const before = planSnapshot[kind];
    const now = idsOf(getList(kind));
    const a = now.filter(id => before.includes(id));
    const b = before.filter(id => now.includes(id));
    return a.join("|") !== b.join("|");
  });
}

function startPlan() {
  if (view === "archive") view = "feed";      // Plan mode arranges the grid, not the archive
  // Moving posts while some are filtered out would put them in confusing places, so the filter goes
  if (filterOn()) { gridFilter.statuses.clear(); gridFilter.pillars.clear(); setFilterMenu(false); showToast("Filter cleared for Plan mode"); }
  if (isConnected()) {
    // Give every item an order number first, so Cancel can undo exactly
    ["post", "story"].forEach(kind => queueOrder(ensureOrders(getList(kind))));
  }
  planSnapshot = snapshotOrder();
  planMode = true;
  renderAll();
}

// Leaves Plan mode and KEEPS the current arrangement (each move was already sent to Notion)
function endPlan(message) {
  selecting = false;
  selected.clear();
  planMode = false;
  planSnapshot = null;
  renderAll();
  if (message) showToast(message);
  if (refreshWanted) refreshFromNotion();
}

// Leaving Plan mode WITHOUT pressing Save (Cancel, the Plan button, opening •••).
// (Switching tabs keeps Plan mode on, so it doesn't come here.)
// No moves made: Plan mode simply turns off.
// Moves made: asks "Discard changes?". "Keep editing" stays in Plan mode;
// "Discard" puts the posts back in the order from when Plan mode started.
// Gives back true when Plan mode is now off, false when you chose to keep editing.
let leavingPlan = false;             // true while the question is on screen
async function leavePlan() {
  if (!planMode) return true;
  if (leavingPlan) return false;
  if (!orderChanged()) { endPlan(); return true; }
  leavingPlan = true;
  const ok = await askConfirm("Your new post order hasn’t been saved.", "Discard",
    { title: "Discard changes?", cancelLabel: "Keep editing" });
  leavingPlan = false;
  if (!ok || !planMode) return !planMode;
  const restored = [];
  ["post", "story"].forEach(kind => {
    const before = planSnapshot[kind];
    const pos = id => before.indexOf(id);   // -1 for items added during Plan mode
    setList(kind, getList(kind).slice().sort((a, b) => pos(a.id) - pos(b.id)));
    // Notion mode: put the old order numbers back
    getList(kind).forEach(item => {
      const old = planSnapshot.orders[item.id];
      if (typeof old === "number" && old !== item.order) { item.order = old; restored.push(item); }
    });
    saveList(kind);
  });
  queueOrder(restored);
  endPlan("Changes discarded.");
  return true;
}

// ---------- 6. DRAG AND DROP ----------
// Moves one item to the position of another, then saves and redraws
function reorder(kind, fromId, toId) {
  if (!planMode) return;            // safety: never reorder outside Plan mode
  const list = getList(kind);
  const from = list.findIndex(i => i.id === fromId);
  const to = list.findIndex(i => i.id === toId);
  if (from === -1 || to === -1 || from === to) return;
  // Pinned posts stay on top: they can only swap places with other pinned posts
  if (kind === "post" && isPinned(list[from]) !== isPinned(list[to])) {
    showToast(isPinned(list[from]) ? "Pinned posts stay at the top. Unpin it first to move it down." : "The top spots are for pinned posts. Pin it to move it there.", true);
    return;
  }

  const [moved] = list.splice(from, 1);   // take it out...
  list.splice(to, 0, moved);              // ...and put it in the new spot
  if (isConnected()) {
    // Only the moved item gets a new number (unless some items have none yet)
    const numbered = ensureOrders(list);
    if (numbered.length) queueOrder(numbered);
    else { moved.order = placeBetween(list, to); queueOrder([moved]); }
  }
  saveList(kind);                         // saved immediately, so nothing is lost
  renderAll();
}

// ----- Mouse dragging -----
function addDragEvents(tile) {
  tile.addEventListener("dragstart", e => {
    dragged = { kind: tile.dataset.kind, id: tile.dataset.id };
    tile.classList.add("dragging");                   // visual feedback: it lifts with a shadow
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragged.id); // required by Firefox
  });

  tile.addEventListener("dragover", e => {
    // Only allow dropping onto tiles of the same kind
    if (!dragged || dragged.kind !== tile.dataset.kind) return;
    e.preventDefault();                               // this is what allows a drop
    tile.classList.add("drag-over");                  // visual feedback: dashed outline
  });

  tile.addEventListener("dragleave", () => tile.classList.remove("drag-over"));

  tile.addEventListener("drop", e => {
    e.preventDefault();
    if (!dragged || dragged.kind !== tile.dataset.kind) return;
    const fromId = dragged.id;
    dragged = null;
    reorder(tile.dataset.kind, fromId, tile.dataset.id);
  });

  tile.addEventListener("dragend", () => {
    dragged = null;
    document.querySelectorAll(".tile").forEach(t =>
      t.classList.remove("dragging", "drag-over"));
  });
}

// ----- Touch dragging (phones and tablets) -----
// Press and hold a tile for a moment, a floating copy appears, then slide
// your finger over another tile and let go. A quick swipe still scrolls.
function addTouchDrag(tile) {
  let holdTimer = null;    // waits for the "press and hold"
  let active = false;      // true once dragging has started
  let ghost = null;        // the floating copy under your finger
  let hoverTile = null;    // the tile your finger is currently over
  let startX = 0, startY = 0, lastX = 0, lastY = 0;

  // The browser's own drag would fight with ours on touch screens,
  // so we turn it off during a touch and back on for the mouse.
  tile.addEventListener("mousedown", () => { tile.draggable = true; });

  function moveGhost(x, y) {
    ghost.style.left = (x - ghost.offsetWidth / 2) + "px";
    ghost.style.top = (y - ghost.offsetHeight / 2) + "px";
  }

  function startDrag() {
    active = true;
    const rect = tile.getBoundingClientRect();
    ghost = tile.cloneNode(true);
    ghost.classList.add("touch-ghost");
    ghost.style.width = rect.width + "px";
    ghost.style.height = rect.height + "px";
    document.body.appendChild(ghost);
    tile.classList.add("dragging");
    dragged = { kind: tile.dataset.kind, id: tile.dataset.id };
    moveGhost(lastX, lastY);
    if (navigator.vibrate) navigator.vibrate(30);
  }

  function cleanup() {
    clearTimeout(holdTimer);
    if (ghost) ghost.remove();
    if (hoverTile) hoverTile.classList.remove("drag-over");
    tile.classList.remove("dragging");
    ghost = null;
    hoverTile = null;
    active = false;
    dragged = null;
  }

  tile.addEventListener("touchstart", e => {
    tile.draggable = false;
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    startX = lastX = t.clientX;
    startY = lastY = t.clientY;
    holdTimer = setTimeout(startDrag, 300);       // 0.3 seconds = "press and hold"
  }, { passive: true });

  tile.addEventListener("touchmove", e => {
    const t = e.touches[0];
    lastX = t.clientX;
    lastY = t.clientY;

    if (!active) {
      // Finger moved before the hold finished: the user is scrolling, so cancel
      if (Math.abs(lastX - startX) > 10 || Math.abs(lastY - startY) > 10) clearTimeout(holdTimer);
      return;
    }

    e.preventDefault();                           // don't scroll while dragging
    moveGhost(lastX, lastY);

    // Scroll the page a little when the finger is near the top or bottom edge
    if (lastY < 70) window.scrollBy(0, -12);
    else if (lastY > window.innerHeight - 70) window.scrollBy(0, 12);

    // Which tile is under the finger? (the ghost ignores touches, so we see through it)
    const under = document.elementFromPoint(lastX, lastY);
    const over = under ? under.closest(".tile") : null;
    const valid = over && over !== tile && over.dataset.kind === tile.dataset.kind ? over : null;
    if (valid !== hoverTile) {
      if (hoverTile) hoverTile.classList.remove("drag-over");
      if (valid) valid.classList.add("drag-over");
      hoverTile = valid;
    }
  }, { passive: false });

  tile.addEventListener("touchend", e => {
    clearTimeout(holdTimer);
    if (!active) return;                          // it was just a normal tap
    e.preventDefault();                           // stops the tap from opening the pop-up
    const targetId = hoverTile ? hoverTile.dataset.id : null;
    const kind = tile.dataset.kind;
    const fromId = tile.dataset.id;
    cleanup();
    if (targetId) reorder(kind, fromId, targetId);
  });

  tile.addEventListener("touchcancel", cleanup);
  tile.addEventListener("contextmenu", e => { if (active) e.preventDefault(); });
}

// ---------- 7. SELECTING SEVERAL POSTS ----------
// Plan mode → Select: tap posts to tick them (dragging pauses meanwhile), then Archive or
// Delete them all at once. Works on the tab you're on (Main Grid, Reels or Stories), and only
// on the posts you can see. Switching tabs clears the ticks. Done goes back to Plan mode.
let selecting = false;
const selected = new Set();           // IDs of the ticked posts
let selectedView = null;              // the tab the ticks belong to

const selectKind = () => (view === "stories" ? "story" : "post");
function selectableItems() {
  if (view === "stories") return shownStories();
  if (view === "reels") return reelPosts();
  return visiblePosts();
}
const selectedItems = () => [...selected].map(id => findItem(selectKind(), id)).filter(Boolean);
// "1 post", "3 reels", "2 stories" (the Main Grid says "posts", reels included)
function countNoun(n) {
  const [one, many] = view === "stories" ? ["story", "stories"] : view === "reels" ? ["reel", "reels"] : ["post", "posts"];
  return n + " " + (n === 1 ? one : many);
}

function startSelecting() {
  if (!planMode) return;
  selecting = true;
  selected.clear();
  selectedView = view;
  renderAll();
}
function stopSelecting() {
  selecting = false;
  selected.clear();
  renderAll();
}

// Shows a tile as ticked or not (without redrawing the grid, so Canva designs don't reload)
function markTile(tile) {
  const on = selected.has(tile.dataset.id);
  tile.classList.toggle("is-selected", on);
  tile.setAttribute("aria-pressed", String(on));
}
function toggleSelected(tile) {
  const id = tile.dataset.id;
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  markTile(tile);
  renderSelectBar();
}
// Select all ⇄ Clear
function toggleSelectAll() {
  const ids = selectableItems().map(i => i.id);
  const all = ids.length > 0 && ids.every(id => selected.has(id));
  selected.clear();
  if (!all) ids.forEach(id => selected.add(id));
  document.querySelectorAll(".tile.selectable").forEach(markTile);
  renderSelectBar();
}

// The Plan bar's buttons and the bar at the bottom (called by renderChrome)
function renderSelectBar() {
  if (selecting && view !== selectedView) { selected.clear(); selectedView = view; }   // switched tabs
  const on = planMode && selecting;
  $("selectBar").hidden = !on;
  document.documentElement.classList.toggle("selecting", on);
  $("planSelect").hidden = on;
  $("planCancel").hidden = on;
  $("planSave").hidden = on;
  $("selectTitle").hidden = !on;
  $("selectAll").hidden = !on;
  $("selectDone").hidden = !on;
  app.classList.toggle("select-on", on);
  if (!on) return;
  const ids = selectableItems().map(i => i.id);
  $("selectAll").textContent = ids.length > 0 && ids.every(id => selected.has(id)) ? "Clear" : "Select all";
  $("selectCount").textContent = selected.size ? selected.size + " selected" : "Tap to select";
}

// Archive: right away, with Undo in the message at the bottom (it's easy to reverse)
function archiveSelected() {
  const items = selectedItems();
  if (!items.length) { showToast("Tap the posts you want to archive first."); return; }
  const kind = selectKind();
  const wasPinned = new Set(items.filter(isPinned).map(i => i.id));
  items.forEach(item => {
    const changes = { hidden: true };
    item.hidden = true;
    if (isPinned(item)) { delete item.pinned; changes.pinned = false; }   // archived posts aren't pinned
    queueRequest("Archiving", "PATCH", "/api/items/" + item.id, { kind, item: changes });
  });
  saveList(kind);
  selected.clear();
  renderAll();
  const label = countNoun(items.length);
  showToast(label + " archived", false, {
    label: "Undo",
    run: () => {
      // Back in their old spots (their position numbers never changed)
      items.forEach(item => {
        if (!findItem(kind, item.id) || !isArchived(item)) return;
        const changes = { hidden: false };
        delete item.hidden;
        if (wasPinned.has(item.id) && pinnedCount() < MAX_PINNED) { item.pinned = true; changes.pinned = true; }
        queueRequest("Unarchiving", "PATCH", "/api/items/" + item.id, { kind, item: changes });
      });
      saveList(kind);
      renderAll();
      showToast(label + " back in your grid");
    }
  });
}

// Delete: asks first, with the exact number
async function deleteSelected() {
  const items = selectedItems();
  if (!items.length) { showToast("Tap the posts you want to delete first."); return; }
  const kind = selectKind();
  const label = countNoun(items.length);
  const ok = await askConfirm(isConnected()
    ? "They go to Notion’s Trash with their notes. You can restore them there for 30 days."
    : "They’re removed from this browser. This can’t be undone.",
    "Delete", { title: `Delete ${label}?`, cancelLabel: "Keep them" });
  if (!ok || !selecting) return;
  const gone = new Set(items.map(i => i.id));
  setList(kind, getList(kind).filter(i => !gone.has(i.id)));
  saveList(kind);
  items.forEach(item => {
    if (isConnected()) queueRequest("Deleting", "DELETE", "/api/items/" + item.id);   // its notes go to the Trash too
    else mediaDelete(itemMediaRefs(item));                                            // its video/carousel files go too
  });
  selected.clear();
  renderAll();
  showToast(label + " deleted");
}

