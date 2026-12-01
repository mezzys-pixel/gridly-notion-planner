# GRIDLY

**A free Instagram-style grid planner that lives inside your Notion page.**

See how your feed will look *before* you post. Drag posts into order, add captions, dates and notes, and keep it all in your own Notion.

<p align="center"><img src="docs/images/demo.gif" alt="Gridly demo: adding a post, dragging posts in Plan mode, selecting posts and the pillars view" width="320"></p>

## Who it's for

- **Content creators** who plan their Instagram feed
- **Business owners** who post on Instagram
- **Social media managers** who already organize client work in Notion

## What it does

- **Looks like your profile.** A grid with tabs for posts, reels, stories and content pillars, plus your bio and highlights.
- **Plan mode.** Drag posts into the order you want, then save. Pin up to 3 posts to the top.
- **Every post type.** Photos, carousels, reels and stories. Add files from your computer, or paste a Google Drive, Dropbox or Canva link (Canva designs show live).
- **Keep track.** Captions, publish dates, statuses (add your own), content pillars with their own colors, and notes on each post.
- **Stay tidy.** Filter by status or pillar, archive or delete many posts at once, and hide old published posts automatically.
- **Your data stays yours.** Everything is saved as a normal database in your Notion, so you can also edit it there.
- **Light, dark or automatic**, and it works in the Notion phone app.

**What it doesn't do:** it doesn't post to Instagram for you, and it doesn't show Instagram analytics. It's a planner.

## What you need

- A Notion account (free)
- A Cloudflare account (free)
- About 30 minutes. No coding tools.

You build your own copy with your own free accounts. Nobody else holds your keys or your content.

## Set it up

Follow the **[step-by-step setup guide](docs/SETUP-GUIDE.md)** (with screenshots). The short version:

1. Download this project: **Code → Download ZIP**, then unzip it.
2. In Notion, create a connection, copy its key, and share **one empty page** with it.
3. In Cloudflare, make a Worker, paste in [bridge/worker.js](bridge/worker.js), and add the storage and secrets from [bridge/README.md](bridge/README.md).
4. Open `widget/config.js` and paste in your Worker's address.
5. Upload the `widget` folder to Cloudflare (drag and drop).
6. Open your widget's address in a browser, type your access code and press **Copy my Notion link**.
7. In Notion, type `/embed`, paste the link and press **Embed link**.

The first time it opens, Gridly builds its database in the page you shared.

## After setup

Read **[Using Gridly](docs/USING-GRIDLY.md)**: what you can change in Notion, what can break Gridly, and how to delete posts safely.

## Stay safe

- **Treat your Notion key like a password.** It goes only into Cloudflare as a *Secret*. Never put it in a file, a chat or a screenshot.
- **Never share your embed link.** It contains your access code.
- Keep your Gridly Notion page private. Anyone who can open the page can see and change your Gridly.
- Use a long access code made of letters, numbers and hyphens.
- On Notion's free plan, stay the only member of your workspace. Invite other people as guests.

## Help

Stuck? See "If something goes wrong" in the [setup guide](docs/SETUP-GUIDE.md). If that doesn't solve it, open an **Issue** on this page. **Never include your key, access code or link.**

## Suggestions

Have an idea or a feature you'd like? Open an **Issue** on this page (the **Issues** tab → **New issue**) and start the title with **Idea:**. Tell us what you'd like to do and why. Ideas are welcome, though this is a small free project, so there's no promise of when (or whether) one gets built.

## What's in this project

| Folder | What it is |
|---|---|
| `widget/` | Gridly itself (HTML, CSS and plain JavaScript, no frameworks) |
| `bridge/` | The small Cloudflare Worker that connects Gridly to Notion |
| `docs/` | The setup guide and screenshots |

## License

[MIT](LICENSE): you can use it, change it and share it.

GRIDLY is an independent project. It is not affiliated with or endorsed by Instagram, Notion, Canva or Cloudflare.
