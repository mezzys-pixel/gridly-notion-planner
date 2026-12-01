# The Gridly bridge

A small program that runs on Cloudflare (free). It sits between Gridly and Notion, so your Notion key never reaches the browser.

You don't change anything in `worker.js`. You paste it into a Cloudflare Worker and add three settings.

## Words used here

- **Worker:** a small program that Cloudflare runs for you online.
- **Secret:** a hidden value saved in Cloudflare. You can't read it back later.
- **KV:** a tiny free storage box in Cloudflare.
- **Binding:** plugging that storage box into your Worker.

## Setup

1. In Cloudflare, create a Worker (for example `gridly-bridge`), open **Edit code**, replace everything with the contents of `worker.js`, and press **Deploy**.
2. Create a **KV namespace** (any name, for example `gridly-kv`).
3. In your Worker's **Settings → Bindings**, add that KV namespace with the variable name `GRIDLY_KV`.
4. In your Worker's **Settings → Runtime variables and secrets**, click **Add variable** and add two items, with **Secret** ticked on both:

| Name | Value |
|---|---|
| `NOTION_TOKEN` | Your Notion connection's key (`PASTE_YOUR_NOTION_KEY_HERE` goes in Cloudflare, never in a file) |
| `ACCESS_CODE` | A long password you make up (letters, numbers and hyphens) |

5. Open your Worker's address in a browser, type your access code and press **Test connection**.

## Good to know

- The bridge remembers your database in the KV entry called `gridly`. It holds IDs only, no keys.
- If you delete the Gridly database in Notion and want a new one, delete that `gridly` entry, wait a minute, and open Gridly again.
- Your Notion connection should see only **one** page: the one you made for Gridly.
