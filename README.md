# GRIDLY

A free Instagram-style grid planner that lives inside your Notion page.

Plan your feed, drag posts into order, keep captions, dates, statuses, content pillars and notes, and see it all like your Instagram profile. Your content is stored in **your own** Notion.

You build your own copy, with your own free accounts. Nobody else holds your keys or your content.

## What you need

- A Notion account (free)
- A Cloudflare account (free)

No coding tools are needed.

## Set it up

Follow the **[step-by-step setup guide](docs/SETUP-GUIDE.md)** (about 30 minutes). The short version:

1. Download this project: **Code → Download ZIP**, then unzip it.
2. In Notion, create a connection (integration), copy its key, and share **one empty page** with it.
3. In Cloudflare, make a Worker and paste in [bridge/worker.js](bridge/worker.js). Add the settings listed in [bridge/README.md](bridge/README.md).
4. Open `widget/config.js` and paste in your Worker's address.
5. Upload the `widget` folder to Cloudflare Pages (drag and drop) or GitHub Pages.
6. Open your widget's address in a browser, type your access code and press **Copy my Notion link**.
7. In Notion, type `/embed`, paste the link and press **Embed link**.

The first time it opens, Gridly builds its database in the page you shared.

## Stay safe

- **Treat your Notion key like a password.** It goes only into Cloudflare as a *Secret*. Never put it in a file, a chat or a screenshot.
- **Never share your embed link.** It contains your access code.
- Keep your Gridly Notion page private. Anyone who can open the page can see and change your Gridly.
- Use a long access code made of letters, numbers and hyphens.

## What's in this project

| Folder | What it is |
|---|---|
| `widget/` | Gridly itself (HTML, CSS and plain JavaScript) |
| `bridge/` | The small Cloudflare Worker that connects Gridly to Notion |
| `docs/` | The setup guide and screenshots |

## License

[MIT](LICENSE): you can use it, change it and share it.

GRIDLY is not affiliated with Instagram, Notion, Canva or Cloudflare.
