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

![The Code button open, with Download ZIP at the bottom](images/1.png)

**2.** Unzip it. On Windows: right-click the file → **Extract All…** → **Extract**. On a Mac: double-click it.

![The unzipped folder, showing bridge, docs and widget](images/2.png)

---

## Part 2: Set up Notion

**3.** In Notion, make a **new page** and name it **Gridly**. Leave it empty.

![The new empty Gridly page in Notion](images/3.png)

**4.** Go to **notion.so/my-integrations** and create a new connection (older screens call it an "integration"):

- Connection name: **Gridly**
- Development workspace: yours
- Authentication method: **API token** (not OAuth)

Click **Create connection**.

![Developer connections, with the New connection button](images/4-a.png)

![The New connection form, filled in](images/4-b.png)

**5.** Under **Integration token**, find the **API token** box and click the **copy** icon (two overlapping squares). Paste it into your blank note. This is your **Notion key**. You don't need to reveal it.

Then, under **Capabilities** on the same page, set these and save if Notion asks:

| Capability | Setting |
|---|---|
| Read content, Update content, Insert content | **Ticked** |
| Read comments, Insert comments | Not ticked |
| User capabilities | **No user information** |
| Agent capabilities | Not ticked |

![The API token box and the capabilities](images/5.png)

**6.** Go back to your empty **Gridly** page. Click **•••** (top right) → **Connections** → choose **Gridly** → in the box that opens, click **Add to page**.

Give it **this one page only**.

![The ••• menu, Connections, with Gridly in the list](images/6-a.png)

![The Add Gridly to this page box](images/6-b.png)

---

## Part 3: Build your bridge in Cloudflare

**7.** Create a free account at **dash.cloudflare.com** and confirm your email.

![The Cloudflare dashboard after signing in](images/7.png)

**8.** Open **Workers & Pages** → **Create application** → **Start with Hello World!**. Name it `gridly-bridge` and click **Deploy**.

If Cloudflare asks you to choose a subdomain, pick any short name.

![Workers & Pages, with the Create application button](images/8-a.png)

![The Deploy Hello World screen](images/8-b.png)

**9.** Click **Edit code**. Click inside the code, select everything (**Ctrl+A**, or **⌘A** on a Mac) and delete it.

**10.** On your computer, open the `bridge` folder, then open `worker.js` with **Notepad** (Windows) or **TextEdit** (Mac). Select all, copy, and paste it into Cloudflare. Click **Deploy**.

You don't change anything in this file.

![The pasted code and the Deploy button](images/9.png)

**11.** Copy your Worker's address into your note. You'll find it in the address bar at the top of the **Preview** panel on the right. It looks like `https://gridly-bridge.yourname.workers.dev`. This is your **bridge address**.

![The Worker's address at the top of the preview panel](images/10.png)

**12.** Make the storage box. In Cloudflare's left menu, find **Workers KV** (under **Storage & Databases**) → **Create namespace**. Fill in the pop-up:

- Namespace name: `gridly-kv`
- Data location: **Standard** (leave it as it is; don't choose Jurisdiction)

Click **Create**.

![The Create a KV namespace window](images/11.png)

**13.** Plug it into your bridge. Open your `gridly-bridge` Worker → **Settings** → **Bindings** → **Add**. A window called **Add a binding** opens.

1. In the list on the **left**, click **KV namespace**. Cloudflare doesn't always pick it for you, so check that it's highlighted and the right side says **KV Namespace**.
2. A second window, **Add a KV namespace binding**, opens. Fill it in:
   - **Variable name:** `GRIDLY_KV`. Type it exactly, in capitals, with an **underscore** (`_`) between the words, **not a hyphen** (`-`). Cloudflare may fill in `GRIDLY-KV` with a hyphen for you, so check it and fix it.
   - **KV namespace** (under Production): choose `gridly-kv`.
   - Leave **Use production value** ticked.
3. Click **Add Binding**.

![Settings, with the Add binding button](images/12-a.png)

![The Add a binding window with KV namespace chosen](images/12-b.png)

![The KV namespace binding, filled in](images/12-c.png)

**14.** Make up an **access code**: at least 16 letters, numbers and hyphens, with no spaces. Don't reuse a password. Write it in your note.

An easy way is to join 4 or more unrelated words and a few numbers with hyphens. For example: `purple-lamp-river-cactus-4827`

**Don't copy this example.** Make your own, and don't use symbols like `&`, `#` or `+`, or spaces; they can break your link.

**15.** In your Worker, go to **Settings** → **Variables and Secrets** → **Add**. An **Add environment variable** window opens. Leave **Production** ticked. Add these two (click **+ Add** for the second row), and make sure **Secret is ticked** on both rows:

| Key | Value | Secret |
|---|---|---|
| `NOTION_TOKEN` | your Notion key from step 5 | **ticked** |
| `ACCESS_CODE` | your access code from step 14 | **ticked** |

Type the keys exactly as shown, in capitals, with the underscore. Then click **Add 2 variables and deploy**.

![The two secrets, values hidden](images/13.png)

**16.** Check it. Open your bridge address in a new tab. You'll see **Gridly bridge ✓ is running**. Type your access code and click **Test connection**. You want a green ✅ saying **Code accepted**.

![The bridge test page with the green Code accepted message](images/14.png)

---

## Part 4: Put Gridly online

**17.** In the `widget` folder, open `config.js` with **Notepad** or **TextEdit**. Replace `PASTE_YOUR_BRIDGE_URL_HERE` with your bridge address. Keep the quotation marks:

```js
const BRIDGE_URL = "https://gridly-bridge.yourname.workers.dev";
```

Save the file.

On a Mac, if TextEdit turns the straight quotes `"` into curly ones `“ ”`, turn off **Edit → Substitutions → Smart Quotes** and retype them.

**Never** put your Notion key or access code in this file.

![config.js opened in Notepad](images/15.png)

**18.** In Cloudflare: **Workers & Pages** → **Create application** → **Upload your static files**.

You may see a note saying "Need to use the legacy Pages workflow? Continue to Pages". Ignore it and stay on this screen.

(Older Cloudflare screens call this **Pages** → **Direct upload** or **Drag and drop your files**. It's the same thing.)

![Create application, with Upload your static files](images/16.png)

**19.** On the **Upload and deploy** screen, either drag your **`widget` folder** into the dotted box, or click the word **folder** in it and choose the `widget` folder. The files are listed. Below the list, type a **Worker name** (for example `my-gridly`; it must be different from your bridge's name). Then click **Deploy**.

Upload the `widget` folder itself, not the whole download. You should see files like `index.html` and `config.js` in the list.

![The Upload and deploy box](images/17-b.png)

![The widget files listed and the Worker name box](images/17-a.png)

**20.** In the **Workers & Pages** list, your new site appears at the top. Click the address under its name to open it, then copy it from the address bar. It ends in `.workers.dev` (or `.pages.dev` on older Cloudflare screens), for example `https://my-gridly.yourname.workers.dev`. It's a different address from your bridge's.

![Workers & Pages, listing your new site above your bridge](images/17-c.png)

---

## Part 5: Add Gridly to Notion

**21.** Open your website address. Type your access code and click **Copy my Notion link**.

If you see a box with the link in it, copy the link from the box.

![The access code box and the Copy my Notion link button](images/18.png)

**22.** On your **Gridly** page in Notion, type **/embed**, press Enter, paste the link and click **Embed link**.

![Typing /embed on the Gridly page](images/19.png)

![The paste box with the Embed link button](images/20.png)

**23.** Wait about 30 seconds while Gridly builds its database in your page. When you see **Your Gridly is ready!**, click **Got it**.

![Setting up your Gridly…](images/21-a.png)

![Your Gridly is ready!](images/21-b.png)

**24.** Drag the edges of the Gridly box to make it bigger. Click **Create** to add your first post.

![Gridly with a first post](images/22.png)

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

## Using Gridly on more than one page

**The same Gridly on several pages.** On each page, type **/embed** and paste the same link you made in step 21. Every page shows the same posts, settings and notes. After a change in one, click **Refresh** in the others.

The pages you embed it on don't need to be your Gridly page, and your Notion connection doesn't need access to them. Anyone who can open one of those pages can use Gridly and change your posts, because the link contains your access code. Only embed it on pages you keep private.

**A different Gridly on another page** (for example a second planner for another account) needs its own bridge, because each bridge is tied to one Notion key and one Gridly database.

1. Repeat steps 3 to 16 for the second Gridly: a new empty Notion page, a new connection and key, a new Worker (for example `gridly-bridge-2`), a new KV storage box, and a new access code.
2. You can reuse the same website from Part 4.
3. Make the link yourself. Take your website address and add the second bridge's address and access code to the end, like this:

```
https://my-gridly.yourname.workers.dev/#bridge=https://gridly-bridge-2.yourname.workers.dev&code=THE-SECOND-ACCESS-CODE
```

The **Copy my Notion link** button only knows the first bridge, so it can't make this link. Use letters, numbers and hyphens in the access code, so the link isn't broken.

---

## Good to know

- Your posts live in the **Gridly** database on your Notion page. You can rename its columns, but don't delete them or change their type.
- Delete posts **from Gridly**, not from Notion, so their notes are removed too.
- On Notion's free plan, stay the only **member** of your workspace. Invite other people as **guests**.
- After changing something directly in Notion, click **Refresh** in Gridly.
- **To stop using Gridly:** remove the connection from your page (**•••** → **Connections**), then delete the Worker and the Pages project in Cloudflare.
- **If your link or key ever leaks:** change the `ACCESS_CODE` secret and make a new link (step 21). For the key, make a new one in Notion and update `NOTION_TOKEN`.
