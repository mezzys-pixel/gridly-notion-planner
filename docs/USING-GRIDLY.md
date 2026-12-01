# Using Gridly

Tips and rules to keep your Gridly working well. Gridly saves everything as a normal database in your Notion, so you can look at it and even edit it there. A few things are safe to change and a few can break Gridly.

## The big idea

- **Gridly is the easy way to add and move posts.** Notion is where they're saved.
- After you change something **directly in Notion**, click **Refresh** in Gridly to see it.
- The little cloud shows if everything is saved. A check means saved, and a red **Retry** means something wasn't saved (click it to try again).

## In Notion's Gridly database

### You can
- Rename, move, hide or resize the columns.
- Rename the database, its tabs and its views, and use Notion's filters and sorting. Gridly ignores them.
- Add your own columns (for example "Hashtags").
- Add your own **Status** choices (for example "In review"). Gridly shows them with the same name, color and order.
- Rename the **Type** and **Status** choices.
- Add posts straight in Notion. They show at the top of your grid after you click **Refresh**.

### Please don't
- **Delete Gridly's columns, or change a column's type** (for example from Files to Text). This includes the two columns Notion made by itself: **Notes** (in Content) and **Posts** (in Pillars).
- **Switch Status or Type to Notion's special "Status" column type.** Gridly expects the normal "Select" type.
- **Delete the four Type choices** (Photo, Carousel, Reel, Story). You can rename them.
- **Type in the hidden columns** (**Gridly ID**, **Grid picture**, **Gridly settings**), or upload into **Grid picture**. Gridly fills these in itself.
- **Move the Gridly database out of your Gridly page**, or duplicate it to "start over". Gridly keeps using the original.
- **Leave empty rows** in the Content tab. They show up as blank posts.
- **Add more than one row to the Profile tab.** Gridly uses only the first.
- **Tick Pinned on more than 3 posts.**
- **Type anything but a color code** like `#9DB8C9` in a pillar's color.

### How posts are made from Notion
- Put **all** of a post's pictures and videos into the one **Media** column.
- One photo makes a **Photo**. One video makes a **Reel**. Two or more files make a **Carousel**, in the order of the list.
- If you choose a **Type** yourself, your choice wins.
- A carousel's grid picture is its first photo. A reel's grid picture is a frame from its video.
- **Title** is only the post's name in Notion (for example on calendar cards). Gridly's **Title in Notion** box sets it. If it's empty, Gridly uses the first line of the caption, or "Post (no caption)".

## Posts

- **Delete posts from Gridly, not from Notion.** Gridly also removes the post's notes. If you delete a post in Notion, its notes stay behind in the **Notes** tab.
- Deleted posts go to Notion's **Trash** and stay there for 30 days, so you can bring them back.
- **Archive** hides a post without deleting it. Find it again under **•••** → **Archived**, and click **Unarchive**.
- **Pin** up to 3 posts to keep them at the top-left of the grid. Stories can't be pinned.
- **Plan mode** is for changing things: drag posts, tap a post to edit it, or use **Select** to archive or delete many at once.
- Old published posts can hide themselves: **Settings** → **Hide published posts older than**. Nothing is deleted, and you can find them under **•••** → **Archived**.

## Pictures, videos and Canva

- **Pictures from your computer:** big photos are shrunk automatically.
- **Pictures from a link:** Google Drive links need to be shared as **Anyone with the link**. Dropbox links work too. Pinterest and Instagram links don't. The picture isn't copied: if you delete the original or make it private, it disappears from Gridly.
- **Videos:** add reels with Gridly's **Create** button. Gridly makes a small preview copy that fits Notion's free plan limit of 5 MB per file. A video you upload straight into Notion must also be under 5 MB.
- **Canva:** paste the design's **view** link or its **Smart embed link**. The design must be shared as **Anyone with the link**, so anyone who has that link can see it. Changes in Canva show up in Gridly after about 15 minutes. A size of 1080 × 1440 fits the grid best.

## Notion's free plan

On the free plan, **stay the only member** of your workspace. With two or more members, Notion limits how much Gridly can save, and saving fails. To show your page to someone, invite them as a **guest**.

## Keep it safe

- **Keep your Gridly page private.** Don't publish it to the web.
- **Never share your Notion link**, because it contains your access code.
- Your Notion key stays in Cloudflare as a **Secret**. It never goes in a file, a chat or a screenshot.
- **•••** → **Download a text copy** saves your captions, dates, statuses, notes and settings as a file. Your pictures stay in Notion.

See also the [setup guide](SETUP-GUIDE.md) if something goes wrong.
