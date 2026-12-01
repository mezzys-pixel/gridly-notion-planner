/* GRIDLY · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY – widget-editor.js: The add / edit pop-up
   8. Creating and editing posts, stories and highlights · photos, videos, slides · the link box
   Part of the widget (index.html). Load order: gridly-data.js, then
   widget-state, widget-grid, widget-plan, widget-popup, widget-editor, widget-start.
   All files share the same names (no modules), so a function in one file can use
   anything from another once everything has loaded.
   ============================================================ */

// ---------- 8. ADD / EDIT FORM ----------
// Shows the chosen photo in a little preview box
function setPreview(imgEl, textEl, src) {
  if (src) {
    imgEl.src = src;
    imgEl.hidden = false;
    textEl.hidden = true;
  } else {
    imgEl.removeAttribute("src");
    imgEl.hidden = true;
    textEl.hidden = false;
  }
}

// Fills the pillar drop-down menu in the form
function fillPillarSelect(selectedId) {
  const select = $("pillarSelect");
  select.innerHTML = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "No pillar";
  select.appendChild(none);
  pillars.forEach(p => {
    const option = document.createElement("option");
    option.value = p.id;
    option.textContent = p.name || "Unnamed";
    select.appendChild(option);
  });
  select.value = findPillar(selectedId) ? selectedId : "";
}

// Opens the form. id = null means "add new", otherwise "edit this one".
// presetType: start a new post as this type (the Reels tab uses "video" = Reel).
function openForm(kind, id = null, presetType = null) {
  const item = id ? findItem(kind, id) : null;
  editing = { kind, id: item ? item.id : null };
  const isHighlight = kind === "highlight";
  const type = item ? item.type : presetType;

  $("itemForm").reset();
  $("formError").textContent = "";
  const noun = kind === "post" && type === "video" ? "reel" : KIND[kind].noun;
  // Editing = "Edit post" / "Edit reel" / "Edit story"…; adding = "New post"…
  $("formTitle").textContent = (item ? "Edit " : "New ") + noun;

  // Adjust the form to the kind of item
  $("imgPreview").classList.toggle("round", isHighlight);
  $("storyPicker").hidden = true;
  $("fromStoriesBtn").hidden = !isHighlight;
  // Field title: "Caption optional" (or "Name" for a highlight)
  const captionLabel = $("captionLabel");
  captionLabel.textContent = isHighlight ? "Name" : "Caption";
  if (!isHighlight) {
    const optional = document.createElement("span");
    optional.className = "optional";
    optional.textContent = "optional";
    captionLabel.appendChild(optional);
  }
  $("captionInput").maxLength = isHighlight ? 20 : 300;
  $("captionInput").rows = isHighlight ? 1 : 4;
  $("captionInput").placeholder = isHighlight ? "e.g. Travel" : "Write a caption…";
  $("dateRow").hidden = isHighlight;
  $("statusRow").hidden = isHighlight;
  $("postFields").hidden = kind !== "post";
  $("typeField").hidden = kind !== "post";
  $("canvaInput").value = !isHighlight && item && item.canva ? item.canva : "";
  closeLinkRow();

  // Start from what the item already has
  pending = emptyPending();
  if (item) {
    pending.cover = item.image;
    // keep = the slide's position in Notion (so it can be kept without uploading again)
    pending.slides = (item.slides || []).map((ref, i) => ({
      ref, blob: null, src: "", keep: i,
      isVideo: item.slideKinds ? item.slideKinds[i] === "video" : undefined
    }));
    pending.video = item.video ? { ref: item.video, blob: null, name: "" } : null;
  }
  $("captionInput").value = item ? item.caption : "";
  // Title in Notion (Notion mode only): shows only a title you gave yourself, not the automatic one
  $("titleRow").hidden = isHighlight || !isConnected();
  $("titleInput").value = item && isOwnTitle(item) ? item.title : "";

  if (!isHighlight) {
    $("dateInput").value = item ? item.date : todayISO();
    fillStatusSelect(item ? item.status : "");
  }
  if (kind === "post") {
    $("typeSelect").value = POST_TYPES.includes(type) ? type : "image";
    fillPillarSelect(item ? item.pillarId : "");
  }

  // Notes: shown inside the edit pop-up when editing a post or story
  const notesHere = Boolean(item) && !isHighlight;
  $("formNotes").hidden = !notesHere;
  if (notesHere) {
    current = { kind, id: item.id };
    const box = $("commentsBox");
    $("formNotes").appendChild(box);
    box.classList.add("collapsible", "collapsed");      // folded closed; click "Notes" to open
    editingNote = null;
    $("commentInput").value = "";
    $("commentPost").disabled = true;
    renderComments(item, kind);
    ensureNotes(item, kind);
  }

  // Bottom bar: Cancel + Save (pinned). Editing also shows Pin / Archive / Delete icons at the top.
  $("formSave").textContent = item ? "Save changes" : "Save";
  renderEditorButtons();

  updateMediaUI();
  updateCaptionCount();
  updateDateChip();
  loadSlideThumbs();
  showModal(formModal);
  formStart = formSnapshot();          // to notice unsaved changes when closing
  if (!item) $("captionInput").focus();
}

// Pin / Archive / Delete icons in the edit pop-up (editing only)
function renderEditorButtons() {
  const item = editing && editing.id ? findItem(editing.kind, editing.id) : null;
  const kind = editing ? editing.kind : "";
  const pin = $("formPin"), archive = $("formArchive"), del = $("formDelete");
  pin.hidden = !item || kind !== "post" || isArchived(item);
  archive.hidden = !item || kind === "highlight";
  del.hidden = !item;
  if (!item) return;
  pin.classList.toggle("on", isPinned(item));
  pin.title = isPinned(item) ? "Unpin (let it move with the rest of the grid)" : `Pin to the top of the grid (up to ${MAX_PINNED})`;
  pin.setAttribute("aria-label", isPinned(item) ? "Unpin" : "Pin");
  pin.setAttribute("aria-pressed", String(isPinned(item)));
  archive.classList.toggle("on", isArchived(item));
  archive.title = isArchived(item) ? "Unarchive (show it in the grid again)" : "Archive (hide it from the grid, it stays saved)";
  archive.setAttribute("aria-label", isArchived(item) ? "Unarchive" : "Archive");
  archive.setAttribute("aria-pressed", String(isArchived(item)));
}

// What's in the form right now (to tell if something changed before closing)
let formStart = "";
function formSnapshot() {
  return JSON.stringify({
    caption: $("captionInput").value, title: $("titleInput").value, date: $("dateInput").value, status: $("statusSelect").value,
    type: $("typeSelect").value, pillar: $("pillarSelect").value, canva: $("canvaInput").value.trim(),
    cover: pending.cover, coverFrom: pending.coverFrom ? pending.coverFrom.id : null,
    slides: pending.slides.map(s => s.ref || s.src), video: pending.video ? (pending.video.ref || pending.video.name || "new") : null
  });
}

// Close by ✕, Cancel, Escape or clicking outside: asks first if something changed
async function requestCloseForm() {
  if (saving || !isOpen(formModal)) return;
  if (formSnapshot() !== formStart) {
    const ok = await askConfirm("Your changes haven’t been saved.", "Discard",
      { title: "Discard changes?", cancelLabel: "Keep editing" });
    if (!ok) return;
  }
  closeForm();
}

// The chip next to the date says when the post goes out: "Today", "Fri · in 3 days", "2 days ago"
function updateDateChip() {
  const chip = $("dateChip");
  const date = parseDate($("dateInput").value);
  const today = parseDate(todayISO());
  chip.classList.remove("soon", "past");
  if (!date || !today) { chip.textContent = "No date yet"; return; }
  const days = Math.round((date - today) / 86400000);
  const weekday = date.toLocaleDateString("en-US", { weekday: "short" });
  if (days === 0) { chip.textContent = "Today"; chip.classList.add("soon"); }
  else if (days === 1) { chip.textContent = "Tomorrow"; chip.classList.add("soon"); }
  else if (days === -1) { chip.textContent = "Yesterday"; chip.classList.add("past"); }
  else if (days > 1) { chip.textContent = `${weekday} · in ${days} days`; if (days <= 7) chip.classList.add("soon"); }
  else { chip.textContent = `${-days} days ago`; chip.classList.add("past"); }
  chip.title = "Publish date: " + formatLongDate($("dateInput").value);
}

function updateCaptionCount() {
  const input = $("captionInput");
  $("captionCount").textContent = `${input.value.length}/${input.maxLength}`;
}

// The colored dot inside the Status dropdown follows the chosen status
function updatePreviewStatus() {
  $("statusDot").style.background = statusColor($("statusSelect").value || defaultStatus());
}

// Post Type buttons (Photo / Carousel / Reel) show which one is chosen
function syncTypeSeg() {
  const value = $("typeSelect").value;
  document.querySelectorAll(".type-opt").forEach(btn => {
    const on = btn.dataset.type === value;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-checked", String(on));
  });
}

function closeForm() {
  if (saving) return;                  // wait until the files are stored
  hideModal(formModal);
  editing = null;
  if (!isOpen(detailModal)) current = null;   // notes were borrowed by the edit pop-up
  // Free the temporary previews of photos that were picked but not saved
  // (in Notion mode they're still shown on screen until the upload finishes)
  if (!isConnected()) pending.slides.forEach(s => { if (s.blob && s.src) URL.revokeObjectURL(s.src); });
  pending = emptyPending();
}

// What the upload area should ask for: "photo", "slides" or "video"
function mediaMode() {
  if (!editing) return "photo";
  if (editing.kind !== "post") return "photo";
  const type = $("typeSelect").value;
  return type === "carousel" ? "slides" : type === "video" ? "video" : "photo";
}

// The picture to show as the cover in Photo/Video mode
function coverPreview() {
  const first = pending.slides[0];
  return pending.cover || (first && !first.isVideo && first.src) || null;
}

// Shows the right buttons and notes for the current post type
function updateMediaUI() {
  const mode = mediaMode();
  $("singleMedia").hidden = mode === "slides";
  $("slideMedia").hidden = mode !== "slides";
  $("videoBtn").hidden = mode !== "video";
  $("removeVideoBtn").hidden = !(mode === "video" && pending.video);
  // Reels: the grid picture is always a frame from the video (no separate cover, like before)
  $("photoBtn").hidden = mode !== "photo";
  $("slideBtn").hidden = mode !== "slides";
  updateLinkUI(mode);
  // Preview shape: reels and stories 9:16, posts 3:4, highlights round
  const kind = editing ? editing.kind : "post";
  $("imgPreview").classList.toggle("tall", mode === "video" || KIND[kind].tall);
  $("imgPreview").classList.toggle("portrait", kind === "post" && mode !== "video");
  if (editing && kind === "post" && !editing.id) {
    $("formTitle").textContent = mode === "video" ? "New reel" : "New post";
  }
  syncTypeSeg();
  updatePreviewStatus();

  if (mode === "video") {
    $("mediaLabel").textContent = "Reel video";
    setUploadLabel($("videoBtn"), pending.video ? "Change video" : "Choose video");
    $("previewText").textContent = "No video yet";
    let note = `MP4 or MOV, up to ${MAX_VIDEO_MB} MB. A frame from the video is shown in your grid. You can also paste a Canva embed link.`;
    if (pending.video) note = "✓ Video added" + (pending.video.name ? ` (${pending.video.name})` : "") + ". " + note;
    $("mediaNote").textContent = note;
  } else if (mode === "photo") {
    $("mediaLabel").textContent = "Photo";
    setUploadLabel($("photoBtn"), "Choose from computer");
    $("previewText").textContent = "No photo yet";
    // The link box only says "Paste a link" on phones, so this note says which links work
    const highlight = Boolean(editing) && editing.kind === "highlight";
    $("mediaNote").textContent = "JPG, PNG or WebP. Big photos are shrunk automatically. " +
      (highlight ? "Or paste a picture link (Google Drive or Dropbox)." : "Or paste a picture link (Google Drive or Dropbox) or a Canva embed link.");
  } else {
    $("mediaLabel").textContent = `Slides (${pending.slides.length}/${MAX_SLIDES})`;
    setUploadLabel($("slideBtn"), "Add photos or videos");
    $("mediaNote").textContent = `2 to ${MAX_SLIDES} slides. The first one is the cover in your grid. Drag to rearrange (on a phone, touch and hold first), or use ←.`;
  }
  setPreview($("previewImg"), $("previewText"), coverPreview());
  if (linkShown === "canva") $("previewText").textContent = "";   // a Canva design needs no photo
  if (mode === "slides") renderSlideStrip();
}

// Switching to Carousel keeps what you already chose as slide 1:
// the video (if you picked one), otherwise the photo
$("typeSelect").addEventListener("change", () => {
  if (mediaMode() === "slides" && pending.slides.length === 0) {
    const v = pending.video;
    // keep = the file this post already has in Notion's Media column (no upload needed)
    const item = editing && editing.id ? findItem(editing.kind, editing.id) : null;
    if (v && v.blob) pending.slides.push({ ref: null, blob: v.blob, src: URL.createObjectURL(v.blob), isVideo: true });
    else if (v && v.ref) pending.slides.push({ ref: v.ref, blob: null, src: "", isVideo: true, keep: item && Number.isInteger(item.keepVideo) ? item.keepVideo : undefined });
    else if (pending.cover) pending.slides.push({ ref: null, blob: null, src: pending.cover, isVideo: false,
      keep: item && pending.cover === item.image && Number.isInteger(item.keepPhoto) ? item.keepPhoto : undefined });
    loadSlideThumbs();
  }
  $("formError").textContent = "";
  updateMediaUI();
});

// Loads the previews of carousel slides that are already saved
async function loadSlideThumbs() {
  const slides = pending.slides;
  for (const s of slides) {
    if (!s.src && s.ref) {
      const info = await mediaInfo(s.ref);
      s.src = info.src;
      if (s.isVideo === undefined) s.isVideo = info.isVideo;   // Notion already said which are videos
    }
  }
  if (pending.slides === slides) updateMediaUI();
}

// Moves a slide to a new position (used by dragging and the ← buttons)
function moveSlide(from, to) {
  if (from === to || from < 0 || to < 0) return;
  const [slide] = pending.slides.splice(from, 1);
  pending.slides.splice(to, 0, slide);
  updateMediaUI();
}

let dragSlide = null;          // which carousel thumbnail is being dragged (its position)

function renderSlideStrip() {
  const strip = $("slideStrip");
  strip.innerHTML = "";
  pending.slides.forEach((s, i) => {
    const thumb = document.createElement("div");
    thumb.className = "slide-thumb" + (s.isVideo ? " is-video" : "");
    thumb.dataset.index = i;
    thumb.title = "Drag to rearrange";

    let media;
    if (s.isVideo) {
      media = document.createElement("video");
      media.muted = true;
      media.playsInline = true;
      media.preload = "metadata";
      if (s.src) media.src = s.src + "#t=0.1";       // shows a frame instead of black
      const mark = document.createElement("span");
      mark.className = "slide-play";
      mark.textContent = "▶";
      thumb.appendChild(mark);
    } else {
      media = document.createElement("img");
      if (s.src) media.src = s.src;
      media.alt = `Slide ${i + 1}`;
    }
    media.draggable = false;                         // drag the whole thumbnail, not the picture
    thumb.prepend(media);

    const num = document.createElement("span");
    num.className = "slide-num";
    num.textContent = i === 0 ? "1 · Cover" : String(i + 1);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "slide-del";
    del.textContent = "✕";
    del.title = "Remove this slide";
    del.setAttribute("aria-label", `Remove slide ${i + 1}`);
    del.addEventListener("click", () => {
      const [gone] = pending.slides.splice(i, 1);
      if (gone.blob && gone.src) URL.revokeObjectURL(gone.src);
      updateMediaUI();
    });
    thumb.append(num, del);
    if (i > 0) {
      const left = document.createElement("button");
      left.type = "button";
      left.className = "slide-left";
      left.textContent = "←";
      left.title = "Move earlier";
      left.setAttribute("aria-label", `Move slide ${i + 1} earlier`);
      left.addEventListener("click", () => moveSlide(i, i - 1));
      thumb.appendChild(left);
    }
    addSlideDrag(thumb, i, strip);
    strip.appendChild(thumb);
  });
}

// Drag a thumbnail onto another one to move it there.
// Mouse: normal drag. Touch: press and hold, then slide your finger.
function addSlideDrag(thumb, i, strip) {
  const clear = () => strip.querySelectorAll(".slide-thumb").forEach(t => t.classList.remove("dragging", "drag-over"));

  // ----- Mouse -----
  thumb.draggable = true;
  thumb.addEventListener("dragstart", e => {
    dragSlide = i;
    thumb.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(i));   // required by Firefox
  });
  thumb.addEventListener("dragover", e => {
    if (dragSlide === null) return;
    e.preventDefault();
    thumb.classList.add("drag-over");
  });
  thumb.addEventListener("dragleave", () => thumb.classList.remove("drag-over"));
  thumb.addEventListener("drop", e => {
    e.preventDefault();
    if (dragSlide === null) return;
    const from = dragSlide;
    dragSlide = null;
    moveSlide(from, i);
  });
  thumb.addEventListener("dragend", () => { dragSlide = null; clear(); });

  // ----- Touch -----
  let holdTimer = null;
  let active = false;
  let over = null;
  let startX = 0, startY = 0;
  thumb.addEventListener("touchstart", e => {
    if (e.touches.length !== 1 || e.target.closest("button")) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    holdTimer = setTimeout(() => {
      active = true;
      thumb.classList.add("dragging");
      if (navigator.vibrate) navigator.vibrate(20);
    }, 250);
  }, { passive: true });
  thumb.addEventListener("touchmove", e => {
    const t = e.touches[0];
    if (!active) {
      if (Math.abs(t.clientX - startX) > 10 || Math.abs(t.clientY - startY) > 10) clearTimeout(holdTimer);
      return;                                          // a normal swipe scrolls the row
    }
    e.preventDefault();
    // Scroll the row when the finger nears its edge
    const box = strip.getBoundingClientRect();
    if (t.clientX < box.left + 30) strip.scrollLeft -= 8;
    else if (t.clientX > box.right - 30) strip.scrollLeft += 8;
    const under = document.elementFromPoint(t.clientX, t.clientY);
    const target = under ? under.closest(".slide-thumb") : null;
    const valid = target && strip.contains(target) ? target : null;
    if (valid !== over) {
      if (over) over.classList.remove("drag-over");
      if (valid && valid !== thumb) valid.classList.add("drag-over");
      over = valid;
    }
  }, { passive: false });
  thumb.addEventListener("touchend", e => {
    clearTimeout(holdTimer);
    if (!active) return;
    e.preventDefault();
    const to = over ? Number(over.dataset.index) : i;
    active = false;
    over = null;
    clear();
    moveSlide(i, to);
  });
  thumb.addEventListener("touchcancel", () => { clearTimeout(holdTimer); active = false; over = null; clear(); });
  thumb.addEventListener("contextmenu", e => { if (active) e.preventDefault(); });
}

// Highlights: show your planned stories so one can be used as the cover
$("fromStoriesBtn").addEventListener("click", () => {
  const picker = $("storyPicker");
  if (!picker.hidden) { picker.hidden = true; return; }      // second click closes it
  picker.innerHTML = "";
  if (stories.length === 0) {
    const none = document.createElement("p");
    none.className = "field-note";
    none.textContent = "No stories yet. Plan some in the Stories tab first.";
    picker.appendChild(none);
  }
  stories.forEach(story => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "story-pick";
    btn.title = story.caption || "Story";
    btn.setAttribute("aria-label", "Use story: " + (story.caption || "no caption"));
    const img = document.createElement("img");
    img.src = story.image;
    img.alt = "";
    btn.appendChild(img);
    btn.addEventListener("click", () => useStoryAsCover(story));
    picker.appendChild(btn);
  });
  picker.hidden = false;
});

async function useStoryAsCover(story) {
  if (!editing) return;
  $("formError").textContent = "";
  imageBusy = true;
  try {
    // Uploaded stories are stored as image data: make a small copy for the circle.
    // Stories stored as web addresses (in Notion, or a picture link) are used as they are.
    if (story.image.startsWith("data:")) {
      const blob = await (await fetch(story.image)).blob();
      pending.cover = await readAndResizeImage(blob, IMAGE_MAX_SIDE.highlight);
      pending.coverFrom = null;
    } else {
      pending.cover = story.image;
      pending.coverFrom = isConnected() ? story : null;   // Notion copies that story's picture
    }
    // Name the highlight after the story if it has no name yet
    if (!$("captionInput").value.trim() && story.caption) {
      $("captionInput").value = story.caption.slice(0, Number($("captionInput").maxLength) || 20);
    }
    $("storyPicker").hidden = true;
    updateMediaUI();
  } catch (error) {
    $("formError").textContent = "Couldn’t use that story. Please try another one.";
  } finally {
    imageBusy = false;
  }
}

// A photo was chosen (Photo mode, or the cover in Video mode)
$("fileInput").addEventListener("change", async () => {
  const file = $("fileInput").files[0];
  $("fileInput").value = "";
  if (!file || !editing) return;
  $("formError").textContent = "";
  imageBusy = true;
  try {
    pending.cover = await readAndResizeImage(file, IMAGE_MAX_SIDE[editing.kind]);
    pending.coverFrom = null;
    updateMediaUI();
  } catch (error) {
    $("formError").textContent = error.message;   // friendly message, no crash
  } finally {
    imageBusy = false;
  }
});

// A video was chosen: keep the file and grab a cover frame from it
$("videoInput").addEventListener("change", async () => {
  const file = $("videoInput").files[0];
  $("videoInput").value = "";
  if (!file || !editing) return;
  const errorBox = $("formError");
  errorBox.textContent = "";
  if (!file.type.startsWith("video/")) { errorBox.textContent = "Please choose a video file (MP4, MOV…)."; return; }
  if (file.size > MAX_VIDEO_MB * 1048576) { errorBox.textContent = `That video is over ${MAX_VIDEO_MB} MB. Please choose a shorter or smaller one.`; return; }
  imageBusy = true;
  $("previewText").textContent = "Preparing…";
  try {
    pending.cover = await videoCoverFrame(file, IMAGE_MAX_SIDE[editing.kind]);
    pending.coverFrom = null;
    pending.video = { ref: null, blob: file, name: file.name };
  } catch (error) {
    errorBox.textContent = error.message;
  } finally {
    imageBusy = false;
    updateMediaUI();
  }
});

$("removeVideoBtn").addEventListener("click", () => {
  pending.video = null;
  updateMediaUI();
});

// ----- The one link box (nothing is downloaded or uploaded) -----
// It takes two kinds of link and works out which one you pasted:
//   a canva.com link  → a live Canva design (kept in the hidden "canvaInput" box)
//   anything else     → a picture link (Google Drive, Dropbox, or a link to just the picture)

// Empties the link box (the links already added stay)
function closeLinkRow() {
  $("linkInput").value = "";
}

// Is this picture a link you pasted (not a file you uploaded)?
// Uploaded photos are stored as "data:" in this browser, or on Notion's own file servers.
function isPictureLink(src) {
  return typeof src === "string" && /^https?:\/\//i.test(src) &&
    !/(amazonaws\.com|notion\.so|notion-static\.com|notionusercontent\.com)/i.test(src);
}

const LINK_ICONS = {
  picture: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/></svg>',
  canva: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z"/><path d="M13.5 7l3 3"/></svg>',
  upload: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 20h14"/></svg>'
};
// Upload buttons: a small upload icon, then the words
function setUploadLabel(el, text) {
  el.innerHTML = LINK_ICONS.upload;
  el.appendChild(document.createTextNode(text));
}

// After a link is pasted, the right side of the media box shows what kind of link it is
// (a grey chip), a hint, and "Remove link", in place of the upload buttons and the link box.
let linkShown = "";                  // "canva", "picture" or "" (what the chip shows right now)
let linkChecking = false;            // true while a pasted picture link is being checked
function updateLinkUI(mode) {
  const isHighlight = Boolean(editing) && editing.kind === "highlight";
  // Phones get the short version, so the hint isn't cut off ("Paste a link (Drive, Drop…")
  const narrow = window.matchMedia && window.matchMedia("(max-width: 480px)").matches;
  $("linkInput").placeholder = isHighlight ? (narrow ? "Paste a link" : "Paste a picture link (Drive or Dropbox)")
    : mode === "video" ? (narrow ? "Canva link (optional)" : "Paste a Canva link (optional)")
    : narrow ? "Paste a link" : "Paste a link (Drive, Dropbox or Canva)";
  const hasCanva = !isHighlight && Boolean($("canvaInput").value.trim());
  const hasPicture = mode === "photo" && isPictureLink(pending.cover);
  linkShown = hasCanva ? "canva" : hasPicture ? "picture" : "";
  $("linkChips").hidden = !linkShown;
  // A carousel keeps its "Add photos or videos" button even with a Canva link
  $("mediaActions").hidden = Boolean(linkShown) && mode !== "slides";
  // The upload hint only shows while you can still upload
  $("mediaNote").hidden = Boolean(linkShown) && mode !== "slides";
  if (!linkShown) return;
  $("linkChip").innerHTML = LINK_ICONS[linkShown];
  $("linkChip").appendChild(document.createTextNode(linkShown === "canva" ? "Canva design · live" : "Picture link"));
  $("linkNote").textContent = linkShown === "canva"
    ? "Shows your design live, so edits in Canva appear here. Anyone with the link can see it. Tip: Share → Embed → Smart embed link. No photo needed."
    : "Google Drive (shared as “Anyone with the link”), Dropbox, or a link that opens just the picture. If the original is deleted, it disappears here too.";
}

// "Add" (or Enter, or pasting): works out the kind of link and adds it
async function addLink() {
  if (!editing) return;
  const errorBox = $("formError");
  errorBox.textContent = "";
  const raw = $("linkInput").value.trim();
  if (!raw) { $("linkInput").focus(); return; }
  const isHighlight = editing.kind === "highlight";
  const mode = mediaMode();

  // A Canva design link
  if (canvaEmbedUrl(raw)) {
    if (isHighlight) { errorBox.textContent = "Highlights can’t use a Canva design. Paste a picture link instead."; return; }
    $("canvaInput").value = raw;
    closeLinkRow();
    updateMediaUI();
    return;
  }
  if (/canva\.com/i.test(raw)) {
    errorBox.textContent = "That Canva link can’t be shown. In Canva: Share → Embed → copy the “Smart embed link”.";
    return;
  }

  // Anything else is treated as a picture link
  if (mode === "video") { errorBox.textContent = "A reel needs a video file. Only a Canva link can be pasted here."; return; }
  const url = imageLinkUrl(raw);
  if (!url) { errorBox.textContent = "That doesn’t look like a web link. It should start with https://"; return; }
  const target = mode === "slides" ? "slide" : "cover";
  if (target === "slide" && pending.slides.length >= MAX_SLIDES) {
    errorBox.textContent = `A carousel can have up to ${MAX_SLIDES} slides.`;
    return;
  }
  const slides = pending.slides;
  if (linkChecking) return;          // already checking this link (e.g. paste + Enter)
  linkChecking = true;
  imageBusy = true;
  $("linkInput").classList.add("checking");       // greyed out while Gridly checks the picture opens
  try {
    if (!(await imageLoads(url))) {
      errorBox.textContent = /drive\.google/.test(url)
        ? "Couldn’t open that Google Drive picture. In Drive: Share → General access → “Anyone with the link”, then try again."
        : "Couldn’t open that link as a picture. Use a link that opens just the picture (Google Drive, Dropbox, or a link ending in .jpg / .png).";
      return;
    }
    if (target === "slide") {
      if (pending.slides !== slides) return;            // the form was closed meanwhile
      slides.push({ ref: null, blob: null, src: url, isVideo: false });
    } else {
      pending.cover = url;
      pending.coverFrom = null;
    }
    closeLinkRow();
    updateMediaUI();
  } finally {
    imageBusy = false;
    linkChecking = false;
    $("linkInput").classList.remove("checking");
  }
}

// Typed a link and clicked elsewhere: add it too
$("linkInput").addEventListener("change", () => { if ($("linkInput").value.trim()) addLink(); });
$("linkInput").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); addLink(); }
  // Escape empties the box first; with an empty box it closes the pop-up as usual
  if (e.key === "Escape" && $("linkInput").value) { e.preventDefault(); e.stopPropagation(); closeLinkRow(); }
});
// Pasting a link adds it straight away (no need to press Add)
$("linkInput").addEventListener("paste", () => setTimeout(addLink, 0));
// "Remove link": takes away the link the chip is showing
$("linkRemove").addEventListener("click", () => {
  if (linkShown === "canva") $("canvaInput").value = "";
  else if (linkShown === "picture") { pending.cover = null; pending.coverFrom = null; }
  updateMediaUI();
});

// Carousel photos/videos were chosen (several at once is fine)
$("slideInput").addEventListener("change", async () => {
  const files = [...$("slideInput").files];
  $("slideInput").value = "";
  if (!files.length || !editing) return;
  const errorBox = $("formError");
  errorBox.textContent = "";
  const room = MAX_SLIDES - pending.slides.length;
  if (room <= 0) { errorBox.textContent = `A carousel can have up to ${MAX_SLIDES} slides.`; return; }
  if (files.length > room) errorBox.textContent = `Only the first ${room} were added. A carousel can have up to ${MAX_SLIDES} slides.`;
  const slides = pending.slides;
  imageBusy = true;
  try {
    for (const file of files.slice(0, room)) {
      try {
        if (file.type.startsWith("video/")) {
          if (file.size > MAX_VIDEO_MB * 1048576) throw new Error(`Over ${MAX_VIDEO_MB} MB. Please choose a smaller video.`);
          await videoCoverFrame(file, 200);          // just checks this browser can play it
          slides.push({ ref: null, blob: file, src: URL.createObjectURL(file), isVideo: true });
        } else {
          const blob = await readAndResizeImageBlob(file, IMAGE_MAX_SIDE.slide);
          slides.push({ ref: null, blob, src: URL.createObjectURL(blob), isVideo: false });
        }
        if (pending.slides === slides) updateMediaUI();
      } catch (error) {
        errorBox.textContent = `${file.name}: ${error.message}`;
      }
    }
  } finally {
    imageBusy = false;
  }
});

// Gives a carousel slide a saved reference (stores new photos in the media store)
async function saveSlide(slide, newRefs) {
  if (slide.ref) return slide.ref;
  let blob = slide.blob;
  if (!blob && slide.src.startsWith("data:")) blob = await (await fetch(slide.src)).blob();
  if (!blob) return slide.src;                     // a web address (a picture link)
  const ref = await mediaPut(blob);
  newRefs.push(ref);
  return ref;
}

// Makes the small grid cover from the first slide
async function coverFromSlide(slide) {
  let blob = slide.blob || (slide.ref ? await mediaGet(slide.ref) : null);
  if (blob && (blob.type || "").startsWith("video/")) return videoCoverFrame(blob, IMAGE_MAX_SIDE.post);
  if (!blob && slide.src.startsWith("data:")) return slide.src;
  if (!blob) return slide.ref || slide.src;         // web address
  return readAndResizeImage(blob, IMAGE_MAX_SIDE.post);
}

// Notion mode: shows the change right away, then sends it (and any files) to Notion
async function saveItemToNotion({ kind, isNew, old, data, media, mode }) {
  // 1. What to show on screen right now
  let coverChanged = isNew || (old && media.cover !== old.image) || Boolean(media.coverFrom);
  let slidesChanged = false;
  if (media.canvaOnly) {
    // Only the Canva design: clear any old picture, slides and video
    data.image = "";
    coverChanged = Boolean(old && old.image);
    slidesChanged = Boolean(old && old.slides && old.slides.length);
  } else if (mode === "slides") {
    slidesChanged = !old || old.type !== "carousel" || !old.slides || media.slides.length !== old.slides.length ||
                    media.slides.some((s, i) => s.keep !== i);
    data.slides = media.slides.map(s => s.src || s.ref);
    data.slideKinds = media.slides.map(s => s.isVideo ? "video" : "image");
    const first = media.slides[0];
    coverChanged = slidesChanged && !(first.keep === 0 && old && old.type === "carousel");
    data.image = coverChanged ? await coverFromSlide(first) : old.image;
  } else {
    data.image = media.cover || (media.slides[0] ? await coverFromSlide(media.slides[0]) : "");   // a reel without a picture shows its first frame
    coverChanged = coverChanged || !media.cover;
    if (mode === "video" && media.video) {
      data.video = media.video.blob ? URL.createObjectURL(media.video.blob) : media.video.ref;
    }
  }

  // A snapshot of the post BEFORE this edit. Step 2 changes the post on screen right away,
  // so everything sent to Notion in step 3 compares against this snapshot, not the post.
  const before = old ? { ...old } : null;

  // 2. Put it on screen
  let item = old;
  if (isNew) {
    item = { id: uid(), ...data };
    const list = getList(kind);
    if (kind === "highlight") {
      ensureOrders(list).length && queueOrder(list.slice(), "highlight");
      item.order = list.length ? Math.max(...list.map(i => i.order || 0)) + 1 : 1;
      list.push(item);
    } else {
      const numbered = ensureOrders(list);
      queueOrder(numbered);
      item.order = list.length ? Math.min(...list.map(i => i.order)) - 1 : 1;
      list.unshift(item);
    }
  } else {
    delete item.slides;
    delete item.slideKinds;
    delete item.video;
    delete item.canva;
    Object.assign(item, data);
  }

  // 3. Send it to Notion in the background (files are prepared/uploaded then)
  const typeChangedFromReel = before && before.type === "video" && data.type !== "video";
  // The words part of the change (written down, so it can be sent again if Gridly closes first).
  // Status and Type are only sent when they changed, so a status or type chosen in
  // Notion (e.g. one Gridly shows as a Photo) is never overwritten by just editing a caption
  const fields = { caption: data.caption };
  if (kind !== "highlight") {
    fields.title = data.ownTitle || "";        // "" = the bridge makes it from the caption
    delete item.ownTitle;
    fields.date = data.date;
    if (isNew || data.status !== before.status) fields.status = data.status;
  }
  if (kind === "post") {
    if (isNew || data.type !== before.type) fields.type = data.type;
    fields.pillarId = data.pillarId;
  }
  if (kind !== "highlight" && (isNew ? data.canva : (data.canva || "") !== (before.canva || ""))) fields.canva = data.canva || "";
  if (isNew) { fields.order = item.order; fields.gridlyId = item.id; }
  // Does this change need new files (a photo, video or slides from this computer)?
  // A new post from a picture link or only a Canva design needs none, so it can be fully re-sent.
  const linkPhoto = mode === "photo" && !media.coverFrom && /^https?:\/\//.test(data.image || "");
  let needsFiles;
  if (isNew) {
    needsFiles = !(media.canvaOnly || linkPhoto);
    if (linkPhoto) {
      if (kind === "highlight") fields.cover = { url: data.image };
      else fields.media = [{ url: data.image, name: "photo.jpg" }];
    }
  } else {
    needsFiles = Boolean(coverChanged || slidesChanged || (mode === "video" && media.video && media.video.blob) || typeChangedFromReel);
  }
  const entry = isNew
    ? { method: "POST", path: "/api/items", body: { kind, item: fields }, files: needsFiles }
    : { method: "PATCH", path: "/api/items/" + item.id, body: { kind, item: fields }, files: needsFiles };

  queueSync(isNew ? "Adding to Notion" : "Saving to Notion", async () => {
    const payload = { ...entry.body.item };       // the words (with any new Notion IDs already filled in)

    if (kind !== "highlight") {
      // Posts, reels, carousels and stories: everything goes into Notion's ONE "Media" column
      // (+ the hidden "Grid picture" helper: a reel's frame, or a carousel's first frame
      // when it starts with a video). keep = a file the post already has in Media.
      const keepIndex = (i, fallbackKeep) => (Number.isInteger(i) ? { keep: i } : fallbackKeep);
      if (media.canvaOnly) {
        if (before && (before.image || before.video || (before.slides && before.slides.length))) {
          payload.media = [];
          payload.gridPicture = null;
        }
      } else if (mode === "slides") {
        if (slidesChanged) {
          payload.media = [];
          for (const [i, s] of media.slides.entries()) {
            if (Number.isInteger(s.keep)) payload.media.push({ keep: s.keep });
            else if (s.blob) payload.media.push(await mediaSpec(s.blob, `slide-${i + 1}`, s.isVideo));
            else if (s.src && s.src.startsWith("data:")) payload.media.push(await mediaSpec(await dataUrlToBlob(s.src), `slide-${i + 1}`, false));
            // a picture link, or a photo/video already in Notion (the bridge copies Notion's own files)
            else if (/^https?:\/\//.test(s.ref || s.src)) payload.media.push({ url: s.ref || s.src, name: `slide-${i + 1}.${s.isVideo ? "mp4" : "jpg"}` });
            else throw new Error("One of the videos needs to be added again (use “Add photos or videos”).");
          }
          // A carousel starting with a video gets a frame as its grid picture; otherwise its first photo is used
          const first = media.slides[0];
          payload.gridPicture = first.isVideo && data.image.startsWith("data:") ? await coverSpec(data.image) : null;
        }
      } else if (mode === "video") {
        // A reel: its video goes into Media; a frame from it becomes the grid picture
        if (media.video && media.video.blob) {
          payload.media = [await mediaSpec(media.video.blob, "reel", true)];
          syncProgress("Uploading grid picture");
          payload.gridPicture = await coverSpec(data.image);
        } else if (before && before.type !== "video" && media.video && media.video.ref) {
          payload.media = [keepIndex(before.keepVideo, { url: media.video.ref })];
        }
      } else if (coverChanged || (before && (before.type === "video" || before.type === "carousel"))) {
        // A photo or story: the photo itself is the media (no separate grid picture)
        const unchanged = before && media.cover === before.image && Number.isInteger(before.keepPhoto) && !media.coverFrom;
        syncProgress("Uploading photo");
        payload.media = [unchanged ? { keep: before.keepPhoto } : await coverSpec(data.image, media.coverFrom)];
        payload.gridPicture = null;
      }
    } else if (media.canvaOnly) {
      if (coverChanged) payload.cover = null;
      if (slidesChanged) payload.slides = [];
      if (before && before.video) payload.video = null;
    } else if (mode === "slides") {
      if (slidesChanged) {
        payload.slides = [];
        for (const [i, s] of media.slides.entries()) {
          if (Number.isInteger(s.keep) && before && before.type === "carousel") payload.slides.push({ keep: s.keep });
          else if (s.blob) payload.slides.push(await mediaSpec(s.blob, `slide-${i + 1}`, s.isVideo));
          else if (s.src && s.src.startsWith("data:")) payload.slides.push(await mediaSpec(await dataUrlToBlob(s.src), `slide-${i + 1}`, false));
          else if (!s.isVideo && /^https:\/\//.test(s.ref || s.src)) payload.slides.push({ url: s.ref || s.src });
          else throw new Error("One of the videos needs to be added again (use “Add photos or videos”).");
        }
        if (coverChanged) {
          const first = media.slides[0];
          if (Number.isInteger(first.keep) && before && before.type === "carousel" && !first.isVideo) payload.cover = { fromSlide: first.keep };
          else if (data.image.startsWith("data:")) payload.cover = await coverSpec(data.image);
          else if (!Number.isInteger(first.keep) && !first.blob && /^https:\/\//.test(first.src)) payload.cover = { url: first.src };   // a slide from a link
        }
      }
    } else {
      if (coverChanged) { syncProgress("Uploading cover"); payload.cover = await coverSpec(data.image, media.coverFrom); }
      if (mode === "video" && media.video && media.video.blob) payload.video = await mediaSpec(media.video.blob, "reel-preview", true);
      else if ((mode === "video" && !media.video && before && before.video) || typeChangedFromReel) payload.video = null;
    }

    syncProgress(isNew ? "Adding to Notion" : "Saving to Notion");
    const saved = isNew
      ? await bridgeFetch("/api/items", { method: "POST", body: { kind, item: payload } })
      : await bridgeFetch("/api/items/" + item.id, { method: "PATCH", body: { kind, item: payload } });
    const localId = item.id;
    applyFromNotion(item, saved);
    if (isNew && localId !== item.id) {
      renamePending(localId, item.id);   // changes made to it meanwhile (pin, notes…) now use its Notion ID
      // A pop-up open on this post follows it to its new ID (otherwise "Add" for a note did nothing)
      if (current && current.id === localId) current.id = item.id;
      if (editing && editing.id === localId) editing.id = item.id;
    }
    renderAll();
  }, entry);

  saveList(kind);
}

// When "Save" is pressed in the form
$("itemForm").addEventListener("submit", async e => {
  e.preventDefault();                  // stops the page from reloading
  if (!editing || saving) return;
  const errorBox = $("formError");
  if (imageBusy) { errorBox.textContent = "Please wait, your file is still being prepared."; return; }

  // A link typed into the link box but not added yet: add it first
  if ($("linkInput").value.trim()) {
    await addLink();
    if (errorBox.textContent || !editing) return;
  }

  const kind = editing.kind;
  const isNew = !editing.id;
  const isHighlight = kind === "highlight";
  const caption = $("captionInput").value.trim();
  const mode = mediaMode();
  const old = isNew ? null : findItem(kind, editing.id);
  const media = pending;               // (the form may be closed while files are saving)

  // Canva link (posts and stories)
  const canvaRaw = isHighlight ? "" : $("canvaInput").value.trim();
  const canva = canvaRaw ? canvaEmbedUrl(canvaRaw) : "";
  if (canvaRaw && !canva) {
    errorBox.textContent = "That isn’t a Canva design link. In Canva: Share → Embed → copy the “Smart embed link”.";
    return;
  }
  // With a Canva link, the photo/slides are optional: the design is shown instead
  media.canvaOnly = Boolean(canva) && (mode === "slides" ? pending.slides.length === 0 : !coverPreview() && !pending.video);

  // Check everything before saving
  if (!media.canvaOnly) {
    if (mode === "slides" && pending.slides.length < 2) { errorBox.textContent = canva ? "A carousel needs at least 2 slides (or none, to show just the Canva design)." : "A carousel needs at least 2 slides."; return; }
    if (mode === "video" && !pending.video) { errorBox.textContent = "Please choose a video for your reel."; return; }
    if (mode === "photo" && !coverPreview()) { errorBox.textContent = "Please choose a photo, or paste a picture or Canva link."; return; }
  }
  if (isHighlight && !caption) { errorBox.textContent = "Please give the highlight a name."; return; }

  const data = { caption };
  if (canva) data.canva = canva;
  if (old && isArchived(old)) data.hidden = true;           // editing doesn't un-archive
  if (!isHighlight) {
    // Title in Notion: your own, or (empty box) the automatic one made from the caption
    const ownTitle = isConnected() ? $("titleInput").value.trim() : "";
    data.title = ownTitle || autoTitle(caption);
    data.ownTitle = ownTitle;
    const date = $("dateInput").value;
    const status = $("statusSelect").value;
    if (!date || !parseDate(date)) { errorBox.textContent = "Please pick a publish date."; return; }
    if (!status) { errorBox.textContent = "Please choose a status."; return; }
    data.date = date;
    data.status = status;
  }
  if (kind === "post") {
    const chosen = $("pillarSelect").value;
    const type = $("typeSelect").value;
    data.pillarId = findPillar(chosen) ? chosen : "";
    data.type = POST_TYPES.includes(type) ? type : "image";
  }

  if (isConnected()) {
    saving = true;
    try {
      await saveItemToNotion({ kind, isNew, old, data, media, mode });
    } catch (error) {
      console.error(error);
      errorBox.textContent = "Couldn’t prepare that: " + error.message;
      return;
    } finally {
      saving = false;
    }
    closeForm();
    if (isNew && kind === "story") view = "stories";
    else if (isNew && kind === "post" && (view === "stories" || view === "archive" || (view === "reels" && data.type !== "video"))) view = "feed";
    renderAll();
    const noun = kind === "post" && data.type === "video" ? "reel" : KIND[kind].noun;
    showToast(noun.charAt(0).toUpperCase() + noun.slice(1) + (isNew ? " added" : " updated") + " · saving to Notion…");
    return;
  }

  // Store any new files first, so nothing is half-saved if that fails
  saving = true;
  const newRefs = [];
  try {
    if (media.canvaOnly) {
      data.image = "";                                     // only the Canva design is shown
    } else if (mode === "slides") {
      data.slides = [];
      for (const s of media.slides) data.slides.push(await saveSlide(s, newRefs));
      const sameCover = old && old.slides && old.slides[0] === data.slides[0];
      data.image = sameCover ? old.image : await coverFromSlide(media.slides[0]);
    } else {
      data.image = media.cover || (media.slides[0] ? await coverFromSlide(media.slides[0]) : "");   // a reel without a picture shows its first frame
      if (mode === "video" && media.video) {
        data.video = media.video.ref || await mediaPut(media.video.blob);
        if (!media.video.ref) newRefs.push(data.video);
      }
    }
  } catch (error) {
    console.error(error);
    mediaDelete(newRefs);
    errorBox.textContent = "Couldn’t save your files on this device. The browser may be out of space.";
    return;
  } finally {
    saving = false;
  }

  if (isNew) {
    // New posts/reels/stories go top-left (newest first). New highlights go at the end.
    const item = { id: uid(), ...data };
    if (isHighlight) getList(kind).push(item);
    else getList(kind).unshift(item);
  } else {
    if (!old) { mediaDelete(newRefs); errorBox.textContent = "That item no longer exists."; return; }
    const oldRefs = itemMediaRefs(old);
    delete old.slides;                 // cleared first, so switching type leaves nothing behind
    delete old.video;
    delete old.canva;
    Object.assign(old, data);
    // Files this item no longer uses are removed
    const keep = new Set(itemMediaRefs(old));
    mediaDelete(oldRefs.filter(ref => !keep.has(ref)));
  }

  saveList(kind);
  closeForm();
  // Show the tab where the new item lives (e.g. a story created from the Main Grid)
  if (isNew && kind === "story") view = "stories";
  else if (isNew && kind === "post") {
    if (view === "stories" || view === "archive" || (view === "reels" && data.type !== "video")) view = "feed";
  }
  renderAll();
  const noun = kind === "post" && data.type === "video" ? "reel" : KIND[kind].noun;
  showToast(noun.charAt(0).toUpperCase() + noun.slice(1) + (isNew ? " added" : " updated"));
});

