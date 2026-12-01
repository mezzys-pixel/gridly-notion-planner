/* GRIDLY bridge · MIT License (see the LICENSE file) */
/* ============================================================
   GRIDLY BRIDGE (runs on Cloudflare Workers, free plan)
   Sits between Gridly and Notion:
     Gridly  ⇄  this bridge  ⇄  Notion
   Why it exists:
     • It keeps your Notion key secret (it never reaches the browser).
     • Browsers aren't allowed to talk to Notion directly.
     • It only answers someone who knows your ACCESS CODE.

   You don't need to change anything in this file. Paste all of it into your Worker, then
   add these in Cloudflare → your Worker → Settings:
     NOTION_TOKEN  (secret)      – your Notion connection's key. Treat it like a password.
     ACCESS_CODE   (secret)      – a long password you make up; your Gridly link carries it
     GRIDLY_KV     (KV binding)  – a small free Cloudflare store where the bridge remembers
                                   which Notion database it built

   NEVER type your Notion key into this file.

   The first time you open Gridly, the bridge builds the "Gridly" database in the one empty
   Notion page you shared with your connection. It has 5 tabs (data sources): Content,
   Highlights, Notes, Pillars and Profile.
   ============================================================ */

const NOTION_VERSION = "2025-09-03";
const DEFAULT_MAX_UPLOAD = 5 * 1024 * 1024;     // Notion Free: 5 MiB per file
// Status choices come from Notion (you can add your own); these are only the defaults
const STATUSES = ["Draft", "Scheduled", "Published"];
const POST_TYPES = { image: "Photo", carousel: "Carousel", video: "Reel" };
const KIND_TYPES = { story: "Story" };
const MAX_TEXT = 2000;                          // Notion's limit per piece of text

// ---------- Small helpers ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Gridly-Code, X-Filename",
  "Access-Control-Max-Age": "86400"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS }
  });
}

// A friendly error Gridly can show as-is
class BridgeError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// Compares two texts without leaking how many letters matched (safer for passwords)
function sameText(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

const plain = rich => (rich || []).map(r => r.plain_text ?? (r.text && r.text.content) ?? "").join("");
const richText = s => {
  const text = String(s || "").slice(0, MAX_TEXT);
  return text ? [{ type: "text", text: { content: text } }] : [];
};
const cleanText = (s, max) => String(s ?? "").replace(/\r\n/g, "\n").slice(0, max);
const isId = s => typeof s === "string" && /^[0-9a-f-]{32,36}$/i.test(s);

// ---------- Talking to Notion ----------
function notionClient(env, token) {
  const base = env.NOTION_API_URL || "https://api.notion.com/v1";     // NOTION_API_URL is only for testing
  return async function notion(method, route, body, isForm = false) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      const headers = { "Authorization": "Bearer " + token, "Notion-Version": NOTION_VERSION };
      if (body && !isForm) headers["Content-Type"] = "application/json";
      const res = await fetch(base + route, {
        method,
        headers,
        body: body ? (isForm ? body : JSON.stringify(body)) : undefined
      });
      if (res.status === 429 || res.status === 502 || res.status === 503) {
        await sleep((Number(res.headers.get("retry-after")) || attempt) * 1000);
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          throw new BridgeError("Notion didn't accept the key. Check the NOTION_TOKEN secret in Cloudflare.", 502);
        }
        // Notion's free plan: a workspace with 2 or more members can only use a limited number of
        // blocks through connections like Gridly. Say so plainly instead of Notion's technical wording.
        if (/block limit|limit of blocks|blocks? (usage )?limit|exceeded.{0,40}blocks?|blocks?.{0,40}exceeded/i.test(String(data.message || ""))) {
          throw new BridgeError("Notion stopped accepting changes: your free Notion workspace has reached its block limit. " +
            "This happens when a free workspace has more than one member. Remove the extra member (share the page with them as a guest instead), " +
            "or upgrade Notion. Your posts are safe.", 403);
        }
        if (res.status === 404 || data.code === "object_not_found") throw new BridgeError("Notion couldn't find that item. Is the Gridly page still connected to the Gridly connection?", 404);
        throw new BridgeError("Notion said: " + (data.message || res.status), 502);
      }
      return data;
    }
    throw new BridgeError("Notion is busy right now. Please try again in a moment.", 503);
  };
}

// Reads every row of a data source (Notion sends 100 at a time). filter = only matching rows.
async function queryAll(notion, dataSourceId, sorts, filter) {
  const rows = [];
  let cursor;
  do {
    const page = await notion("POST", `/data_sources/${dataSourceId}/query`,
      { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}), ...(sorts ? { sorts } : {}), ...(filter ? { filter } : {}) });
    rows.push(...(page.results || []).filter(r => r.object === "page" && !r.in_trash && !r.archived));
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return rows;
}

// Files in a Notion "files" column → plain web addresses (Notion's links expire after ~1 hour)
const fileUrls = prop => (prop && prop.files ? prop.files : [])
  .map(f => (f.type === "external" ? f.external && f.external.url : f.file && f.file.url) || "")
  .filter(Boolean);
const VIDEO_NAME = /\.(mp4|webm|mov|m4v)$/i;
// For each file: "video" or "image" (worked out from its name, e.g. slide-2.mp4)
const fileKinds = prop => (prop && prop.files ? prop.files : [])
  .filter(f => (f.type === "external" ? f.external && f.external.url : f.file && f.file.url))
  .map(f => VIDEO_NAME.test(f.name || "") ? "video" : "image");
// A safe file name that keeps its ending (.jpg, .mp4…)
const safeName = (name, fallback) => (String(name || "").replace(/[^\w.\- ]+/g, "_").slice(0, 100)) || fallback;

// ---------- Everything below works on your Gridly database ----------
// bridgeFor(T) is made for each request:
//   T.ids    your Notion database, tab and column IDs
//   T.cache  small things remembered between requests (status choices, upload limit)
//   T.env    the bridge's Cloudflare settings
function bridgeFor(T) {
  const ids = T.ids;
  const env = T.env;
  const notion = T.notion;

  // How big a file Notion accepts for this workspace (5 MiB on Free). Remembered between requests.
  async function uploadLimit() {
    if (T.cache.maxUpload) return T.cache.maxUpload;
    try {
      const me = await notion("GET", "/users/me");
      const limit = me.bot && me.bot.workspace_limits && me.bot.workspace_limits.max_file_upload_size_in_bytes;
      T.cache.maxUpload = Number(limit) > 0 ? Number(limit) : DEFAULT_MAX_UPLOAD;
    } catch (error) {
      return DEFAULT_MAX_UPLOAD;
    }
    return T.cache.maxUpload;
  }

  // ---------- Renamed columns ----------
  // Every Notion column (and every Type/Status choice) has a hidden ID that never changes.
  // When the IDs are known (ids.columns / .options), the bridge translates:
  //   reading:  whatever a column is called now → its usual name (e.g. "Thumbnail" → "Cover")
  //   writing:  usual name → hidden ID
  // so the rest of this file can keep using the usual names.
  const COLUMNS = ids.columns || null;     // { content: { "Cover": "<id>", … }, highlights: {…}, … }
  const CHOICES = ids.options || null;     // { Type: { "Photo": "<id>", … }, Status: { "Draft": "<id>", … } }

  function fromNotion(source, row) {
    const map = COLUMNS && COLUMNS[source];
    if (!row || !row.properties || !map) return row;
    const byId = {};
    for (const value of Object.values(row.properties)) if (value && value.id) byId[value.id] = value;
    const props = { ...row.properties };
    for (const [usual, id] of Object.entries(map)) if (byId[id]) props[usual] = byId[id];
    // Renamed Type choices → their usual names. (Status choices are shown with
    // their real Notion names, since you can add your own.)
    if (source === "content" && CHOICES) {
      for (const col of ["Type"]) {
        const v = props[col];
        const ids = CHOICES[col] || {};
        if (v && v.select && v.select.id) {
          const usual = Object.keys(ids).find(name => ids[name] === v.select.id);
          if (usual) props[col] = { ...v, select: { ...v.select, name: usual } };
        }
      }
    }
    return { ...row, properties: props };
  }

  function toNotion(source, props) {
    const map = (COLUMNS && COLUMNS[source]) || {};
    const out = {};
    for (const [usual, value] of Object.entries(props)) {
      let v = value;
      if (source === "content" && CHOICES && usual === "Type" && v && v.select && v.select.name) {
        const id = (CHOICES[usual] || {})[v.select.name];
        if (id) v = { select: { id } };
      }
      out[map[usual] || usual] = v;
    }
    return out;
  }

  // A Gridly column the database doesn't have
  const missingColumn = name => new BridgeError(
    `Your Gridly database is missing its “${name}” column. Check that it exists in Notion, then delete the “gridly” entry in your KV store and reload.`, 409);

  // A column's hidden ID (or its usual name if the ID isn't known), e.g. for filters
  const columnKey = (source, usual) => (COLUMNS && COLUMNS[source] && COLUMNS[source][usual]) || usual;

  // ---------- Gridly's settings, in a hidden "Gridly settings" column on the Profile tab ----------
  // Databases made before this column existed get it added the first time settings are saved.
  // Gives back the column's hidden ID (remembered between requests).
  const SETTINGS_COLUMN = "Gridly settings";
  async function settingsColumn() {
    if (T.cache.settingsColumn) return T.cache.settingsColumn;
    const known = COLUMNS && COLUMNS.profile && COLUMNS.profile[SETTINGS_COLUMN];
    let props = (await notion("GET", `/data_sources/${ids.profile.dataSourceId}`)).properties || {};
    let col = Object.values(props).find(p => p && ((known && p.id === known) || p.name === SETTINGS_COLUMN));
    if (!col) {
      props = (await notion("PATCH", `/data_sources/${ids.profile.dataSourceId}`,
        { properties: { [SETTINGS_COLUMN]: { type: "rich_text", rich_text: {} } } })).properties || {};
      col = Object.values(props).find(p => p && p.name === SETTINGS_COLUMN);
    }
    T.cache.settingsColumn = (col && col.id) || SETTINGS_COLUMN;
    return T.cache.settingsColumn;
  }
  // The settings saved on a Profile row (null when there are none, or they're unreadable)
  function readSettings(row) {
    if (!row || !row.properties) return null;
    const value = Object.values(row.properties).find(v => v && (v.id === T.cache.settingsColumn ||
      (COLUMNS && COLUMNS.profile && v.id === COLUMNS.profile[SETTINGS_COLUMN]))) || row.properties[SETTINGS_COLUMN];
    const text = value ? plain(value.rich_text) : "";
    if (!text) return null;
    try { const s = JSON.parse(text); return s && typeof s === "object" && !Array.isArray(s) ? s : null; } catch (error) { return null; }
  }

  // ---------- Status choices (straight from Notion, including your own) ----------
  // [{ id, name, color }] in Notion's order. Remembered for a minute.
  // Also notes two things about the Content tab's columns:
  //   published   – what the "Published" choice is called now (it may have been renamed)
  //   notesColumn – the Content column that lists each post's notes (Notion made it as the
  //                 other side of the Notes tab's "Post" link), so notes can be COUNTED
  //                 without loading them all
  // (Remembered in T.cache.status.)
  async function statusChoices(notion, ids, fresh = false) {
    if (!fresh && T.cache.status && Date.now() - T.cache.status.at < 60000) return T.cache.status.list;
    const source = await notion("GET", `/data_sources/${ids.content.dataSourceId}`);
    const props = source.properties || {};
    const key = columnKey("content", "Status");
    const col = props[key] || Object.values(props).find(p => p && p.id === key) || props.Status;
    const options = (col && col.select && col.select.options) || [];
    const list = options.map(o => ({ id: o.id, name: o.name, color: o.color || "default" }));
    const publishedId = CHOICES && CHOICES.Status && CHOICES.Status.Published;
    const published = (options.find(o => publishedId && o.id === publishedId) || options.find(o => o.name === "Published") || {}).name || "Published";
    // Matched by the Notes TAB's own ID only. (All 5 tabs live in ONE database, so the database's
    // ID would also match the Pillar column; that bug hid notes on posts without a pillar.)
    // If Notion doesn't say which tab a link points to, notesColumn stays empty and every note
    // is loaded the old way, which is always correct.
    const notesCol = Object.values(props).find(p => p && p.type === "relation" && p.relation &&
      p.relation.data_source_id && p.relation.data_source_id === ids.notes.dataSourceId);
    T.cache.status = { at: Date.now(), list, published, notesColumn: notesCol ? notesCol.id : null };
    return list;
  }
  async function contentInfo(notion, ids) {
    await statusChoices(notion, ids);
    return T.cache.status;
  }

  // ---------- Which posts to load ("auto-tidy") ----------
  // Gridly loads only ACTIVE posts and stories: not archived, and not tidied away.
  // Tidied away = Published, with a publish date before `before` (e.g. 3 months ago), and not pinned.
  // Nothing is changed in Notion; those rows are just not loaded until you open ••• → Archived.
  const isDay = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  function tidyRule(info, before) {
    const status = columnKey("content", "Status"), date = columnKey("content", "Date");
    const parts = [
      { property: status, select: { equals: info.published } },
      { property: date, date: { before } }
    ];
    if (COLUMNS && COLUMNS.content && COLUMNS.content.Pinned) parts.push({ property: COLUMNS.content.Pinned, checkbox: { equals: false } });
    return { and: parts };
  }
  function activeFilter(info, before) {
    const archived = { property: columnKey("content", "Archived"), checkbox: { equals: false } };
    if (!isDay(before)) return archived;
    const status = columnKey("content", "Status"), date = columnKey("content", "Date");
    const keep = [
      { property: status, select: { does_not_equal: info.published } },
      { property: status, select: { is_empty: true } },
      { property: date, date: { on_or_after: before } },
      { property: date, date: { is_empty: true } }
    ];
    if (COLUMNS && COLUMNS.content && COLUMNS.content.Pinned) keep.push({ property: COLUMNS.content.Pinned, checkbox: { equals: true } });
    return { and: [archived, { or: keep }] };
  }
  function hiddenFilter(info, before) {
    const archived = { property: columnKey("content", "Archived"), checkbox: { equals: true } };
    return isDay(before) ? { or: [archived, tidyRule(info, before)] } : archived;
  }
  // How many notes a post has (Notion lists up to 25 per row; "25" then means "25 or more")
  function noteCount(row, info) {
    const col = info.notesColumn && Object.values(row.properties || {}).find(v => v && v.id === info.notesColumn);
    return col && Array.isArray(col.relation) ? col.relation.length : 0;
  }
  // Writes a status by its choice ID, so Gridly never creates a new choice by accident
  async function resolveStatus(notion, ids, props) {
    const v = props.Status;
    if (!v || !v.select || !v.select.name) return;
    let list = await statusChoices(notion, ids);
    let hit = list.find(o => o.name === v.select.name);
    if (!hit) { list = await statusChoices(notion, ids, true); hit = list.find(o => o.name === v.select.name); }
    if (!hit) throw new BridgeError(`The status “${v.select.name}” no longer exists in Notion. Click Refresh and choose another.`, 409);
    props.Status = { select: { id: hit.id } };
  }

  // ---------- Media: one column for photos, carousels and reels ----------
  // Everything for a post is uploaded into ONE "Media" column, like posting on Instagram:
  //   1 photo → Photo · 1 video → Reel · 2+ files (photos and/or videos) → Carousel (in that order)
  // The Type column wins if you set it. "Grid picture" is a hidden helper column Gridly fills
  // by itself (a reel's video frame, or a carousel's first frame when it starts with a video).
  // Older rows that still have files in Slides / Video preview / Cover keep working.
  const gridPictureOf = p => p["Grid picture"] || p.Cover;
  function mediaFiles(p) {
    const files = (p.Media && p.Media.files) || [];
    return files.filter(f => (f.type === "external" ? f.external && f.external.url : f.file && f.file.url))
      .map(f => ({ url: f.type === "external" ? f.external.url : f.file.url, kind: VIDEO_NAME.test(f.name || "") ? "video" : "image" }));
  }
  // What Type a row has: the one you chose, otherwise worked out from its Media
  function typeOf(p, media) {
    const chosen = p.Type && p.Type.select ? p.Type.select.name : "";
    if (["Photo", "Carousel", "Reel", "Story"].includes(chosen)) return { name: chosen, inferred: false };
    if (media.length >= 2) return { name: "Carousel", inferred: true };
    if (media.length === 1) return { name: media[0].kind === "video" ? "Reel" : "Photo", inferred: true };
    return { name: chosen ? "Photo" : "", inferred: !chosen };       // your own Type choice → shown as a Photo
  }

  // ---------- Turning Notion rows into Gridly items ----------
  // A row of the Content tab (post, reel, carousel or story)
  function rowToItem(row) {
    const p = row.properties || {};
    const media = mediaFiles(p);
    const t = typeOf(p, media);
    const type = t.name || "Photo";
    const kind = type === "Story" ? "story" : "post";
    const gridPicture = fileUrls(gridPictureOf(p))[0] || "";
    const firstPhoto = (media.find(m => m.kind === "image") || {}).url || "";
    const item = {
      id: row.id,
      kind,
      caption: plain(p.Caption && p.Caption.rich_text),
      title: plain(p.Title && p.Title.title),          // the Notion title (yours, or made from the caption)
      image: gridPicture,
      order: p["Grid order"] && typeof p["Grid order"].number === "number" ? p["Grid order"].number : null,
      gridlyId: plain(p["Gridly ID"] && p["Gridly ID"].rich_text),
      date: p.Date && p.Date.date ? p.Date.date.start.slice(0, 10) : "",
      status: p.Status && p.Status.select && p.Status.select.name ? p.Status.select.name : ""    // "" = no status set
    };
    if (p.Archived && p.Archived.checkbox) item.hidden = true;
    if (kind === "post" && p.Pinned && p.Pinned.checkbox) item.pinned = true;
    const canva = p["Canva link"] && p["Canva link"].url;
    if (canva) item.canva = canva;
    if (t.inferred && t.name) item.typeToSave = t.name;           // filled into Notion by /api/all
    if (kind === "post") {
      item.type = type === "Carousel" ? "carousel" : type === "Reel" ? "video" : "image";
      const pillar = p.Pillar && p.Pillar.relation && p.Pillar.relation[0];
      item.pillarId = pillar ? pillar.id : "";
    }

    if (media.length) {
      // One Media column
      if (kind === "post" && item.type === "carousel") {
        item.slides = media.map(m => m.url);
        item.slideKinds = media.map(m => m.kind);
        if (!item.image) item.image = firstPhoto;      // no helper picture yet → first photo slide
      } else if (kind === "post" && item.type === "video") {
        const video = media.find(m => m.kind === "video");
        if (video) { item.video = video.url; item.keepVideo = media.indexOf(video); }
        // grid picture = the helper frame; otherwise Gridly shows the video's first frame
      } else {
        item.image = firstPhoto || item.image;        // Photo / Story: the photo itself
        if (firstPhoto) item.keepPhoto = media.findIndex(m => m.url === firstPhoto);
      }
    } else {
      // Older rows (before the Media column): Cover / Slides / Video preview
      if (kind === "post" && item.type === "carousel") {
        item.slides = fileUrls(p.Slides);
        item.slideKinds = fileKinds(p.Slides);
        if (!item.image) {
          const i = item.slideKinds.indexOf("image");
          if (i !== -1) item.image = item.slides[i];
        }
      }
      const video = fileUrls(p["Video preview"])[0];
      if (video) { item.video = video; item.keepVideo = 0; }
      if (item.type !== "carousel" && item.type !== "video" && item.image) item.keepPhoto = 0;
    }
    return item;
  }

  // A row of the Highlights tab (the highlight's name is shown as its "caption" in Gridly)
  function rowToHighlight(row) {
    const p = row.properties || {};
    return {
      id: row.id,
      kind: "highlight",
      caption: plain(p.Name && p.Name.title),
      image: fileUrls(p.Cover)[0] || "",
      order: p.Order && typeof p.Order.number === "number" ? p.Order.number : null,
      gridlyId: plain(p["Gridly ID"] && p["Gridly ID"].rich_text)
    };
  }

  function rowToNote(row) {
    const p = row.properties || {};
    const created = row.created_time;
    const edited = row.last_edited_time;
    const post = p.Post && p.Post.relation && p.Post.relation[0];
    const written = p.Written && p.Written.date && p.Written.date.start;
    const note = {
      id: row.id,
      postId: post ? post.id : "",
      text: plain(p.Note && p.Note.title),
      author: plain(p.Author && p.Author.rich_text),
      at: written && written.length > 10 ? written : created     // "Written" keeps the original date of copied notes
    };
    // Notion times are to the minute, so only call it "edited" if it changed later on
    if (edited && created && new Date(edited) - new Date(created) > 60000) note.edited = edited;
    return note;
  }

  // ---------- Turning Gridly items into Notion columns ----------
  // The automatic Notion page title (for you, e.g. on calendar cards), used when you didn't
  // give one: the caption's first line, or "Post (no caption)" when there is none, for every type.
  // (The type isn't used here: when you edit a post, Gridly only sends its Type if you changed it,
  // so the bridge doesn't always know it.)
  function itemTitle(kind, type, caption) {
    const first = String(caption || "").split("\n")[0].trim();
    if (first) return first.length > 60 ? first.slice(0, 57) + "…" : first;
    return "Post (no caption)";
  }

  function typeName(kind, type) {
    if (kind === "post") return POST_TYPES[type] || "Photo";
    return KIND_TYPES[kind];
  }

  // Only the fields that were sent are changed
  function contentProperties(kind, item, isNew) {
    if (!["post", "story", "highlight"].includes(kind)) throw new BridgeError("Unknown kind of item.");
    const props = {};
    if (kind === "highlight") {
      // Highlights tab: Name, Order, Gridly ID (the cover is handled by mediaProperties)
      if (isNew || "caption" in item) props.Name = { title: richText(cleanText(item.caption, 40)) };
      if ("order" in item) props.Order = { number: Number.isFinite(item.order) ? item.order : null };
      if ("gridlyId" in item) props["Gridly ID"] = { rich_text: richText(cleanText(item.gridlyId, 100)) };
      return props;
    }
    // The Notion title: your own (Gridly's "Title in Notion" box, sent as `title`), otherwise
    // made from the caption. Gridly sends your own title back with every edit, so it stays.
    const ownTitle = typeof item.title === "string" ? cleanText(item.title, 200).trim() : "";
    if (ownTitle) props.Title = { title: richText(ownTitle) };
    if (isNew || "caption" in item) {
      const caption = cleanText(item.caption, MAX_TEXT);
      if (!ownTitle) props.Title = { title: richText(itemTitle(kind, item.type, caption)) };
      props.Caption = { rich_text: richText(caption) };
    }
    if (isNew || "type" in item) props.Type = { select: { name: typeName(kind, item.type) } };
    if ("status" in item) {
      if (typeof item.status !== "string" || !item.status.trim() || item.status.length > 100) throw new BridgeError("Unknown status.");
      props.Status = { select: { name: item.status } };
    }
    if ("date" in item) {
      if (item.date && !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) throw new BridgeError("Dates must look like 2026-11-30.");
      props.Date = { date: item.date ? { start: item.date } : null };
    }
    if ("pillarId" in item) {
      if (item.pillarId && !isId(item.pillarId)) throw new BridgeError("Unknown pillar.");
      props.Pillar = { relation: item.pillarId ? [{ id: item.pillarId }] : [] };
    }
    if ("order" in item) props["Grid order"] = { number: Number.isFinite(item.order) ? item.order : null };
    if ("gridlyId" in item) props["Gridly ID"] = { rich_text: richText(cleanText(item.gridlyId, 100)) };
    if ("hidden" in item) props.Archived = { checkbox: item.hidden === true };
    if ("pinned" in item) {
      if (!COLUMNS || !COLUMNS.content || !COLUMNS.content.Pinned) {
        throw missingColumn("Pinned");
      }
      props.Pinned = { checkbox: item.pinned === true };
    }
    if ("canva" in item) {
      if (item.canva && !/^https:\/\/(www\.)?canva\.com\/design\//i.test(item.canva)) throw new BridgeError("That doesn't look like a Canva design link.");
      props["Canva link"] = { url: item.canva ? String(item.canva).slice(0, 2000) : null };
    }
    return props;
  }

  // One file for a "files" column. spec = { upload: "<id>", name? } | { url: "https://…", name? }
  function fileValue(spec, fallbackName) {
    const name = safeName(spec && spec.name, fallbackName || "file");
    if (spec && typeof spec.upload === "string" && isId(spec.upload)) {
      return { type: "file_upload", file_upload: { id: spec.upload }, name };
    }
    if (spec && typeof spec.url === "string" && /^https:\/\//i.test(spec.url)) {
      return { type: "external", external: { url: spec.url.slice(0, 2000) }, name };
    }
    return null;
  }

  // Copies a file that is already stored in Notion into a fresh upload
  // (used when carousel slides are rearranged, so nothing has to be re-sent from the browser)
  async function reuploadNotionFile(notion, url, name) {
    const res = await fetch(url);
    if (!res.ok) throw new BridgeError("Couldn't copy one of the existing slides. Please try again.", 502);
    const blob = await res.blob();
    return uploadBlob(notion, blob, name || "slide", blob.type || "application/octet-stream");
  }

  // A copy of a file already stored in Notion (Notion-hosted files are uploaded again;
  // web addresses are simply reused)
  async function copyStoredFile(notion, f, fallbackName) {
    if (!f) return null;
    const name = f.name || fallbackName;
    if (f.type === "external") return { type: "external", external: f.external, name };
    return { type: "file_upload", file_upload: { id: await reuploadNotionFile(notion, f.file.url, name) }, name };
  }

  // Highlights: builds the Cover column from what Gridly sent. (Posts use contentMediaProperties;
  // the Slides / Video preview parts below only matter for very old databases.)
  async function mediaProperties(notion, item, existingRow) {
    const props = {};
    if ("cover" in item) {
      let v = null;
      if (item.cover && isId(item.cover.copyFrom)) {
        // e.g. a highlight using a story's picture
        const source = fromNotion("content", await notion("GET", `/pages/${item.cover.copyFrom}`));
        const sp = source.properties || {};
        // The story's picture: its first photo in Media (or, for older rows, its Cover)
        const fromMedia = ((sp.Media && sp.Media.files) || []).find(f => !VIDEO_NAME.test(f.name || ""));
        v = await copyStoredFile(notion, fromMedia || (gridPictureOf(sp) || { files: [] }).files[0], "cover");
      } else if (item.cover && Number.isInteger(item.cover.fromSlide)) {
        // a carousel's cover taken from one of its (current) slides
        const row = existingRow;
        v = row ? await copyStoredFile(notion, ((row.properties || {}).Slides || { files: [] }).files[item.cover.fromSlide], "cover") : null;
      } else if (item.cover) {
        v = fileValue(item.cover, "cover");
      }
      props.Cover = { files: v ? [v] : [] };
    }
    if ("video" in item) {
      const v = item.video ? fileValue(item.video, "video-preview") : null;
      props["Video preview"] = { files: v ? [v] : [] };
    }
    if ("slides" in item) {
      if (!Array.isArray(item.slides) || item.slides.length > 20) throw new BridgeError("A carousel can have up to 20 slides.");
      const current = existingRow ? (existingRow.properties.Slides || { files: [] }).files : [];
      const files = [];
      for (const [i, spec] of item.slides.entries()) {
        const name = `slide-${i + 1}`;
        if (spec && Number.isInteger(spec.keep)) {
          const old = current[spec.keep];
          if (!old) throw new BridgeError("One of the slides no longer exists. Please reload Gridly.", 409);
          const keepName = old.name || name;                // keeps .mp4 / .jpg so videos stay videos
          if (old.type === "external") files.push({ type: "external", external: old.external, name: keepName });
          else files.push({ type: "file_upload", file_upload: { id: await reuploadNotionFile(notion, old.file.url, keepName) }, name: keepName });
        } else {
          const v = fileValue(spec, name);
          if (!v) throw new BridgeError("A slide was missing its file.");
          files.push(v);
        }
      }
      props.Slides = { files };
    }
    return props;
  }

  // ---------- Posts, reels, carousels, stories: the Media column ----------
  // Gridly sends:
  //   media:       [{ upload } | { url } | { keep: i }, …]  (keep = file i of what the post has now)
  //   gridPicture: { upload } | { url } | null              (the hidden helper picture)
  // Older Gridly versions (and "Copy into Notion") send cover / slides / video: those are
  // turned into media + gridPicture here.
  const gridPictureKey = () => (COLUMNS && COLUMNS.content && !COLUMNS.content["Grid picture"] && COLUMNS.content.Cover) ? "Cover" : "Grid picture";
  const hasLegacyColumn = name => Boolean(COLUMNS && COLUMNS.content && COLUMNS.content[name]);

  // The files a post has right now, in Media order (older rows: their Slides / Video preview / Cover)
  function currentMediaFiles(row) {
    const p = (row && row.properties) || {};
    const media = (p.Media && p.Media.files) || [];
    if (media.length) return media;
    const type = p.Type && p.Type.select ? p.Type.select.name : "";
    if (type === "Carousel") return (p.Slides && p.Slides.files) || [];
    if (type === "Reel") return (p["Video preview"] && p["Video preview"].files) || [];
    return (gridPictureOf(p) && gridPictureOf(p).files) || [];
  }

  function legacyToMedia(kind, item) {
    const out = { ...item };
    if (!("cover" in item) && !("slides" in item) && !("video" in item)) return out;
    delete out.cover; delete out.slides; delete out.video;
    if ("slides" in item) {
      out.media = item.slides || [];
      if ("cover" in item) out.gridPicture = item.cover;
    } else if ("video" in item) {
      out.media = item.video ? [item.video] : [];
      if ("cover" in item) out.gridPicture = item.cover;
    } else if ("cover" in item) {
      out.media = item.cover ? [item.cover] : [];       // a photo or story: the photo is the media
      out.gridPicture = null;
    }
    return out;
  }

  async function contentMediaProperties(notion, item, existingRow) {
    const props = {};
    if ("media" in item) {
      if (!COLUMNS || !COLUMNS.content || !COLUMNS.content.Media) {
        throw missingColumn("Media");
      }
      if (!Array.isArray(item.media) || item.media.length > 20) throw new BridgeError("A post can have up to 20 photos or videos.");
      const current = currentMediaFiles(existingRow);
      const files = [];
      for (const [i, spec] of item.media.entries()) {
        const name = `media-${i + 1}`;
        if (spec && Number.isInteger(spec.keep)) {
          const old = current[spec.keep];
          if (!old) throw new BridgeError("One of the files no longer exists. Please reload Gridly.", 409);
          files.push(await copyStoredFile(notion, old, old.name || name));    // keeps .mp4 / .jpg names
        } else {
          const v = await fileFromSpec(notion, spec, spec && spec.name ? spec.name : name);
          if (!v) throw new BridgeError("A photo or video was missing its file.");
          files.push(v);
        }
      }
      props.Media = { files };
      // The old columns are emptied, so only Media counts from now on
      if (hasLegacyColumn("Slides")) props.Slides = { files: [] };
      if (hasLegacyColumn("Video preview")) props["Video preview"] = { files: [] };
    }
    if ("gridPicture" in item) {
      const v = item.gridPicture ? await fileFromSpec(notion, item.gridPicture, "grid-picture.jpg") : null;
      props[gridPictureKey()] = { files: v ? [v] : [] };
    }
    return props;
  }

  // A link to a file stored IN Notion expires after about an hour, so it can't be saved as a
  // link: the file is copied (uploaded again) instead. Other web links are saved as links.
  const NOTION_FILE_HOST = /(^|\.)(notion\.so|notion-static\.com|notion\.site|amazonaws\.com|notionusercontent\.com)$/i;
  let TEST_FILE_HOST = "";        // only when testing against a pretend Notion (NOTION_API_URL)
  try { TEST_FILE_HOST = env.NOTION_API_URL ? new URL(env.NOTION_API_URL).host : ""; } catch (error) { TEST_FILE_HOST = ""; }
  async function fileFromSpec(notion, spec, fallbackName) {
    if (spec && typeof spec.url === "string" && /^https?:\/\//i.test(spec.url)) {
      let host = "";
      try { host = new URL(spec.url).host; } catch (error) { /* not a link */ }
      if (NOTION_FILE_HOST.test(host.split(":")[0]) || (TEST_FILE_HOST && host === TEST_FILE_HOST)) {
        const name = safeName(spec.name, fallbackName || "file");
        return { type: "file_upload", file_upload: { id: await reuploadNotionFile(notion, spec.url, name) }, name };
      }
    }
    return fileValue(spec, fallbackName);
  }

  // ---------- Uploading a file to Notion ----------
  async function uploadBlob(notion, blob, filename, contentType) {
    const created = await notion("POST", "/file_uploads", { filename, content_type: contentType });
    const form = new FormData();
    form.append("file", new Blob([await blob.arrayBuffer()], { type: contentType }), filename);
    const sent = await notion("POST", `/file_uploads/${created.id}/send`, form, true);
    if (sent.status && sent.status !== "uploaded") throw new BridgeError("Notion didn't finish receiving the file.", 502);
    return created.id;
  }

  // ---------- The routes Gridly can call ----------
  // (The access code was already checked, and T filled in, by route() further down.)
  async function handle(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");
    const method = request.method;

    const body = async () => {
      try { return await request.json(); } catch (error) { throw new BridgeError("The request was empty or unreadable."); }
    };
    const idFrom = prefix => {
      const id = path.slice(prefix.length);
      if (!isId(id)) throw new BridgeError("Unknown item.", 404);
      return id;
    };

    // Quick check that everything is connected
    if (method === "GET" && path === "/api/ping") {
      await notion("GET", `/data_sources/${ids.content.dataSourceId}`);
      return json({ ok: true, maxUploadBytes: await uploadLimit() });
    }

    // Everything Gridly needs to draw the screen
    if (method === "GET" && path === "/api/all") {
      // The 5 tabs are read at the same time (much faster than one after another)
      // Only ACTIVE posts and stories (not archived, not tidied away), and only note COUNTS:
      // the notes themselves load when you open a post. ?before=YYYY-MM-DD turns on auto-tidy.
      const before = url.searchParams.get("before") || "";
      const info = await contentInfo(notion, ids);
      const read = async (key, filter) => (await queryAll(notion, ids[key].dataSourceId, null, filter)).map(r => fromNotion(key, r));
      const [rows, highlightRows, noteRows, pillarRows, profileRows] = await Promise.all([
        read("content", activeFilter(info, before)), read("highlights"),
        info.notesColumn ? Promise.resolve(null) : read("notes"),     // no notes column to count with: load them all (as before)
        read("pillars"), read("profile")]);
      // Cloudflare's free plan allows about 50 calls to Notion per request. The small fixes
      // below (numbering new rows, filling in Type) use at most 20; the rest are done next time.
      let fixBudget = 20;
      const notesByPost = {};
      if (noteRows) noteRows.map(rowToNote).sort((a, b) => a.at.localeCompare(b.at)).forEach(n => {
        (notesByPost[n.postId] = notesByPost[n.postId] || []).push(n);
      });
      const items = rows.map(row => {
        const item = rowToItem(row);
        if (noteRows) { if (notesByPost[item.id]) item.comments = notesByPost[item.id]; }
        else item.noteCount = noteCount(row, info);
        return item;
      });
      const created = Object.fromEntries([...rows, ...highlightRows].map(r => [r.id, r.created_time]));
      // Posts/stories added straight in Notion have no Grid order yet: put them at the TOP
      // (newest first, like Instagram) and save that number in Notion, so Notion's sorting matches
      for (const kind of ["post", "story"]) {
        const list = items.filter(i => i.kind === kind);
        const fresh = list.filter(i => i.order === null).sort((a, b) => created[a.id].localeCompare(created[b.id]));   // oldest first
        if (!fresh.length) continue;
        const numbered = list.filter(i => i.order !== null).map(i => i.order);
        let next = numbered.length ? Math.min(...numbered) - 1 : 0;
        for (const item of fresh) {
          item.order = next--;                     // the newest ends up with the smallest number = top
          if (fixBudget-- <= 0) continue;          // shown at the top anyway; saved next time
          try {
            await notion("PATCH", `/pages/${item.id}`, { properties: toNotion("content", { "Grid order": { number: item.order } }) });
          } catch (error) { /* shown at the top anyway; saved next time */ }
        }
      }
      // Rows with an empty Type: Gridly worked it out from Media (1 photo → Photo,
      // 1 video → Reel, 2+ files → Carousel) and saves it, so Notion shows it too
      for (const item of items) {
        if (!item.typeToSave) continue;
        if (fixBudget-- <= 0) { delete item.typeToSave; continue; }   // shown correctly anyway; saved next time
        try {
          await notion("PATCH", `/pages/${item.id}`, { properties: toNotion("content", { Type: { select: { name: item.typeToSave } } }) });
        } catch (error) { /* shown correctly anyway; saved next time */ }
        delete item.typeToSave;
      }
      // Order number first (smallest = top-left); rows without a number go last, oldest first
      const byOrder = (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || created[a.id].localeCompare(created[b.id]);
      items.sort(byOrder);
      // The first position number BELOW the loaded posts that belongs to a post that wasn't
      // loaded (archived or tidied away). Plan mode never moves a post past it, so a post you
      // drag to the bottom can't jump in among older posts it can't see.
      let orderLimit = null;
      const lastOrder = Math.max(-Infinity, ...items.map(i => i.order).filter(n => typeof n === "number"));
      if (Number.isFinite(lastOrder)) {
        try {
          const next = await notion("POST", `/data_sources/${ids.content.dataSourceId}/query`, {
            page_size: 1,
            filter: { and: [hiddenFilter(info, before), { property: columnKey("content", "Grid order"), number: { greater_than: lastOrder } }] },
            sorts: [{ property: columnKey("content", "Grid order"), direction: "ascending" }]
          });
          const row = next.results && next.results[0] && fromNotion("content", next.results[0]);
          const n = row && row.properties["Grid order"] && row.properties["Grid order"].number;
          if (typeof n === "number") orderLimit = n;
        } catch (error) { /* only a safety margin; fine without it */ }
      }
      const profileRow = profileRows[0];
      const pp = profileRow ? profileRow.properties : null;
      return json({
        posts: items.filter(i => i.kind === "post"),
        stories: items.filter(i => i.kind === "story"),
        // What the new bridge can do (older Gridly versions simply ignore these)
        notesOnDemand: !noteRows,              // notes load when a post is opened (GET /api/notes?post=…)
        settings: readSettings(profileRow),    // Gridly's settings kept in Notion (null = none yet)
        published: info.published,             // the "Published" status's current name (for auto-tidy)
        orderLimit,
        highlights: highlightRows.map(rowToHighlight).sort(byOrder),
        // Your Status choices, in Notion's order and colors (including ones you added)
        statuses: (await statusChoices(notion, ids, true)).map(({ name, color }) => ({ name, color })),
        pillars: pillarRows.map(r => ({
          id: r.id,
          name: plain(r.properties.Name && r.properties.Name.title),
          color: (plain(r.properties.Color && r.properties.Color.rich_text).match(/^#[0-9a-f]{6}$/i) || ["#c4a9c9"])[0],
          order: r.properties.Order ? r.properties.Order.number : null
        })).sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity)),
        profile: pp ? {
          id: profileRow.id,
          username: plain(pp.Username && pp.Username.title),
          displayName: plain(pp["Display name"] && pp["Display name"].rich_text),
          bio: plain(pp.Bio && pp.Bio.rich_text),
          avatar: fileUrls(pp["Profile picture"])[0] || "",
          instagram: pp.Instagram ? pp.Instagram.url || "" : "",
          website: pp.Website ? pp.Website.url || "" : ""
        } : null,
        maxUploadBytes: await uploadLimit()
      });
    }

    // ••• → Archived: the posts and stories that /api/all leaves out (archived, or tidied away).
    // Each says why: hidden = archived; otherwise it was tidied away (old and published).
    if (method === "GET" && path === "/api/archived") {
      const before = url.searchParams.get("before") || "";
      const info = await contentInfo(notion, ids);
      const rows = await queryAll(notion, ids.content.dataSourceId, null, hiddenFilter(info, before));
      const items = rows.map(r => fromNotion("content", r)).map(row => {
        const item = rowToItem(row);
        delete item.typeToSave;
        item.noteCount = noteCount(row, info);
        return item;
      }).sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity));
      return json({ posts: items.filter(i => i.kind === "post"), stories: items.filter(i => i.kind === "story"), published: info.published });
    }

    // Notes: one post's notes (?post=…), or every note (for the text backup). Oldest first.
    if (method === "GET" && path === "/api/notes") {
      const postId = url.searchParams.get("post");
      if (postId && !isId(postId)) throw new BridgeError("Unknown post.");
      const filter = postId ? { property: columnKey("notes", "Post"), relation: { contains: postId } } : undefined;
      const notes = (await queryAll(notion, ids.notes.dataSourceId, null, filter))
        .map(r => rowToNote(fromNotion("notes", r))).sort((a, b) => a.at.localeCompare(b.at));
      return json({ notes });
    }

    // The real size of a Canva design (so Gridly can crop it to fill a tile, like a photo).
    // Browsers aren't allowed to ask Canva for this, so the bridge asks for them.
    if (method === "GET" && path === "/api/canva-size") {
      const link = url.searchParams.get("url") || "";
      if (!/^https:\/\/www\.canva\.com\/design\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)?\/view$/.test(link)) throw new BridgeError("That isn't a Canva design link.");
      const res = await fetch("https://www.canva.com/_oembed?url=" + encodeURIComponent(link), { headers: { "Accept": "application/json" } });
      if (!res.ok) throw new BridgeError("Canva didn't share this design's size. Is it shared with “Anyone with the link”?", 502);
      const data = await res.json().catch(() => ({}));
      const width = Number(data.width), height = Number(data.height);
      if (!(width > 0 && height > 0)) throw new BridgeError("Canva didn't share this design's size.", 502);
      return json({ width, height });
    }

    // Upload a photo or video preview (raw file in the body). Gives back { upload: "<id>" } to attach.
    if (method === "POST" && path === "/api/upload") {
      const type = (request.headers.get("Content-Type") || "").split(";")[0].trim();
      if (!/^(image|video)\//.test(type)) throw new BridgeError("Only photos and videos can be uploaded.");
      const blob = await request.blob();
      const limit = await uploadLimit();
      if (blob.size > limit) {
        throw new BridgeError(`That file is ${(blob.size / 1048576).toFixed(1)} MB. Notion allows ${(limit / 1048576).toFixed(0)} MB per file.`, 413);
      }
      const name = safeName(request.headers.get("X-Filename"), "file");
      return json({ upload: await uploadBlob(notion, blob, name, type), name });
    }

    // Create a post / reel / story / highlight
    // Highlights live in their own tab and only have a cover (no video or slides)
    // Posts, reels and stories use the Media column (older payloads are converted)
    const forKind = (kind, item) => {
      if (kind !== "highlight") return legacyToMedia(kind, item);
      const { video, slides, media, gridPicture, ...rest } = item;
      return rest;
    };
    const sourceOf = kind => (kind === "highlight" ? "highlights" : "content");
    const toItem = (kind, page) => (kind === "highlight" ? rowToHighlight(fromNotion("highlights", page)) : rowToItem(fromNotion("content", page)));
    const filesOf = (kind, item, row) => (kind === "highlight" ? mediaProperties(notion, item, row) : contentMediaProperties(notion, item, row));

    if (method === "POST" && path === "/api/items") {
      const { kind, item: sent } = await body();
      if (!sent || typeof sent !== "object") throw new BridgeError("Missing item.");
      const item = forKind(kind, sent);
      const raw = { ...contentProperties(kind, item, true), ...(await filesOf(kind, item, null)) };
      if (kind !== "highlight") await resolveStatus(notion, ids, raw);
      const properties = toNotion(sourceOf(kind), raw);
      const page = await notion("POST", "/pages", { parent: { type: "data_source_id", data_source_id: ids[sourceOf(kind)].dataSourceId }, properties });
      return json(toItem(kind, page), 201);
    }

    // Change some fields of an item (only the fields sent are changed)
    if (method === "PATCH" && path.startsWith("/api/items/")) {
      const id = idFrom("/api/items/");
      const { kind, item: sent } = await body();
      if (!sent || typeof sent !== "object") throw new BridgeError("Missing changes.");
      const item = forKind(kind, sent);
      const keeps = Array.isArray(item.media) && item.media.some(s => s && Number.isInteger(s.keep));
      const needsRow = keeps || (item.cover && Number.isInteger(item.cover.fromSlide));
      const existing = needsRow ? fromNotion(sourceOf(kind), await notion("GET", `/pages/${id}`)) : null;
      const raw = { ...contentProperties(kind, item, false), ...(await filesOf(kind, item, existing)) };
      if (kind !== "highlight") await resolveStatus(notion, ids, raw);
      const properties = toNotion(sourceOf(kind), raw);
      let page;
      try {
        page = await notion("PATCH", `/pages/${id}`, { properties });
      } catch (error) {
        // The old Slides / Video preview columns may already be deleted: try again without them
        const legacy = ["Slides", "Video preview"].map(n => columnKey("content", n)).filter(k => k in properties);
        if (!legacy.length) throw error;
        legacy.forEach(k => delete properties[k]);
        page = await notion("PATCH", `/pages/${id}`, { properties });
      }
      return json(toItem(kind, page));
    }

    // Delete an item (it goes to Notion's trash, so it can be restored there for a while)
    if (method === "DELETE" && path.startsWith("/api/items/")) {
      const id = idFrom("/api/items/");
      // A post's notes go to the trash too. They're found FIRST: once the post is in the trash,
      // Notion no longer shows the link to it, so searching afterwards would find nothing
      // (that bug left notes behind). For a highlight this simply finds no notes.
      const res = await notion("POST", `/data_sources/${ids.notes.dataSourceId}/query`,
        { page_size: 100, filter: { property: columnKey("notes", "Post"), relation: { contains: id } } });
      await notion("PATCH", `/pages/${id}`, { in_trash: true });
      // (at most 45, to stay within Cloudflare's free limit of about 50 calls; any extra notes
      // simply stay in the Notes tab)
      for (const n of (res.results || []).slice(0, 45)) {
        await notion("PATCH", `/pages/${n.id}`, { in_trash: true });
      }
      return json({ ok: true });
    }

    // Save a new order: { kind?, changes: [{ id, order }] }. Only rows that moved are sent.
    // Posts and stories use the "Grid order" column; highlights use "Order".
    if (method === "POST" && path === "/api/order") {
      const { changes, kind } = await body();
      if (!Array.isArray(changes) || changes.length > 500) throw new BridgeError("Bad order list.");
      const column = kind === "highlight" ? "Order" : "Grid order";
      for (const c of changes) {
        if (!isId(c.id) || !Number.isFinite(c.order)) throw new BridgeError("Bad order entry.");
        await notion("PATCH", `/pages/${c.id}`, { properties: toNotion(sourceOf(kind), { [column]: { number: c.order } }) });
      }
      return json({ ok: true, saved: changes.length });
    }

    // Notes & feedback
    if (method === "POST" && path === "/api/notes") {
      const { postId, text, author } = await body();
      if (!isId(postId)) throw new BridgeError("Unknown post.");
      const note = cleanText(text, 500).trim();
      if (!note) throw new BridgeError("The note is empty.");
      const page = await notion("POST", "/pages", {
        parent: { type: "data_source_id", data_source_id: ids.notes.dataSourceId },
        properties: toNotion("notes", {
          "Note": { title: richText(note) },
          "Post": { relation: [{ id: postId }] },
          "Author": { rich_text: richText(cleanText(author, 40)) },
          "Written": { date: { start: new Date().toISOString() } }
        })
      });
      return json(rowToNote(fromNotion("notes", page)), 201);
    }
    if (method === "PATCH" && path.startsWith("/api/notes/")) {
      const id = idFrom("/api/notes/");
      const note = cleanText((await body()).text, 500).trim();
      if (!note) throw new BridgeError("The note is empty.");
      const page = await notion("PATCH", `/pages/${id}`, { properties: toNotion("notes", { "Note": { title: richText(note) } }) });
      return json(rowToNote(fromNotion("notes", page)));
    }
    if (method === "DELETE" && path.startsWith("/api/notes/")) {
      await notion("PATCH", `/pages/${idFrom("/api/notes/")}`, { in_trash: true });
      return json({ ok: true });
    }

    // Content pillars
    const pillarProps = p => {
      const props = {};
      if ("name" in p) props.Name = { title: richText(cleanText(p.name, 30)) };
      if ("color" in p) {
        if (!/^#[0-9a-f]{6}$/i.test(p.color)) throw new BridgeError("Colors must look like #9DB8C9.");
        props.Color = { rich_text: richText(p.color) };
      }
      if ("order" in p) props.Order = { number: Number.isFinite(p.order) ? p.order : null };
      if ("gridlyId" in p) props["Gridly ID"] = { rich_text: richText(cleanText(p.gridlyId, 100)) };
      return props;
    };
    if (method === "POST" && path === "/api/pillars") {
      const { pillar } = await body();
      const page = await notion("POST", "/pages", { parent: { type: "data_source_id", data_source_id: ids.pillars.dataSourceId }, properties: toNotion("pillars", pillarProps(pillar || {})) });
      return json({ id: page.id }, 201);
    }
    if (method === "PATCH" && path.startsWith("/api/pillars/")) {
      const id = idFrom("/api/pillars/");
      await notion("PATCH", `/pages/${id}`, { properties: toNotion("pillars", pillarProps((await body()).pillar || {})) });
      return json({ ok: true });
    }
    if (method === "DELETE" && path.startsWith("/api/pillars/")) {
      await notion("PATCH", `/pages/${idFrom("/api/pillars/")}`, { in_trash: true });
      return json({ ok: true });
    }

    // Profile (a single row)
    if (method === "PUT" && path === "/api/profile") {
      const { profile } = await body();
      if (!profile || typeof profile !== "object") throw new BridgeError("Missing profile.");
      const props = {};
      if ("username" in profile) props.Username = { title: richText(cleanText(profile.username, 30)) };
      if ("displayName" in profile) props["Display name"] = { rich_text: richText(cleanText(profile.displayName, 40)) };
      if ("bio" in profile) props.Bio = { rich_text: richText(cleanText(profile.bio, 150)) };
      for (const [key, col] of [["instagram", "Instagram"], ["website", "Website"]]) {
        if (key in profile) {
          const v = profile[key];
          if (v && !/^https?:\/\//i.test(v)) throw new BridgeError("Links must start with https://");
          props[col] = { url: v || null };
        }
      }
      if ("avatar" in profile) {
        const v = profile.avatar ? fileValue(profile.avatar, "profile-picture") : null;
        props["Profile picture"] = { files: v ? [v] : [] };
      }
      const existing = (await queryAll(notion, ids.profile.dataSourceId))[0];
      if (existing) await notion("PATCH", `/pages/${existing.id}`, { properties: toNotion("profile", props) });
      else await notion("POST", "/pages", { parent: { type: "data_source_id", data_source_id: ids.profile.dataSourceId }, properties: toNotion("profile", props) });
      return json({ ok: true });
    }

    // Gridly's settings (theme, show bio, posts shown…), kept in Notion so they survive
    // browsers that forget (the Notion iPhone app wipes Gridly's memory when it closes)
    if (method === "PUT" && path === "/api/settings") {
      const { settings } = await body();
      if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new BridgeError("Missing settings.");
      const text = JSON.stringify(settings);
      if (text.length > 1500) throw new BridgeError("Those settings are too long.");
      const column = await settingsColumn();
      const props = { [column]: { rich_text: richText(text) } };
      const existing = (await queryAll(notion, ids.profile.dataSourceId))[0];
      if (existing) await notion("PATCH", `/pages/${existing.id}`, { properties: props });
      else await notion("POST", "/pages", { parent: { type: "data_source_id", data_source_id: ids.profile.dataSourceId }, properties: props });
      return json({ ok: true });
    }

    throw new BridgeError("Unknown request.", 404);
  }

  return handle;
}

// ============================================================
// IS THIS YOU? AND WHERE IS YOUR GRIDLY DATABASE?
// ============================================================
// GRIDLY_KV holds one entry, "gridly": the IDs of your Gridly database, its tabs and
// columns (IDs are not secret). Delete that entry if you ever want the bridge to look
// for the database again.
const IDS_KEY = "gridly";
const LOCK_KEY = "setup-lock";
const today = () => new Date().toISOString().slice(0, 10);

// Small things remembered between requests (status choices, upload limit)
const CACHES = new Map();
function cacheFor(ids) {
  const key = ids.content.dataSourceId;
  if (!CACHES.has(key)) CACHES.set(key, {});
  return CACHES.get(key);
}

// Stops here unless the bridge is set up properly and the request has your access code
async function checkAccess(request, env) {
  if (!env.NOTION_TOKEN || !env.ACCESS_CODE) {
    throw new BridgeError("The bridge isn't finished: add the NOTION_TOKEN and ACCESS_CODE secrets in Cloudflare.", 500);
  }
  if (!sameText(request.headers.get("X-Gridly-Code") || "", env.ACCESS_CODE)) {
    await sleep(400);                                   // slows down anyone guessing
    throw new BridgeError("Wrong access code.", 401);
  }
  if (!env.GRIDLY_KV) {
    throw new BridgeError("The bridge isn't finished: add a KV binding called GRIDLY_KV in Cloudflare (your Worker → Settings → Bindings).", 500);
  }
}

// ============================================================
// SETTING UP YOUR GRIDLY (the first time you open it)
// ============================================================
// You share ONE empty Notion page with your Gridly connection. The bridge finds that page
// and builds the "Gridly" database in it: 5 tabs with their columns, choices and views.
const SETUP_TYPES = [["Photo", "blue"], ["Carousel", "purple"], ["Reel", "pink"], ["Story", "orange"]];
const SETUP_STATUSES = [["Draft", "gray"], ["Scheduled", "orange"], ["Published", "green"]];
const SETUP_TABS = {
  content: { title: "Content", emoji: "🗂️",
    columns: ["Title", "Media", "Type", "Status", "Date", "Pillar", "Pinned", "Archived", "Caption", "Canva link", "Notes", "Grid order"],
    hidden: ["Grid picture", "Gridly ID"], sorts: [{ property: "Grid order", direction: "ascending" }] },
  highlights: { title: "Highlights", emoji: "⭐", columns: ["Name", "Cover", "Order"], hidden: ["Gridly ID"], sorts: [{ property: "Order", direction: "ascending" }] },
  notes: { title: "Notes", emoji: "📝", columns: ["Note", "Post", "Author", "Written", "Edited"], hidden: ["Gridly ID"], sorts: [{ property: "Written", direction: "descending" }] },
  pillars: { title: "Pillars", emoji: "🎨", columns: ["Name", "Color", "Posts", "Order"], hidden: ["Gridly ID"], sorts: [{ property: "Order", direction: "ascending" }] },
  profile: { title: "Profile", emoji: "👤", columns: ["Username", "Profile picture", "Display name", "Bio", "Website"], hidden: ["Gridly settings"], sorts: [] }
};
const SETUP_COLUMNS = {
  content: ["Title", "Media", "Grid picture", "Type", "Status", "Date", "Pillar", "Pinned", "Archived", "Caption", "Canva link", "Grid order", "Gridly ID"],
  highlights: ["Name", "Cover", "Order", "Gridly ID"],
  notes: ["Note", "Post", "Author", "Written", "Gridly ID"],
  pillars: ["Name", "Color", "Order", "Gridly ID"],
  profile: ["Username", "Profile picture", "Display name", "Bio", "Website", "Gridly settings"]
};
const SETUP_CHOICES = { Type: ["Photo", "Carousel", "Reel", "Story"], Status: ["Draft", "Scheduled", "Published"] };
const TAB_KEYS = ["content", "highlights", "notes", "pillars", "profile"];
const notionText = content => [{ type: "text", text: { content } }];
const selectOf = options => ({ type: "select", select: { options: options.map(([name, color]) => ({ name, color })) } });
const relationTo = dataSourceId => ({ type: "relation", relation: { data_source_id: dataSourceId, type: "dual_property", dual_property: {} } });

// The one page you shared with Gridly (the top page; pages inside it don't count)
async function findSharedPage(notion) {
  // Notion lists 100 at a time, and every post counts as a "page" too, so someone who already
  // has a full Gridly (e.g. you set the bridge up again) needs more than one look.
  const pages = [];
  let cursor = null;
  for (let turn = 0; turn < 5; turn++) {
    const res = await notion("POST", "/search", { filter: { property: "object", value: "page" }, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    pages.push(...(res.results || []).filter(p => p.object === "page" && !p.in_trash && !p.archived));
    cursor = res.has_more ? res.next_cursor : null;
    if (!cursor) break;
  }
  const shared = new Set(pages.map(p => p.id));
  const tops = pages.filter(p => {
    const parent = p.parent || {};
    if (parent.type === "workspace") return true;
    if (parent.type === "page_id") return !shared.has(parent.page_id);
    return false;                                   // rows of a database, or blocks inside a page
  });
  if (tops.length === 0) {
    // Only posts were listed (a very full Gridly): find the page from one of them instead.
    // A post lives in the Gridly database, and the database sits in the page.
    const row = pages.find(p => p.parent && p.parent.database_id);
    if (row) {
      try {
        const db = await notion("GET", `/databases/${row.parent.database_id}`);
        if (db.parent && db.parent.type === "page_id" && db.parent.page_id) return db.parent.page_id;
      } catch (error) { /* fall through to the message below */ }
    }
    throw new BridgeError("Gridly can't see your Notion page yet. In Notion, open the empty page you made for Gridly, " +
      "click ••• → Connections and add your Gridly connection. Then click Try again.", 409);
  }
  if (tops.length > 1) {
    throw new BridgeError("Your Gridly connection can see more than one Notion page. Please give it access to just ONE empty page " +
      "(on the other pages: ••• → Connections → remove Gridly). Then click Try again.", 409);
  }
  return tops[0].id;
}

// Each column's hidden ID (so you can rename columns)
async function readColumnIds(notion, ids) {
  const columns = {}, options = {};
  for (const key of TAB_KEYS) {
    const props = (await notion("GET", `/data_sources/${ids[key].dataSourceId}`)).properties || {};
    columns[key] = {};
    for (const name of SETUP_COLUMNS[key]) if (props[name] && props[name].id) columns[key][name] = props[name].id;
    if (key === "content") {
      for (const [col, choices] of Object.entries(SETUP_CHOICES)) {
        const list = ((props[col] || {}).select || {}).options || [];
        options[col] = {};
        for (const choice of choices) {
          const found = list.find(o => o.name === choice);
          if (found && found.id) options[col][choice] = found.id;
        }
      }
    }
  }
  return { columns, options };
}

// A Gridly database that's already on the page (e.g. the setup finished but its answer got
// lost on the way): used again instead of making a second one
async function findExistingGridly(notion, pageId) {
  const children = await notion("GET", `/blocks/${pageId}/children?page_size=100`);
  for (const block of (children.results || []).filter(b => b.type === "child_database")) {
    let db;
    try { db = await notion("GET", `/databases/${block.id}`); } catch (error) { continue; }
    const byName = Object.fromEntries((db.data_sources || []).map(s => [String(s.name || "").trim(), s.id]));
    if (!TAB_KEYS.every(k => byName[SETUP_TABS[k].title])) continue;
    const ids = { layout: "one-database", databaseId: db.id };
    for (const k of TAB_KEYS) ids[k] = { databaseId: db.id, dataSourceId: byName[SETUP_TABS[k].title] };
    return { ...ids, ...(await readColumnIds(notion, ids)) };
  }
  return null;
}

async function createGridlyDatabase(notion, pageId) {
  let databaseId = null;
  try {
    const db = await notion("POST", "/databases", {
      parent: { type: "page_id", page_id: pageId },
      title: notionText("Gridly"),
      icon: { type: "emoji", emoji: "🔲" },
      is_inline: true,
      initial_data_source: { properties: {
        "Name": { type: "title", title: {} },
        "Color": { type: "rich_text", rich_text: {} },
        "Order": { type: "number", number: { format: "number" } },
        "Gridly ID": { type: "rich_text", rich_text: {} }
      } }
    });
    databaseId = db.id;
    let sources = db.data_sources;
    if (!sources || !sources.length) sources = (await notion("GET", `/databases/${db.id}`)).data_sources;
    if (!sources || !sources.length) throw new BridgeError("Notion made the database but not its first tab. Please try again.", 502);
    const tab = { pillars: sources[0].id };
    await notion("PATCH", `/data_sources/${tab.pillars}`, { title: notionText(SETUP_TABS.pillars.title) });
    const addTab = async (key, properties) => {
      tab[key] = (await notion("POST", "/data_sources", { parent: { type: "database_id", database_id: databaseId }, title: notionText(SETUP_TABS[key].title), properties })).id;
    };
    // The other side of a two-way link gets a friendly name (e.g. "Posts"). Only cosmetic.
    const renameLinked = async (fromSource, propertyName, targetSource, newName) => {
      try {
        const prop = ((await notion("GET", `/data_sources/${fromSource}`)).properties || {})[propertyName];
        const synced = prop && prop.relation && prop.relation.dual_property && prop.relation.dual_property.synced_property_name;
        if (synced && synced !== newName) await notion("PATCH", `/data_sources/${targetSource}`, { properties: { [synced]: { name: newName } } });
      } catch (error) { /* only cosmetic */ }
    };
    await addTab("content", {
      "Title": { type: "title", title: {} },
      "Media": { type: "files", files: {} },
      "Grid picture": { type: "files", files: {} },
      "Type": selectOf(SETUP_TYPES),
      "Status": selectOf(SETUP_STATUSES),
      "Date": { type: "date", date: {} },
      "Pillar": relationTo(tab.pillars),
      "Pinned": { type: "checkbox", checkbox: {} },
      "Archived": { type: "checkbox", checkbox: {} },
      "Caption": { type: "rich_text", rich_text: {} },
      "Canva link": { type: "url", url: {} },
      "Grid order": { type: "number", number: { format: "number" } },
      "Gridly ID": { type: "rich_text", rich_text: {} }
    });
    await renameLinked(tab.content, "Pillar", tab.pillars, "Posts");
    await addTab("highlights", {
      "Name": { type: "title", title: {} },
      "Cover": { type: "files", files: {} },
      "Order": { type: "number", number: { format: "number" } },
      "Gridly ID": { type: "rich_text", rich_text: {} }
    });
    await addTab("notes", {
      "Note": { type: "title", title: {} },
      "Post": relationTo(tab.content),
      "Author": { type: "rich_text", rich_text: {} },
      "Written": { type: "date", date: {} },
      "Edited": { type: "last_edited_time", last_edited_time: {} },
      "Gridly ID": { type: "rich_text", rich_text: {} }
    });
    await renameLinked(tab.notes, "Post", tab.content, "Notes");
    await addTab("profile", {
      "Username": { type: "title", title: {} },
      "Profile picture": { type: "files", files: {} },
      "Display name": { type: "rich_text", rich_text: {} },
      "Bio": { type: "rich_text", rich_text: {} },
      "Website": { type: "url", url: {} },
      "Gridly settings": { type: "rich_text", rich_text: {} }       // hidden: Gridly's settings, filled by Gridly
    });

    // Tidy tabs (views): columns in a useful order, helpers hidden, sorted. Only cosmetic,
    // so a problem here doesn't stop the setup.
    try {
      const automatic = ((await notion("GET", `/views?${new URLSearchParams({ database_id: databaseId, page_size: "100" })}`)).results || []).map(v => v.id);
      for (const key of TAB_KEYS) {
        const t = SETUP_TABS[key];
        const props = (await notion("GET", `/data_sources/${tab[key]}`)).properties || {};
        const idOf = n => props[n] && props[n].id;
        const listed = [...t.columns, ...t.hidden];
        const properties = [
          ...t.columns.filter(idOf).map(n => ({ property_id: idOf(n), visible: true })),
          ...Object.keys(props).filter(n => !listed.includes(n)).map(n => ({ property_id: idOf(n), visible: true })),
          ...t.hidden.filter(idOf).map(n => ({ property_id: idOf(n), visible: false }))
        ];
        await notion("POST", "/views", { database_id: databaseId, data_source_id: tab[key], name: `${t.emoji} ${t.title}`, type: "table",
          sorts: t.sorts, configuration: { type: "table", properties, frozen_column_index: 1, wrap_cells: false } });
      }
      for (const viewId of automatic) await notion("DELETE", `/views/${viewId}`).catch(() => {});
    } catch (error) { /* the tabs still work, just less tidy */ }

    const ids = { layout: "one-database", databaseId };
    for (const k of TAB_KEYS) ids[k] = { databaseId, dataSourceId: tab[k] };
    return { ...ids, ...(await readColumnIds(notion, ids)) };
  } catch (error) {
    // Half-made: move it to Notion's Trash so "Try again" starts clean
    if (databaseId) await notion("PATCH", `/databases/${databaseId}`, { in_trash: true }).catch(() => {});
    throw error;
  }
}

// POST /api/setup: builds your Gridly database (once). Takes about 20–30 seconds.
async function setUpGridly(env, notion) {
  const kv = env.GRIDLY_KV;
  if (await kv.get(LOCK_KEY)) {
    throw new BridgeError("Gridly is already being set up (maybe in another window). Wait a minute, then reload.", 423);
  }
  await kv.put(LOCK_KEY, "1", { expirationTtl: 120 });
  // About 35 calls to Notion: spaced out a little, so Notion doesn't ask us to slow down
  // (each retry would count toward Cloudflare's free limit of about 50 calls per request)
  const paced = async (...args) => { await sleep(250); return notion(...args); };
  try {
    const pageId = await findSharedPage(paced);
    const ids = (await findExistingGridly(paced, pageId)) || (await createGridlyDatabase(paced, pageId));
    await kv.put(IDS_KEY, JSON.stringify({ ...ids, pageId, setUp: today() }));
    return { done: true };
  } finally {
    await kv.delete(LOCK_KEY).catch(() => {});
  }
}

// Every /api/ request: right access code? → (not set up yet? → setup) → your Gridly
async function route(request, env) {
  await checkAccess(request, env);
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  const notion = notionClient(env, env.NOTION_TOKEN);
  const ids = await env.GRIDLY_KV.get(IDS_KEY, "json");
  if (!ids) {
    // Your Gridly database isn't made yet
    if (request.method === "POST" && path === "/api/setup") return json(await setUpGridly(env, notion));
    if (request.method === "GET" && path === "/api/ping") return json({ ok: true, needsSetup: true, maxUploadBytes: DEFAULT_MAX_UPLOAD });
    return json({ error: "Your Gridly isn't set up yet.", setup: true }, 409);
  }
  if (path === "/api/setup") return json({ done: true });
  return bridgeFor({ ids, env, notion, cache: cacheFor(ids) })(request);
}

// A tiny self-test page shown at the bridge's main address.
// You type your access code and it checks the whole chain: bridge → Notion → your databases.
const TEST_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gridly bridge</title>
<style>
  body { font-family: system-ui, sans-serif; background: #faf8f4; color: #2f2a24; margin: 0; padding: 40px 16px; }
  main { max-width: 440px; margin: 0 auto; background: #fff; border: 1px solid #e3dccf; border-radius: 14px; padding: 24px; }
  h1 { font-size: 1.2rem; margin: 0 0 6px; } p { color: #8c8274; font-size: .9rem; line-height: 1.5; }
  input { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #e3dccf; border-radius: 9px; font: inherit; }
  button { margin-top: 10px; padding: 10px 16px; border: 0; border-radius: 9px; background: #2f2a24; color: #fff; font: inherit; cursor: pointer; }
  #out { margin-top: 14px; font-size: .92rem; } .ok { color: #2e7d4f; } .bad { color: #b2473e; }
  @media (prefers-color-scheme: dark) { body { background: #1c1915; color: #eee6da; } main { background: #2a2620; border-color: #3b352d; } input { background: #1c1915; color: #eee6da; border-color: #3b352d; } button { background: #eee6da; color: #1c1915; } }
</style></head>
<body><main>
  <h1>Gridly bridge ✓ is running</h1>
  <p>This connects Gridly to your Notion. To check everything works, type your <strong>access code</strong> and press Test. (It isn't saved anywhere.)</p>
  <form id="f"><input id="code" type="password" placeholder="Access code" autocomplete="off" required><button>Test connection</button></form>
  <div id="out"></div>
</main>
<script>
  document.getElementById("f").addEventListener("submit", async e => {
    e.preventDefault();
    const out = document.getElementById("out");
    out.textContent = "Checking…"; out.className = "";
    try {
      const res = await fetch("/api/ping", { headers: { "X-Gridly-Code": document.getElementById("code").value } });
      const data = await res.json();
      if (res.ok && data.needsSetup) { out.textContent = "✅ Code accepted. Open your Gridly in Notion to finish setting up."; out.className = "ok"; }
      else if (res.ok) { out.textContent = "✅ All good! The bridge can reach your Gridly databases in Notion. (Files up to " + Math.round(data.maxUploadBytes / 1048576) + " MB.)"; out.className = "ok"; }
      else { out.textContent = "❌ " + data.error; out.className = "bad"; }
    } catch (err) { out.textContent = "❌ Couldn't reach the bridge."; out.className = "bad"; }
  });
</script>
</body></html>`;

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    if (path === "") {
      return new Response(TEST_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" } });
    }
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof BridgeError) return json({ error: error.message }, error.status);
      return json({ error: "Something went wrong on Gridly’s server: " + (error && error.message ? error.message : "unknown") }, 500);
    }
  }
};
