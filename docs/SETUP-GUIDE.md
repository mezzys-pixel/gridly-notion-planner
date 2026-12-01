# Build your own GRIDLY

An Instagram-style grid planner inside your Notion. Free, and about 30 minutes to set up.

**You need:** a computer, an email address, a Notion account (free) and a Cloudflare account (free). No coding.

## Before you start: stay safe

> **Treat your Notion key like a password.** It goes into Cloudflare and nowhere else. Never put it in a file, an email, a chat or a screenshot.
>
> **Your access code and your Notion link are private too.** Anyone who has the link can see and change your Gridly.
>
> **Keep your Gridly page in Notion private.** Don't publish it to the web.

Open a blank note on your computer to hold things for a few minutes: your **Notion key**, your **access code** and your **bridge address**. Delete the note when you finish.

## Words used here

| Word | What it means |
|---|---|
| Widget | Gridly itself, the part you see |
| Bridge (or Worker) | A tiny program in Cloudflare that passes messages between Gridly and Notion |
| Key | Notion's password for the bridge |
| Access code | A password you make up, so only you can use your bridge |
| Secret | A value Cloudflare keeps hidden |
| KV | A small storage box in Cloudflare |

---

## Part 1: Download the files

**1.** On this project's GitHub page, click the green **Code** button, then **Download ZIP**.

> 📷 Screenshot 1: the Code button open, with Download ZIP

**2.** Unzip it. On Windows: right-click the file → **Extract All…** → **Extract**. On a Mac: double-click it.

> 📷 Screenshot 2: the unzipped folder showing `widget`, `bridge` and `docs`

---

## Part 2: Set up Notion

**3.** In Notion, make a **new page** and name it **Gridly**. Leave it empty.

> 📷 Screenshot 3: the new, empty page

**4.** Go to **notion.so/my-integrations** and create a new integration (Notion may call it a "connection"):

- Name: **Gridly**
- Workspace: yours
- Type: **Internal**

Save it.

> 📷 Screenshot 4: the form, filled in

**5.** Find the **Internal Integration Secret** (it may be under a **Configuration** or **Secrets** tab). Click **Show**, then **Copy**. Paste it into your blank note. This is your **Notion key**.

> 📷 Screenshot 5: where the Show and Copy buttons are (**key hidden**)

**6.** Go back to your empty **Gridly** page. Click **•••** (top right) → **Connections** → choose **Gridly** → confirm.

Give it **this one page only**.

> 📷 Screenshot 6: the ••• menu with Connections, and Gridly selected

---

## Part 3: Build your bridge in Cloudflare

**7.** Create a free account at **dash.cloudflare.com** and confirm your email.

> 📷 Screenshot 7: the Cloudflare dashboard after signing in

**8.** Open **Workers & Pages** → **Create application** → **Start with Hello World!**. Name it `gridly-bridge` and click **Deploy**.

If Cloudflare asks you to choose a subdomain, pick any short name.

> 📷 Screenshot 8: the Hello World choice and the name box

**9.** Click **Edit code**. Click inside the code, select everything (**Ctrl+A**, or **⌘A** on a Mac) and delete it.

**10.** On your computer, open the `bridge` folder, then open `worker.js` with **Notepad** (Windows) or **TextEdit** (Mac). Select all, copy, and paste it into Cloudflare. Click **Deploy**.

You don't change anything in this file.

> 📷 Screenshot 9: the pasted code and the Deploy button

**11.** Copy your Worker's address into your note. It looks like `https://gridly-bridge.yourname.workers.dev`. This is your **bridge address**.

> 📷 Screenshot 10: where the Worker's address is shown

**12.** Make the storage box. In Cloudflare's left menu, find **Workers KV** (under **Storage & Databases**) → **Create namespace**. Name it `gridly-kv`.

> 📷 Screenshot 11: the new namespace

**13.** Plug it into your bridge. Open your `gridly-bridge` Worker → **Settings** → **Bindings** → **Add** → **KV namespace**.

- Variable name: `GRIDLY_KV` (type it exactly)
- Namespace: `gridly-kv`

Save or deploy.

> 📷 Screenshot 12: the binding filled in

**14.** Make up an **access code**: at least 16 letters, numbers and hyphens, with no spaces. Don't reuse a password. Write it in your note.

**15.** In your Worker, go to **Settings** → **Variables and Secrets** → **Add**. Add these two, both with the type **Secret**, then **Deploy**:

| Variable name | Value |
|---|---|
| `NOTION_TOKEN` | your Notion key from step 5 |
| `ACCESS_CODE` | your access code from step 14 |

> 📷 Screenshot 13: both secrets listed (values stay hidden)

**16.** Check it. Open your bridge address in a new tab. You'll see **Gridly bridge ✓ is running**. Type your access code and click **Test connection**. You want a ✅.

> 📷 Screenshot 14: the green check message

---

## Part 4: Put Gridly online

**17.** In the `widget` folder, open `config.js` with **Notepad** or **TextEdit**. Replace `PASTE_YOUR_BRIDGE_URL_HERE` with your bridge address. Keep the quotation marks:

```js
const BRIDGE_URL = "https://gridly-bridge.yourname.workers.dev";
```

Save the file.

On a Mac, if TextEdit turns the straight quotes `"` into curly ones `“ ”`, turn off **Edit → Substitutions → Smart Quotes** and retype them.

**Never** put your Notion key or access code in this file.

> 📷 Screenshot 15: config.js with an example address

**18.** In Cloudflare: **Workers & Pages** → **Create application** → choose **Pages**, then **Drag and drop your files** (it may be called **Direct upload**).

> 📷 Screenshot 16: the upload choice

**19.** Name the project (for example `my-gridly`), drag your whole **`widget` folder** into the box, and click **Deploy**.

> 📷 Screenshot 17: the widget folder uploaded

**20.** Copy your new website address. It ends in `.pages.dev`.

---

## Part 5: Add Gridly to Notion

**21.** Open your website address. Type your access code and click **Copy my Notion link**.

If you see a box with the link in it, copy the link from the box.

> 📷 Screenshot 18: the access code box and button (**code and link hidden**)

**22.** On your **Gridly** page in Notion, type **/embed**, press Enter, paste the link and click **Embed link**.

> 📷 Screenshot 19: typing /embed
>
> 📷 Screenshot 20: the paste box (**link hidden**)

**23.** Wait about 30 seconds while Gridly builds its database in your page. When you see **Your Gridly is ready!**, click **Got it**.

> 📷 Screenshot 21: "Your Gridly is ready!"

**24.** Drag the edges of the Gridly box to make it bigger. Click **Create** to add your first post.

> 📷 Screenshot 22: Gridly with a first post

🎉 Done. Delete your temporary note (save the access code in a password manager if you have one). It works in the Notion phone app too: just open the same page.

---

## If something goes wrong

| What you see | What to do |
|---|---|
| "config.js still has no bridge address" | Do step 17, save, then upload the `widget` folder again (in your Pages project: **Create new deployment**). |
| "That access code isn't right" | Type it again, without spaces. If it still fails, add the `ACCESS_CODE` secret again (step 15). |
| "The bridge isn't finished: …" | The message names what's missing. Check steps 13 and 15, and the exact spelling of the names. |
| "Couldn't reach Gridly's server" | The address in `config.js` is probably wrong. Compare it with step 11, fix it and upload again. |
| "Gridly can't see your Notion page yet", or "can see more than one Notion page" | The connection needs exactly **one** page. Check step 6, then click **Try again**. |

Still stuck? Open an **Issue** on the GitHub page. **Never include your key, access code or link.**

---

## Good to know

- Your posts live in the **Gridly** database on your Notion page. You can rename its columns, but don't delete them or change their type.
- Delete posts **from Gridly**, not from Notion, so their notes are removed too.
- On Notion's free plan, stay the only **member** of your workspace. Invite other people as **guests**.
- After changing something directly in Notion, click **Refresh** in Gridly.
- **To stop using Gridly:** remove the connection from your page (**•••** → **Connections**), then delete the Worker and the Pages project in Cloudflare.
- **If your link or key ever leaks:** change the `ACCESS_CODE` secret and make a new link (step 21). For the key, make a new one in Notion and update `NOTION_TOKEN`.
