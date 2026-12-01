/* GRIDLY · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY – widget-popup.js: The view pop-up and notes
   7. The pop-up you see when you click a post · notes and feedback
   Part of the widget (index.html). Load order: gridly-data.js, then
   widget-state, widget-grid, widget-plan, widget-popup, widget-editor, widget-start.
   All files share the same names (no modules), so a function in one file can use
   anything from another once everything has loaded.
   ============================================================ */

// ---------- 7. DETAILS POP-UP ----------
function openDetail(kind, id) {
  const item = findItem(kind, id);
  if (!item) return;
  current = { kind, id };
  const isHighlight = kind === "highlight";

  const reel = kind === "post" && isReel(item);
  $("detailContent").classList.toggle("tall-modal", KIND[kind].tall || reel);   // reels are 9:16
  $("detailContent").classList.toggle("square-modal", isHighlight);
  $("detailContent").classList.toggle("media-modal", kind === "post" && !reel);
  renderDetailMedia(item, kind);
  // Notes live here (the edit pop-up borrows them while it's open)
  $("detailActions").before($("commentsBox"));
  $("commentsBox").classList.remove("collapsible", "collapsed");
  editingNote = null;
  $("commentInput").value = "";
  $("commentPost").disabled = true;
  renderComments(item, kind);
  ensureNotes(item, kind);

  // No caption? Like Instagram, just the profile picture and username are shown
  $("modalCaption").textContent = item.caption || (isHighlight ? "(No name)" : "");

  // Profile picture and username before the caption, like Instagram (not for highlights)
  const avatar = $("modalAvatar");
  avatar.hidden = isHighlight;
  if (!isHighlight && avatar.getAttribute("src") !== profile.avatar) avatar.src = profile.avatar;
  $("modalUser").textContent = isHighlight ? "" : profile.username;

  // This pop-up is for VIEWING: picture, profile picture, username, caption, status,
  // content pillar, publish date and notes. Changing things happens in Plan mode
  // (the edit pop-up). The one exception is the Archived list (⋯ → Archived), which
  // keeps its Edit / Unarchive / Delete buttons.
  // Archived list: Edit / Unarchive / Delete. "Older published" ones: Edit / Delete only
  // (they come back when you change the date or the auto-tidy setting).
  const inArchive = view === "archive" && (isArchived(item) || isTidied(item));
  $("badgeRow").hidden = isHighlight;
  $("modalDateRow").hidden = isHighlight;
  $("detailActions").hidden = !inArchive;
  $("archiveBtn").hidden = !isArchived(item);
  $("archiveBtn").textContent = "Unarchive";
  $("archiveBtn").title = "Show it in your grid again";

  // Live Canva design: a link to open it in Canva
  const canvaOpen = $("canvaOpen");
  canvaOpen.hidden = !item.canva;
  if (item.canva) canvaOpen.href = canvaOpenUrl(item.canva);

  if (!isHighlight) {
    $("modalDate").textContent = formatDetailDate(item.date);
    $("modalDate").title = "Publish date: " + formatLongDate(item.date);
    // Status chip: a soft chip with a small colored dot ("● Scheduled")
    const status = $("modalStatus");
    status.className = "soft-chip";
    status.textContent = "";
    const dot = document.createElement("i");
    dot.className = "status-dot";
    dot.style.background = statusColor(item.status);
    status.append(dot, document.createTextNode(item.status));

    // Pillar chip (posts only): the same chip shape, filled with the pillar's own color
    const badge = $("modalPillar");
    const pillar = kind === "post" ? findPillar(item.pillarId) : null;
    badge.className = "soft-chip";
    badge.classList.toggle("none", kind === "post" && !pillar);
    if (pillar) {
      badge.textContent = pillar.name || "Unnamed";
      badge.style.background = pillar.color;
      badge.style.color = readableTextColor(pillar.color);   // dark or white text, whichever reads better
      badge.hidden = false;
    } else if (kind === "post") {
      badge.textContent = "No pillar";              // posts always show their pillar spot
      badge.style.background = "";
      badge.style.color = "";
      badge.hidden = false;
    } else {
      badge.hidden = true;                           // stories don't have pillars
    }
  }
  showModal(detailModal);
}

// The date line in the view pop-up: "Fri, Nov 14 · in 3 days" (the year is added when it isn't this year)
function formatDetailDate(iso) {
  const date = parseDate(iso);
  const today = parseDate(todayISO());
  if (!date || !today) return "No date yet";
  const parts = { weekday: "short", month: "short", day: "numeric" };
  if (date.getFullYear() !== today.getFullYear()) parts.year = "numeric";
  const days = Math.round((date - today) / 86400000);
  const when = days === 0 ? "today" : days === 1 ? "tomorrow" : days === -1 ? "yesterday"
    : days > 1 ? `in ${days} days` : `${-days} days ago`;
  return date.toLocaleDateString("en-US", parts) + " · " + when;
}

// The top of the pop-up: a photo, a video player, or a swipeable carousel
function renderDetailMedia(item, kind) {
  const box = $("modalMedia");
  box.innerHTML = "";
  const token = ++detailToken;
  const alt = item.caption || "Image";

  // Shows a picture; files from the media store load a moment later
  function makeImg(ref, label) {
    const img = document.createElement("img");
    img.className = "modal-img";
    img.alt = label;
    img.draggable = false;
    mediaSrc(ref).then(src => { if (token === detailToken && src) img.src = src; });
    return img;
  }

  // A video player that starts silently (use its controls to turn sound on)
  function makeVideo(label, autoplay) {
    const video = document.createElement("video");
    video.className = "modal-img";
    video.controls = true;
    video.loop = true;
    video.muted = true;
    video.autoplay = autoplay;
    video.playsInline = true;
    video.setAttribute("aria-label", label);
    return video;
  }

  // A carousel slide: a picture, or a video player if the slide is a video.
  // A placeholder holds its spot until we know which.
  function makeSlide(ref, label, knownVideo = false) {
    const holder = document.createElement("div");
    holder.className = "modal-img";
    mediaInfo(ref).then(info => {
      if (token !== detailToken || !info.src) return;
      let el;
      if (info.isVideo || knownVideo) {
        el = makeVideo(label, false);
      } else {
        el = document.createElement("img");
        el.className = "modal-img";
        el.alt = label;
        el.draggable = false;
      }
      el.src = info.src;
      holder.replaceWith(el);
      track.dispatchEvent(new Event("scrollend"));   // start the video if it's the visible slide
    });
    return holder;
  }

  // Live Canva design (multi-page designs can be swiped inside Canva's own viewer)
  if (item.canva && kind !== "highlight") {
    box.appendChild(canvaFrame(item, "modal-canva"));
    return;
  }

  if (item.video) {
    const video = makeVideo(alt, true);
    video.poster = item.image;
    box.appendChild(video);
    mediaSrc(item.video).then(src => {
      if (token !== detailToken) return;
      if (src) video.src = src;
      else showToast("This video isn’t on this device, so only the cover is shown.", true);
    });
    return;
  }

  const slides = kind === "post" && item.type === "carousel" && item.slides ? item.slides : [];
  if (slides.length < 2) {
    box.appendChild(makeImg(slides[0] || item.image, alt));
    return;
  }

  // Carousel: native swiping (touch or trackpad) plus arrows and dots
  const slider = document.createElement("div");
  slider.className = "slider";
  const track = document.createElement("div");
  track.className = "slides";
  // (from Notion, slideKinds says which slides are videos)
  slides.forEach((ref, i) => track.appendChild(makeSlide(ref, `${alt} (slide ${i + 1} of ${slides.length})`,
    Boolean(item.slideKinds && item.slideKinds[i] === "video"))));

  const prev = document.createElement("button");
  prev.type = "button";
  prev.className = "slide-nav prev";
  prev.setAttribute("aria-label", "Previous slide");
  prev.textContent = "‹";
  const next = document.createElement("button");
  next.type = "button";
  next.className = "slide-nav next";
  next.setAttribute("aria-label", "Next slide");
  next.textContent = "›";
  const count = document.createElement("span");
  count.className = "slide-count";
  const dots = document.createElement("div");
  dots.className = "slide-dots";
  slides.forEach(() => dots.appendChild(document.createElement("span")));

  const index = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  function update() {
    const i = Math.min(slides.length - 1, Math.max(0, index()));
    prev.hidden = i === 0;
    next.hidden = i === slides.length - 1;
    count.textContent = `${i + 1}/${slides.length}`;
    [...dots.children].forEach((d, n) => d.classList.toggle("on", n === i));
    // Only the video on screen plays
    [...track.children].forEach((el, n) => {
      if (el.tagName !== "VIDEO") return;
      if (n === i) el.play().catch(() => {});
      else el.pause();
    });
  }
  const go = step => {
    track.scrollTo({ left: (index() + step) * track.clientWidth });
    setTimeout(update, 450);           // in case the browser skips the last scroll event
  };
  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  track.addEventListener("scroll", update, { passive: true });
  track.addEventListener("scrollend", update);

  slider.append(track, prev, next, count);
  box.append(slider, dots);
  update();
}

// ----- Notes (on a post, reel or story) -----
// e.g. a social media manager and a business owner reviewing planned content.
// Each note keeps its author's name and the date/time. You can edit or delete
// the notes written under your own name.

// The name your notes are signed with. Remembered on this device.
function noteAuthor() {
  const saved = readStorage(KEYS.noteAuthor);
  if (typeof saved === "string" && saved.trim()) return saved.trim();
  return profile.displayName || profile.username;
}

// "2026-11-11T09:30:00Z" -> "Nov 11, 2026, 9:30 AM"
function formatNoteTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// "just now", "5m ago", "2h ago", "3d ago"; older than a week → "Nov 2" (plus the year if not this year)
function formatNoteAgo(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + "m ago";
  if (mins < 60 * 24) return Math.floor(mins / 60) + "h ago";
  if (mins < 60 * 24 * 7) return Math.floor(mins / 1440) + "d ago";
  const parts = { month: "short", day: "numeric" };
  if (d.getFullYear() !== new Date().getFullYear()) parts.year = "numeric";
  return d.toLocaleDateString("en-US", parts);
}

// Round badge with the author's initials, in a color picked from their name
function initialsBadge(name) {
  const span = document.createElement("span");
  span.className = "note-avatar";
  // Letters and numbers only, so "Maria (owner)" becomes "MO"
  const words = (name || "").split(/\s+/).map(w => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  span.textContent = words.length
    ? (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase()
    : "?";
  let hash = 0;
  for (const ch of name || "") hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  span.style.background = `hsl(${hash}, 45%, 62%)`;
  span.setAttribute("aria-hidden", "true");
  return span;
}

let editingNote = null;        // the id of the note being edited, if any

function renderComments(item, kind) {
  const box = $("commentsBox");
  box.hidden = kind === "highlight";
  if (box.hidden) return;
  const notes = item.comments || [];
  const me = noteAuthor();
  // Notes not loaded yet (they load when the post opens): show the count and "Loading notes…"
  const waiting = notesOnDemand && !Array.isArray(item.comments) && (item.noteCount || 0) > 0;
  const count = waiting ? item.noteCount : notes.length;
  $("commentCount").textContent = count ? `· ${count}` : "";
  $("noNotes").hidden = notes.length > 0;
  $("noNotes").textContent = waiting ? "Loading notes…" : "No notes yet.";
  $("noteAuthorName").textContent = me;

  const list = $("commentList");
  list.innerHTML = "";
  notes.forEach(n => {
    const li = document.createElement("li");
    li.className = "comment";
    const body = document.createElement("div");
    body.className = "comment-body";

    // Name (bold) and date/time
    const name = document.createElement("strong");
    name.textContent = n.author || "Unknown";
    const time = document.createElement("span");
    time.className = "comment-meta";
    // Short time ("2h ago"); pointing at it shows the full date and time
    time.textContent = formatNoteAgo(n.at) + (n.edited ? " · edited" : "");
    time.title = formatNoteTime(n.at) + (n.edited ? " (edited " + formatNoteTime(n.edited) + ")" : "");

    const own = n.author === me;
    if (editingNote === n.id && own) {
      const head = document.createElement("p");
      head.className = "note-head";
      head.append(name, time);
      body.appendChild(head);
      // Editing: a text box with Save / Cancel
      const box = document.createElement("textarea");
      box.className = "note-edit";
      box.maxLength = MAX_COMMENT;
      box.rows = 2;
      box.value = n.text;
      const actions = document.createElement("div");
      actions.className = "note-actions";
      const save = document.createElement("button");
      save.type = "button";
      save.className = "link-btn quiet-link strong";
      save.textContent = "Save";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "link-btn quiet-link";
      cancel.textContent = "Cancel";
      save.addEventListener("click", () => saveNoteEdit(n.id, box.value));
      cancel.addEventListener("click", () => { editingNote = null; renderComments(item, kind); });
      box.addEventListener("keydown", e => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save.click(); }
        if (e.key === "Escape") { e.stopPropagation(); cancel.click(); }
      });
      actions.append(save, cancel);
      body.append(box, actions);
      setTimeout(() => { box.focus(); box.setSelectionRange(box.value.length, box.value.length); });
    } else {
      // Like Instagram: "**Anna** Can we brighten the photo a bit?", then the time under it
      const text = document.createElement("p");
      text.className = "note-text";
      const words = document.createElement("span");
      words.textContent = n.text;                   // text, never HTML, so it can't break the page
      text.append(name, " ", words);
      body.appendChild(text);
      const actions = document.createElement("div");
      actions.className = "note-actions";
      actions.appendChild(time);
      body.appendChild(actions);
      // Only your own notes can be changed
      if (own) {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "link-btn quiet-link";
        edit.textContent = "Edit";
        edit.addEventListener("click", () => { editingNote = n.id; renderComments(item, kind); });
        const del = document.createElement("button");
        del.type = "button";
        del.className = "link-btn quiet-link danger-link";
        del.textContent = "Delete";
        del.addEventListener("click", () => deleteComment(n.id));
        actions.append(edit, del);
      }
    }
    li.append(initialsBadge(n.author), body);
    list.appendChild(li);
  });
}

function currentItem() {
  return current ? findItem(current.kind, current.id) : null;
}

// Newer bridge: a post's notes are loaded the first time it's opened (only counts come first,
// which keeps opening Gridly fast however many notes there are)
async function ensureNotes(item, kind) {
  if (!isConnected() || PREVIEW || !notesOnDemand || kind === "highlight" || Array.isArray(item.comments)) return;
  // Always asked for when a post opens (even if its count says 0), so a wrong count can never hide notes
  if (!isNotionId(item.id) || item.notesLoading) return;
  item.notesLoading = true;
  try {
    const data = await bridgeFetch("/api/notes?post=" + encodeURIComponent(item.id));
    const loaded = (data.notes || []).filter(n => n && typeof n.text === "string");
    // Keep any note you added while they were loading (it's still on its way to Notion)
    const mine = (item.comments || []).filter(n => !loaded.some(l => l.id === n.id));
    item.comments = [...loaded, ...mine];
    item.noteCount = item.comments.length;
  } catch (error) {
    console.warn("Couldn’t load notes", error);
    if (current && current.id === item.id) $("noNotes").textContent = "Couldn’t load the notes. Close and open the post to try again.";
    return;
  } finally {
    delete item.notesLoading;
  }
  if (current && current.id === item.id && current.kind === kind) renderComments(item, kind);
}

// Saves the post after a note changes and refreshes what's on screen
function notesChanged(item) {
  const count = Array.isArray(item.comments) ? item.comments.length : 0;
  if (item.comments && item.comments.length === 0) delete item.comments;
  if (notesOnDemand || "noteCount" in item) item.noteCount = count;      // keeps the tile's count right
  saveList(current.kind);
  renderComments(item, current.kind);
  renderGrids();                       // updates the notes count on the tile
}

$("commentInput").addEventListener("input", () => {
  $("commentPost").disabled = !$("commentInput").value.trim();
});
// Enter adds the note; Shift+Enter starts a new line
$("commentInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("commentForm").requestSubmit(); }
});

$("commentForm").addEventListener("submit", e => {
  e.preventDefault();
  const item = currentItem();
  const text = $("commentInput").value.trim().slice(0, MAX_COMMENT);
  if (!item || !text) return;
  if (!item.comments) item.comments = [];
  const note = { id: uid(), text, author: noteAuthor(), at: new Date().toISOString() };
  item.comments.push(note);
  queueRequest("Saving note", "POST", "/api/notes", { postId: item.id, text: note.text, author: note.author }, saved => {
    const localId = note.id;
    note.id = saved.id;
    note.at = saved.at || note.at;
    renamePending(localId, saved.id);      // an edit or delete of this note may be waiting
    if (editingNote === localId) editingNote = saved.id;   // still editing it: keep the edit box open
  });
  editingNote = null;
  $("commentInput").value = "";
  $("commentPost").disabled = true;
  notesChanged(item);
  const list = $("commentList");
  if (list.lastElementChild) list.lastElementChild.scrollIntoView({ block: "nearest" });
  $("commentInput").focus();
});

function saveNoteEdit(noteId, value) {
  const item = currentItem();
  const note = item && item.comments ? item.comments.find(n => n.id === noteId) : null;
  const text = value.trim().slice(0, MAX_COMMENT);
  if (!note) return;
  if (!text) { deleteComment(noteId); return; }      // emptied = delete (asks first)
  if (text !== note.text) {
    note.text = text;
    note.edited = new Date().toISOString();
    queueRequest("Saving note", "PATCH", "/api/notes/" + note.id, { text: note.text });
  }
  editingNote = null;
  notesChanged(item);
}

async function deleteComment(noteId) {
  const ok = await askConfirm("Delete this note?", "Delete");
  const item = currentItem();
  if (!ok || !item || !item.comments) return;
  const note = item.comments.find(n => n.id === noteId);
  item.comments = item.comments.filter(n => n !== note);
  if (note) queueRequest("Deleting note", "DELETE", "/api/notes/" + note.id);
  editingNote = null;
  notesChanged(item);
}

// "Writing as ___ · Change": lets each person sign notes with their own name
$("changeAuthor").addEventListener("click", () => {
  const line = $("changeAuthor").parentElement;
  if (line.querySelector("input")) return;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "author-input";
  input.maxLength = 40;
  input.value = noteAuthor();
  input.setAttribute("aria-label", "Your name for notes");
  const nameEl = $("noteAuthorName");
  nameEl.hidden = true;
  $("changeAuthor").hidden = true;
  nameEl.after(input);
  input.focus();
  input.select();
  const finish = save => {
    if (!input.isConnected) return;
    const name = input.value.trim();
    if (save && name) {
      writeStorage(KEYS.noteAuthor, name);
      showToast("Your notes will be signed “" + name + "”");
    }
    input.remove();
    nameEl.hidden = false;
    $("changeAuthor").hidden = false;
    const item = currentItem();
    if (item) renderComments(item, current.kind);
  };
  input.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    if (e.key === "Escape") { e.stopPropagation(); finish(false); }
  });
  input.addEventListener("blur", () => finish(true));
});

// ← → keys move through a carousel in the open pop-up
function stepSlide(step) {
  const btn = detailModal.querySelector(step < 0 ? ".slide-nav.prev" : ".slide-nav.next");
  if (btn && !btn.hidden) btn.click();
}

function closeDetail() {
  hideModal(detailModal);
  detailToken++;
  $("modalMedia").querySelectorAll("video").forEach(v => v.pause());
  $("modalMedia").innerHTML = "";
  current = null;
}

// Delete with a confirmation question first
async function deleteItem(kind, id) {
  const noun = KIND[kind].noun;
  const ok = await askConfirm(isConnected()
    ? `Delete this ${noun}? It goes to Notion’s trash, where you can restore it for a while.`
    : `Delete this ${noun}? This can’t be undone.`, "Delete");
  if (!ok) return;
  const item = findItem(kind, id);
  setList(kind, getList(kind).filter(i => i.id !== id));
  saveList(kind);
  if (item && isConnected()) {
    queueRequest("Deleting", "DELETE", "/api/items/" + item.id);
  } else if (item) {
    mediaDelete(itemMediaRefs(item));     // its video/carousel files go too
  }
  if (isOpen(formModal)) closeForm();     // deleted from the edit pop-up
  closeDetail();
  renderAll();
  showToast(noun.charAt(0).toUpperCase() + noun.slice(1) + " deleted");
}

