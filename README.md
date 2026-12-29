# ![Branchfolk](branding/branchfolk-banner.png)

Branchfolk is a family tree app for Mac and the web. Build a tree from scratch
on your Mac or import a GEDCOM 7 file. Explore generations in a tree or fan
chart, trace maternal and paternal lines, and add photos, recordings and
documents to relatives’ profiles.

You can work offline on your Mac without an account. To collaborate, share
a tree on the web, choose which relatives each person can see or edit, and
[sync a copy to your Mac](#syncing-trees-on-macos).

## Install on Mac

**Requires an Apple silicon Mac running macOS 15 or later.**

1. Open the [latest release](https://github.com/jhsu/branchfolk/releases/latest).
   Under **Assets**, download the `arm64.dmg` file and `SHA256SUMS`.
2. With both files in Downloads, verify the disk image in Terminal:

   ```sh
   cd ~/Downloads
   shasum -a 256 -c SHA256SUMS
   ```

   Continue only if the downloaded DMG reports `OK`.
3. Open the DMG, drag **Branchfolk** into **Applications**, then open it from there.

Version 0.3.0 is ad hoc signed and hasn’t been notarized by Apple. If macOS
blocks the first launch and you trust the download, go to **System Settings →
Privacy & Security → Open Anyway**. To update this version, quit Branchfolk
and repeat the installation steps, choosing **Replace** when prompted.

In **Trees**, choose **Open example** to explore the fictional Bennett–Lin
family, **New Tree** to start with one person, or **Import Tree** to open a
GEDCOM (`.ged`, `.gedcom`) or [GEDZIP archive with media](#multimedia-and-gedzip)
(`.gedzip`, `.gdz`).

## Use Branchfolk on the web

Open [branchfolk.com](https://branchfolk.com) and sign in. If you’re new and
received an invitation, choose **Use invitation** and enter the username and
code you received. If you already have an account, accept the code in
**Account settings**. Choose **Switch trees** to open a shared tree.

## Run from source

On an Apple silicon Mac with macOS 15 or later, install Xcode Command Line
Tools (`xcode-select --install`), [Blood 0.0.22](https://github.com/anomalyco/blood/releases/tag/v0.0.22),
[Bun](https://bun.sh), [Node.js 24+](https://nodejs.org) and Python 3.
If you already use a newer Blood compiler, run `blood toolchain install 0.0.22`.

```sh
git clone https://github.com/jhsu/branchfolk.git
cd branchfolk
bun run setup
bun dev
```

`bun dev` starts the [local web server](#local-web-app) and opens the Mac app
configured to sync with it. Press Ctrl+C to stop the server. For just one app,
use `bun run dev:desktop` or `bun run dev:web` instead. The development launcher
stores trees separately from the installed app.

See [Development](#development) for builds and tests, or jump to
[accounts and sharing](#accounts-and-sharing) or [storage and backups](#storage-and-http-api).

## Explore a GEDCOM tree

Both apps read UTF-8 GEDCOM 7.0 files, including the 7.0.18 specification
(`HEAD / GEDC / VERS 7.0` or a numeric 7.0 patch version). They start on the
first individual. Select a parent or grandparent to move up the tree, a child
to move down, or Back to retrace your steps. Both canvases show the connected family, with parents above their children. The fictional Bennett–Lin example has 36 people in 17 family records. Try searching for `林志遠`,
`Zhiyuan Lin` or `Daniel Lin` to open the same person. His children, Zoë Mei
Bennett-Lin and Émile Jun Wei Bennett-Lin, also have Chinese names.

The bottom toolbar shows the active choice in each group:

- **View** switches between **Tree** and **Fan** without changing your filter or trace.
- **Filter** shows **All**, **Bloodline**, or a named list. Open **List** at
  the bottom and choose a list to apply it. Choose **All** to clear the filter.
- **Trace** highlights the **Paternal** or **Maternal** line. Choose **Off** to stop.

Choose **List → Manage lists** to see your lists and create one. Choose
**Edit** to see members, remove people, rename the list, or search for people
to add. Choosing an empty list opens its editor.

From a person's profile, choose **Add to list…** to add them to one or more
lists or create a new one. Existing memberships are marked **Added**. This
keeps your current filter in place. Lists are saved locally per tree.

Tree shows every list member, including disconnected people. Fan shows only
members connected to the center through visible parent or child links.

Bloodline shows the selected person and all their direct ancestors and
descendants. Select another person to follow their bloodline. The view follows
birth and unspecified parent links, skips adoptive, foster and disputed links,
and shows each person once in Tree.

Fan places
the selected person in the center. The upper fan shows parents, grandparents
and great-grandparents. Partners sit directly below the center, followed by
children, grandchildren and great-grandchildren. Children with no matching
co-parent have a separate section. In **All**, owners and admins can select an
empty parent, partner or child wedge to create a person or link an existing one. Each wedge follows a recorded parent connection;
a shared ancestor can appear in more than one branch. Click a wedge to
inspect details, double-click to center the fan on that person, or use
**Back** to return. Returning to Tree
keeps your manually arranged cards in the same connected family.

**Map** shows the latest dated Residence event without an end date for each
person with no recorded death. An undated residence is used if no dated one
qualifies. Select a row to highlight its location or open the person's profile.
GEDCOM coordinates take priority. Otherwise, enter a city and region or country
(e.g. `Portland, Oregon`) to match an approximate city center. Ambiguous and
unknown places remain listed as unmapped. Lookups stay on the device using
public-domain Natural Earth data (regenerate with `python3 scripts/world.py`).

On the web, **Switch trees** lists your active trees and trees shared with you.
Search by title or ID and select a row to open it. The current tree appears
first. **Add Bennett–Lin example** appears separately if you do not already
own that original. On desktop, select **Open example** in Trees.
Older saved examples keep their edits.

- James Bennett and Amina Diallo had twins, Malik and Noor. After their
  divorce, James married Helen Foster and they had Clara.
- Clara and her half-brother Malik married siblings, Zhiyuan and Yijun Lin.
  Their children are cousins through both sides. Malik and Yijun also had twins.
- After Helen and James divorced, Helen married Sofía Álvarez, whose first
  husband Mateo had died. Their adopted child Kai has four recorded parents.
- Clara and Zhiyuan fostered Leila Haddad. Compare her full profile with her
  maternal line to see how a foster household differs from birth parentage.

Press **Ctrl+K** (or **Cmd+K** on Mac) or choose **Find person** in either
app. Type a name, initials, or letters in order: `bnnt` finds Bennett. Search
covers display names, other names, family codes and locations across all branches. Record IDs and birth dates also work. Use ↑/↓ and
Enter or click a match to center it and open its details. Escape cancels.

Select a card to open **Person details**. The panel shows the GEDCOM record ID,
birth and death information, and links to parents and children. Close it to
expand the canvas. Selecting another person opens it again. On narrow web
screens the panel sits below the canvas.

- Drag the background to pan, drag a card to reposition it, and scroll to zoom
  around the pointer. Select a card for the person's profile.
- **Fit tree** shows the connected family. **Center** returns to the selected
  person at reading size. **Reset** restores automatic card positions.
  On desktop, **Rotate** switches the tree between top-to-bottom and
  left-to-right. It also restores automatic card positions.
- **All people** searches by name, code or place across disconnected branches.
  Switching branches resets the layout. Manual changes are temporary.

### Optional family numbering

As an owner or administrator, open **Codes** beside **Find person**. For your
first register, search for a founder and choose **Start**. Choose a partner,
name the register and save. Use **New register** to add another one.
**Edit register** opens the founder’s settings. Select a name to jump to that
person, or **Edit** to manage their codes and sibling order. The **Needs review**
filter shows discrepancies and missing calculations. **Calculated only** shows
codes you can record. Saving or canceling returns you to the register.

The founders’ shared children start at A (or another chosen letter); subsequent generations include all children of
each descendant across partnerships. Partners receive no code through marriage.
For `A1-B3-C2s1`, the selected person is child two and son one. Only the final
segment includes a sex suffix. Press **⌘K** (Ctrl+K on Windows/Linux), type a recorded or calculated code
such as `A1-B3-C2s1` or `a1b3c2`, and press **Enter**. A partial path lists
matching relatives with the person at that path first. Up to 16 registers are calculated per tree.

Birth order and same-sex sibling order are independently editable. Existing
`Birth order: 2` and `Same-sex sibling order: 1` notes from the converter are
recognized on load; edits persist them as private structured fields. Explicit
orders take priority, then distinguishable birth dates, then GEDCOM `CHIL`
positions within one family. New imports preserve `@VOID@` gaps. Old imports
without structured positions may need manual order where dates are missing.
Order overrides apply to the person across registers. Ambiguous descent paths
require review.

**Use calculated** records the displayed calculation and retains the previous
reference. **Keep recorded** acknowledges that calculation until it changes.
Changes to the tree recalculate codes without rewriting recorded references.
The web **Codes** window lists people needing review and
exports a private GEDCOM 7 numbering extract. It includes names, sex, birth dates,
parent and partner links (up to two parents per person), orders and registers.
Keep the original file for other facts, relationship details, notes and media.

The extension URI for each tag is `https://branchfolk.com/gedcom/7/` followed by
the tag including the underscore. `INDI._BFBIRTH` and `INDI._BFSEX` are positive
decimal ranks. `INDI._BFNUM` on the first founder holds a JSON definition, e.g.
`{"id":"r1","name":"Family register","partner":"@I2@","algorithm":"generation-v1","start":"A"}`.
`partner` is a file-local XREF. Recorded codes use `INDI.REFN` with the register
name in `TYPE`, stable ID in `_BFID`, acknowledged calculation in `_BFKEEP` and
prior codes in repeated `_BFOLD` fields. An unlinked `REFN` can match a unique
register by `TYPE`. Calculations are derived locally and never run imported code.

### Maternal and paternal lines

Select anyone, then choose **Maternal** (purple) or **Paternal**
(gold). The tree highlights the direct line and the sidebar counts generations
from the selection. Click a relative to trace from them. In the unfiltered Tree, use the **eye** to
hide or restore other relatives, preserving card positions. Switch lines
directly or choose **Stop tracing**.

Both tracing modes highlight ancestors and descendants together. **Maternal line**
follows mother–child links in both directions; **Paternal line** follows
father–child links. All children on those links are included, regardless
of their recorded sex. Grandchildren are highlighted only when the next
link follows the same parent role. For example, select James Bennett for
his father and children, or Clara Bennett for her mother and two birth children.

An asterisk marks a parent inferred from a GEDCOM `WIFE` or `HUSB` role
when sex is missing or unknown. The example demonstrates inferred parent links.
Traces stop at ambiguous, inaccessible or repeated parents and exclude explicit
non-birth, adoptive and disputed links. Unspecified pedigree can include
social relationships. These paths can guide mtDNA or Y-DNA research; they
cannot confirm genetic inheritance or DNA matches.

Restart both apps and reload the browser after upgrading. Existing imports
are reindexed from stored originals, preserving edits, IDs and pending changes.
Sync older offline copies again to receive maternal links.

### Local web app

After [setup](#run-from-source), start the server from the repository root:

```sh
bun run dev:web
```

Visit http://127.0.0.1:3070. On first launch, run `cat .family-data/setup-code`
in a second, private terminal at the repository root and enter that code to create the administrator. You can
also configure `FAMILY_SETUP_CODE` (at least 20 bytes) before first startup.
The code stops working after setup. Then choose **Import & save**. Search by name, record
ID or birth date. Search includes people outside the displayed family.
The automatic layout places older generations above younger ones. Arrows
run from parent to child. The layout alternates between grouping siblings
and centering parents over their children. Right-angle connectors use the
space between generations and reroute around cards as you drag them.

- Drag empty space to pan or drag a person to reposition their card. Select a
  card to see its details without moving the canvas. Card positions are temporary.
- Scroll or pinch to zoom. Click or drag the minimap to jump across the family.
  Select the zoom percentage to fit the whole family.
- The upper-right controls center the selection, reset the layout, and hide
  or show the profile. Home returns to the first person.
- With the canvas focused, use arrow keys to pan, +/− to zoom and F to fit.

The server listens on 127.0.0.1 (set `PORT` to change the port). It serves
the browser assets and imports up to 32 MiB directly in Blood. Use **Switch
trees** to reopen a tree, or bookmark the URL with its tree ID. The example
is saved on first use. Identical imports reopen the same tree with all edits.
A changed source file is a new tree. Loose media folders stay in the browser;
use GEDZIP to store photos and other attachments with the tree.

### Storage and HTTP API

The server uses `FAMILY_DATA` (default `.family-data`). Desktop uses
`FAMILY_DESKTOP_DATA` (development default `.family-desktop`; installed app
default `~/Library/Application Support/Branchfolk`). Keep each folder private:
the databases contain personal information and original files in plaintext.
Back up each directory with the corresponding app stopped.

Each local store uses SQLite transactions. Trees, people, family units, media objects
and changes have stable UUIDv7 IDs. GEDCOM IDs stay alongside them. Relationships
use indices into the ordered person records. Identical source files reopen the
same import per owner. Each new import preserves the original bytes.
During first administrator registration, the server imports legacy source and
JSON journal pairs into that account, verifies their digests and replays edits.
Keep a backup before upgrading. The legacy files remain untouched. Old digest
bookmarks resolve for the owner. Recreate sharing through the web interface.

- `GET /api/trees` lists saved IDs, titles and revisions.
- `POST /api/trees` takes raw GEDCOM or GEDZIP bytes with a percent-encoded
  `X-Filename` header. `POST /api/example` opens the demo.
- `GET /api/trees/{id}` returns the same snapshot as import: ID, title,
  example flag, revision and the current tree including edit permissions.
- `POST /api/trees/{id}/rename` takes JSON such as
  `{"revision":0,"id":"@I2@","name":"James Bennett"}`. The server checks
  grants and the current revision in the transaction. Success returns the
  committed change. A denied edit returns 403. A stale revision returns 409;
  reload the latest snapshot and review the edit before retrying.
- `POST /api/trees/{id}/details` takes `revision`, person `id` and a complete
  `details` object with strings `name`, `birth`, `birthplace`, `death`,
  `deathplace` and boolean `deceased`. Dates support GEDCOM text. Updating
  all fields is one revision with the same checks as a rename. Both forms
  send `extended: true` with `sex`, `names`, `fields`, `birth_fields`,
  `death_fields` and personal `events` in the details object. A legacy
  six-field edit preserves the other records. Setting `snapshot: true` on
  the request returns the updated, permission-filtered tree. Owners and
  admins can also send `links` (`other` UID, `relation`, `pedigree`, `remove`)
  and `couples` (`index` of a shared event or `partner` UID, `event`,
  `remove`), with or without `details`. The request succeeds or fails whole.
- `POST /api/trees/{id}/people` accepts a revision and an addition with a
  UUID key, relation, anchor and the same details object. A standalone
  person has relation `person` and an empty anchor.
- `GET /api/trees/{id}/changes` returns the ordered edit history to tree owners and admins
  with revisions, actors and GEDCOM record IDs. Revisions start at zero
  for each tree and advance once per accepted edit.

The production web origin is **https://branchfolk.com**. Set
`FAMILY_PUBLIC_ORIGIN=https://branchfolk.com` on the Blood server behind
a trusted HTTPS reverse proxy on the same host. Preserve the original
`Host: branchfolk.com` and `Origin` headers. The standalone listener stays
on loopback. Cloudflare exposes the internal container port to the Worker. Public sessions use Secure, HttpOnly, host-only cookies.
Leave this variable unset for local development. POST requests require
the exact configured origin. Desktop sync uses
`GET /api/sync/trees`, `POST /api/sync/tree` and `POST /api/sync/publish`.
These endpoints require a device token approved for sync.

### Accounts and sharing

Use **Sharing → Invite someone**, choose a username, role and scope, and send
the single-use code privately. It expires after seven days. New users choose
**Use invitation**; existing users accept codes in account settings. Saving
settings revokes other sessions, including linked devices. The first server
administrator can disable or enable accounts under **Manage accounts**.
Open **Admin** in the web header to search all server trees by title, owner
or ID, rename them, or archive and restore them. Server administrators see
catalog metadata and counts. Reading family records still requires membership.
Archiving suspends server access, invitation use and sync while preserving
records and memberships. Existing offline copies remain on devices. Restoring
a tree resumes access under the previous permissions.

Only archived trees offer **Delete**. Check the tree name, owner and ID,
then choose **Permanently delete** to remove the tree and its related data
from the server database. This cannot be undone. The administrator audit
log, offline copies, backups and pre-migration rollback files remain.

- Owners and tree admins can manage members and review suggestions. Only owners
  can appoint or remove admins. Owners retain access.
- Viewers see the selected people. Editors can save profile changes within
  both read and edit scopes. Contributors submit changes for review.
- Combine individual people, ancestors, descendants and family units. The
  server filters links and media before returning a snapshot. Shared objects
  linked to hidden people are withheld. Permissions apply on every request;
  revoking access cannot erase data already delivered.
- Owners and admins can sync. For other members, enable **Allow offline copies
  and sync** in Sharing. Read, edit and media limits still apply. Contributors
  submit suggestions in the browser.

Local passwords use salted PBKDF2-HMAC-SHA256 (600,000 iterations). Web sessions
last seven days and use HttpOnly, SameSite=Strict cookies. Blood's pre-release crypto is unaudited.

### Connect an MCP client

#### Local trees in the Mac app

Open **Branchfolk → Settings…** (⌘,) and copy the command for Claude Code,
Codex or OpenCode into Terminal. Each command adds `branchfolk-local` for
your user account. For other clients, copy the executable path from **Manual
setup** and choose stdio. For example, with Branchfolk in Applications:

```json
{
  "mcpServers": {
    "branchfolk-local": {
      "command": "/Applications/Branchfolk.app/Contents/MacOS/branchfolk-mcp"
    }
  }
}
```

Use the helper inside the running copy of the app. No account, token, separate
Bun installation or network connection is required. Branchfolk opens a
user-only Unix socket at startup. Each connection prompts on the Mac: choose
**Deny**, **Allow Read Only** or **Allow Profile Edits**. Only approve a client
you started and trust with family data, including its AI provider. Quit the
app or disconnect the client to end access. If the client started first,
reconnect after opening Branchfolk.

Run `list_trees` to see all unlinked local trees. The four browsing tools
below are available with either permission. Edit access adds `update_person`;
changes use the desktop edit queue. Reopen an already displayed tree to see
external edits. Linked imports and downloaded copies use the web setup below.
Restricted `FAMILY_USER` or `FAMILY_PERMISSIONS` sessions disable desktop MCP.

For `bun run dev:desktop`, use the absolute path to the helper inside
`dist/Branchfolk.app` and set the client's `FAMILY_DESKTOP_DATA` to the same
absolute data directory as the app (by default `.family-desktop` in the checkout).

#### Synced trees via the web API

The Branchfolk MCP server runs locally over stdio and uses the web API.
It works with trees shared with your account, including trees you can only
view. Local-only Mac trees are outside its scope.

1. Run `bun run setup` in the checkout, or `(cd apps/mcp && bun install --frozen-lockfile)`
   if you only need the MCP client dependencies. For a local API, start
   `bun run dev:web` separately.
2. Sign in to that Branchfolk server. In **Account settings → MCP access**,
   create a **read-only** token for browsing or an **edit** token for updates.
   Copy it immediately. Creating a new token invalidates the previous one.
   Tokens expire after 30 days. Choose **Revoke MCP access** to disconnect sooner.
3. Configure your MCP client to start Bun with the absolute path to
   `apps/mcp/server.ts`. Set `BRANCHFOLK_MCP_TOKEN` through the client's secret
   store or private environment. Keep the token out of chat, repositories and
   shared configuration. Only connect trusted clients: the client and its AI
   provider may receive family information.

Example client configuration (adapt the secret placeholder to your client):

```json
{
  "mcpServers": {
    "branchfolk": {
      "command": "bun",
      "args": ["/absolute/path/to/branchfolk/apps/mcp/server.ts"],
      "env": {
        "BRANCHFOLK_URL": "http://127.0.0.1:3070",
        "BRANCHFOLK_MCP_TOKEN": "<private token>"
      }
    }
  }
}
```

Use the HTTPS origin of your Branchfolk installation for a remote connection.
HTTP is allowed only on loopback. The API must include the MCP access update.
If Bun is outside the client's PATH, use the full path from `which bun`.

| Tool | Use |
| --- | --- |
| `list_trees` | Find accessible tree IDs, titles, roles and revisions. |
| `get_tree` | Pass `treeId` to browse visible people and family links by stable person ID. |
| `search_people` | Pass `treeId` and `query` to find names, aliases, family codes, places or GEDCOM IDs. |
| `get_person` | Pass `treeId` and `personId` to read a profile, events, relatives, access and revision. |
| `update_person` | With an edit token, pass `treeId`, `personId`, the last `revision` and a `changes` object. |

Lists return `items`, `total` and `nextOffset`. Pass `nextOffset` as `offset`
until it is null. The default `limit` is 25, maximum 100.

Read the person before updating. For example, `changes` can be
`{"birthplace":"Portland, Oregon"}`. Allowed fields are `name`, `birth`,
`birthplace`, `death`, `deathplace` and `deceased`. An empty string clears
an optional field. Set `deceased` to true when adding death details.
Changing a date or place clears dependent attributes such as the old
coordinates. A stale revision requires a fresh read and review of the change.

Every call checks the current membership and person-level grants. Viewers
cannot write. Contributors submit a suggestion for review; a new suggestion
replaces their pending suggestion for that person. Editors can update only
people in their edit scope. Owners and tree admins can update any person
in that tree. MCP grants no management, relationship editing or media access.

### Google sign-in (optional)

Create an OAuth client of type **Web application** in Google Cloud. Configure
the consent screen and add test users while the app is in testing. Register
the exact redirect URI for each environment (prefer separate clients):

- Local: `http://127.0.0.1:3070/oauth/google/callback`
- Production: `https://branchfolk.com/oauth/google/callback`

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the Blood server's
environment and restart it. Keep the secret out of web assets and source
control. The production proxy must forward the callback and API routes,
preserve Host and avoid logging callback query strings.

Create the first administrator with the setup code and a password. Existing
users choose **Account settings → Link Google account** and confirm their
password. Invited users can choose **Use invitation → Join with Google**
with their invited username and single-use code. These accounts depend on
Google access and cannot disconnect Google. Keep credentials configured
while any Google-only accounts exist.

The server uses authorization code flow with PKCE and a ten-minute,
single-use browser challenge. It checks verified email status and identifies
users by Google's stable subject ID. Matching email addresses never link
accounts automatically. Google tokens are discarded after verification.
Run `sh apps/server/test-google.sh` for an isolated mock-provider test.

### Offline desktop

Launch without a file to reopen the last tree you used. Click **Trees** in the
footer to switch trees. The last opened tree appears first and is highlighted
even after **Close Tree**, which leaves the picker open on the next launch.
Local trees need no login. Opening a file or passing `--tree ID` overrides the
saved selection.

- **New Tree** asks for a tree name and the first person’s full name. **Create Tree** saves it on this Mac.
- **Import Tree** opens a file chooser for GEDCOM or GEDZIP. Importing identical content reopens the saved tree with its edits.
- **Close Tree** returns to the picker. **Open** reopens a saved tree.
- **Delete Tree** → **Delete permanently** removes the selected local tree, including edits and attachments. Original files and server trees stay intact. For a linked tree, close it and use **Remove copy** first. New and delete controls are available only in unrestricted local mode.

Run `dist/branchfolk --list` to list local tree IDs and `dist/branchfolk --tree ID`
to reopen one without the import file. Loose media still needs its folder.
Select **Edit details → Save**. A transaction updates the person,
records the revision and queues an operation with the previous person version.
A stale profile must be reopened. The pending count survives restarts.

By default the local user owns imports. For the optional local edit restrictions,
launch with `FAMILY_PERMISSIONS="$PWD/permissions.example.json" FAMILY_USER=branch dist/branchfolk`.
The example also defines owner, individual and guest. The file uses source
digests and GEDCOM IDs. Local policy is a convenience for trusted devices;
anyone with filesystem access can read local data.

Branchfolk automatically uses this server’s saved Keychain login, including
when you open a file directly. A new library verifies an unfamiliar login
with the server in the background. If macOS needs permission,
click **Use saved login**. For a trusted build, enter the login keychain
password in the macOS dialog and choose **Always Allow**. The item is named
**Family Blood desktop** for compatibility. Rebuilding an ad hoc signed app
can change its signature and require fresh approval.

On macOS, **Link account** opens the server in your browser. Compare codes,
approve within three minutes, then select trees or **Skip for now**. **Use saved login**
retrieves a 30-day device token from Keychain. Disconnect and link again to
upgrade an older identity-only login. If macOS declines to save it, the link stays active in memory for this session. Error `-25308` means macOS disallowed interaction. Click **Retry save** in the foreground on your Mac.
This checks the default Keychain, asks macOS to unlock it if locked, then adds or updates
the entry directly. Some terminal sessions can display windows but cannot show Keychain
prompts. From the workspace root, run `apps/desktop/run.sh` to open a new instance through
macOS LaunchServices in the graphical login session, then link again. The launcher
forwards `FAMILY_SERVER`, `FAMILY_USER`, `FAMILY_PERMISSIONS` and `FAMILY_DESKTOP_DATA`.
**Disconnect** revokes the temporary session without deleting a previous saved login.
Desktop links to **https://branchfolk.com** by default, including when opened from Finder.
For local development, launch with `FAMILY_SERVER=http://localhost:3070 apps/desktop/run.sh`.
The app uses `127.0.0.1` for localhost so browser approval and saved logins use the same origin.
You can also set `FAMILY_SERVER` to another HTTPS origin. Approval alone transfers only the list of eligible trees.

### Syncing trees on macOS

A green chain beside the account means a desktop is linked. The desktop
spinner shows an active transfer in the Trees header or status bar. On the
web the spinner tracks browser tree loads and saves; the chain reflects an
active desktop sync session when the page loads or regains focus.

Open **Linked: username · Trees** to manage copies. Select trees and click
**Sync selected trees** to send pending profile edits and attachments and download changes.
While the desktop app is open and connected to an account, it checks every
30 seconds for pending edits in that account’s linked trees and downloaded
copies. It syncs one pending tree per check, including copies you have switched
away from. Checks wait while editing, managing trees or transferring files.
Connection failures retry automatically. A conflict or access error pauses
that tree for manual review. Unchecking a tree skips the manual run only.
Use manual sync to download remote changes when there are no pending edits.
Use **Open** to
work from an existing copy. At startup, Branchfolk checks the saved Keychain
login for this server and lists matching synced trees under **Offline Copies**
without waiting for the network. If the last tree was a saved copy, it opens
with pending edits intact. If unavailable, the picker opens instead. Use
**Refresh** to see available server trees. Session-only logins require reapproval
after quitting. **Remove copy** deletes the cached snapshot; local imports
remain. Disconnecting does not erase offline data.

- Choose **On demand** to fetch attachments when opened, or **All files
  offline** to save available server attachments with a tree. Desktop reuses
  unchanged files and fetches missing attachments individually. A failed
  download leaves the previous offline snapshot intact. Linked GEDZIP files
  remain available from the original import in either mode.
- For an identical original owned on both sides, choose **Link existing tree**
  to share edits. Otherwise the download stays separate. For a new local import, choose
  **Create & sync** under **On this Mac** when linking or later in Trees.
  **Confirm & sync** creates the server tree, links it to the local import,
  and syncs pending edits. If the original is archived, a server administrator
  must restore it in **Admin → Server trees**. Click **Refresh** on desktop
  and sync the existing link or choose **Link existing tree**.
  Creation uploads the complete original GEDCOM or GEDZIP,
  including embedded files. External files beside a GEDCOM stay local.
- If sync pauses for a profile conflict, open **Trees → Resolve conflicts**
  on the affected tree. A conflict during manual sync opens the comparison
  automatically. The Mac fetches the latest server copy without replacing
  your pending edits. Changes made on only one side are preselected.
  Choose **This Mac** or **Server** for each difference, or **Keep mine**
  or **Keep server** for a whole profile. Each timeline, recorded names list,
  and set of notes and sources is selected as a group.
- **Resolve & sync** sends the choices along with other pending changes for
  the tree and resumes the sync. **Back to Trees** discards the choices and
  keeps your drafts. If either copy changes during review, compare again.
  Trees synced earlier in the same run remain saved. Publishing the original
  and syncing edits are separate steps; if interrupted, link the matching import.

### Multimedia and GEDZIP

Choose **View → Media** to scroll through the current selection’s files
from oldest to newest. Click a file to preview it. The timeline uses linked
event dates first, then years in titles or filenames. It labels files grouped
by a person’s birth year and puts undated files last.

Choose **Person details → Multimedia → Attach media** on macOS or web.
Select one image, audio clip, video, PDF or text file (up to 8 MiB). Tree
owners and admins can attach files. Editors need media access and both
read and edit permission for the person. People with access to the person
and their media can download the original, including embedded metadata.

Desktop copies the file into its local database. You can move the source
afterward. Manual sync sends all queued files, one at a time.
Automatic checks send one pending file per tree visit every 30 seconds. A retry with the same person, filename and contents
does not create another attachment. An older server cannot acknowledge
uploads, so update both the server and app. **Link media folder** only
resolves existing GEDCOM references and never uploads that folder.

Select **James Bennett** to see his portrait, audio clip and reunion invitation.
Tree cards use the first readable image linked directly to a person. Family
and event photos appear in Person details. Click a photo there to enlarge it
in the browser or open it in Preview on macOS. Desktop keeps up to 64
thumbnail candidates at once, prioritizing the selected person.

The fictional demo uses stock portraits from Unsplash
([James](https://images.unsplash.com/photo-1500648767791-00dcc994a43e),
[Clara](https://images.unsplash.com/photo-1494790108377-be9c29b29330)). Multimedia appears in **Person details**.
Both apps follow GEDCOM 7 `OBJE` pointers on individuals, families and their
nested events. A family attachment appears on all linked parents and children.
Each object can contain several `FILE` entries. Link titles take precedence
over file titles. The reader retains `FORM` and `MEDI` metadata.

- **GEDZIP (.gedzip or .gdz):** Choose **Import & save** on the web or
  open the archive on desktop. No manual extraction or folder linking is
  needed. A root `gedcom.ged` takes priority. Otherwise include exactly one
  `.ged` or `.gedcom` file anywhere in the ZIP. Use exact, case-sensitive
  media paths relative to that file. For example, in `Family/Tree.ged`,
  `1 FILE media/Family%20photo.jpg` references `Family/media/Family photo.jpg`.
  Stored and deflated archives are supported.
  Limits: 10,000 entries, 32 MiB per entry, 64 MiB expanded and 128 MiB
  compressed (32 MiB web upload limit). Encrypted archives are unsupported.
- **Loose .ged:** Keep media beneath the folder containing the GEDCOM.
  On the web, choose **Link media folder** in a person's multimedia section
  and select that containing folder. The browser reads those files locally.
  On macOS, the desktop app resolves paths relative to the GEDCOM and rejects
  symbolic links in media paths.
- The browser previews compatible images, audio and video and provides
  downloads, including PDF and text. Desktop **Open** uses Preview,
  QuickTime Player or TextEdit. Bundled desktop media opens from a private
  temporary directory removed when the viewer exits normally.
- Remote URLs, absolute paths, parent traversal and unknown extensions are
  displayed as unavailable. Codec support depends on the browser or viewer.
  Crop regions and alternate translations are not applied.

### Import scope

- The shared reader resolves `INDI` and `FAM` records via `FAMC`, `FAMS`,
  `HUSB`, `WIFE`, and `CHIL`. It merges repeated links, skips void pointers,
  and counts unresolved references. Records without IDs get local labels.
- **Overview** shows the editable display name, imported names and name parts,
  the first profile note, personal facts and dated milestones. Nicknames, other names
  and translations are searchable. The original spelling and name type remain
  available when someone changes the display name.
- **Timeline** includes individual and family events, occupations, residences,
  religious milestones, education, migration, burial, custom `EVEN` and `FACT`
  descriptions, dates, ages, witnesses, causes, agencies, addresses, place
  translations and coordinates. Dates retain their original text. Ordering uses
  the first four-digit year and recognized GEDCOM month/day; undated items
  follow dated ones. Map links send coordinates to OpenStreetMap only on click.
- **Family** links parents, children, partners, siblings and associates. Family
  metadata keeps membership roles, pedigree, parentage status, adoption side
  and family events. The profile also lists siblings who share a visible parent.
- **Media** shows linked files and attachment controls. **Sources** and **Notes**
  show imported source titles, pages, evidence quality, transcriptions, inline
  notes and shared notes on people, names and events. The server reserves these
  texts and external identifiers for tree owners and admins. Review sharing
  settings before granting access: imported addresses and locations are visible
  with the person, and GEDCOM `RESN` is not a Branchfolk permission.
- **Edit details** and **Add person** open a wide editor with sections for
  basics, names, the timeline, and notes and sources. On the web it also has
  **Family**. Timeline, Notes and Sources in the sidebar have shortcuts to add
  or edit entries. Nothing is written until you save. Tree owners and admins
  can edit private fields. Witnessed events can be edited but not removed.
  The profile limit is 512 KiB, with 128 KiB per attribute.
- The web editor converts dates such as `April 14, 1988`, `about 1900` or
  `1900–1910` to GEDCOM. Ambiguous dates such as `3/4/1950` stay as typed.
- On the web, **Family** links existing people, unlinks them, and marks parents
  as birth, adoptive or foster. Edits to a marriage or another shared event
  appear on both partners. These changes require a tree owner or admin: they
  affect other people and can change who a branch-based share includes.
  Remove a couple’s shared events before unlinking them. Desktop shows shared
  events read-only and receives relationship changes on sync.
- A new child can include the other parent, and a new sibling can include
  shared parents. Update the server before syncing these from desktop; an
  older server is refused and the addition stays pending.
- Extra fields use ordered JSON objects with GEDCOM paths, labels and values inside
  the existing SQLite/D1 JSON text records. No database-specific JSONB encoding
  is required. Shared note and source expansion is bounded at 16 MiB per import;
  additional references retain their pointers.
- Desktop and local servers preserve the exact input in `originals` unless
  stored externally. Cloudflare uses private R2 for the original GEDCOM or
  GEDZIP. Existing imports with originals are reindexed on upgrade. Reindexing
  keeps edits, pending operations, media and stable IDs. Downloaded replicas
  receive new fields on sync; raw imports are never sent as scoped snapshots.
- The reader does not validate the entire GEDCOM specification or convert older
  versions. Unsupported fields remain in the original import.
- Duplicate individual/family IDs, missing headers or trailers, and families
  with more than 16 linked partners are rejected.

## Development

Run these from the repository root on an Apple silicon Mac with macOS 15+,
Xcode Command Line Tools, Blood 0.0.22, Bun, Node 24+ and Python 3. Install
Docker with Linux AMD64 support for Cloudflare builds and deployments.
The scripts select the Blood version used by `package.lock` and the container.
If your default Blood is newer, install the pinned compiler with
`blood toolchain install 0.0.22` and set `export BLOOD_TOOLCHAIN=0.0.22`
when running Blood commands directly.

```sh
bun run setup            # check prerequisites and fetch locked dependencies
bun dev                  # start the server and open the app against it; Ctrl-C stops the server
bun run dev:web          # just the local server, http://127.0.0.1:3070
bun run dev:desktop      # just the app, using FAMILY_SERVER or https://branchfolk.com
bun run build:desktop    # dist/Branchfolk.app and the direct CLI dist/branchfolk
bun run build:web        # local server and Cloudflare build
bun run build:all        # both targets
bun run test:all         # Blood, JavaScript and HTTP integration tests
bun run verify           # tests, Blood checks, app build/smoke test, Worker type checks
```

To launch the desktop app with a file from the repository root:

```sh
apps/desktop/run.sh "/path/to/family.ged"
apps/desktop/run.sh "/path/to/family.gedzip"
```

Omit the file argument to resume the last tree or open the picker. The launcher checks for
changes on every run and uses Blood's build cache.

To render the example directly, run `mkdir -p dist/screenshots` then
`dist/branchfolk --preview-example` or `dist/branchfolk --preview-example --command`.

### Changesets and GitHub release notes

For each user-facing change, run `bun run changeset` and commit the generated
`.changeset/*.md` file with the change. Choose patch for fixes, minor for new
features or major for breaking changes. Write a short public summary without
family data. One note can cover several commits. For example:

```sh
bun run changeset --patch branchfolk -m "Keep the fan chart centered after adding a relative."
bun run changeset:status
```

Local `bun run setup` installs a nonblocking pre-commit reminder when Git uses
the default hooks directory and no pre-commit hook exists. It never stages files.
Skip notes for internal work that doesn't affect users.

Before tagging a release, run `bun run release:version` once. Changesets bumps
the root version, writes `CHANGELOG.md` and removes the consumed notes. Review
`bun run release:notes`, then commit the version, changelog and note deletions
together. Tag that commit as `v<version>`. The desktop publisher uses the
latest changelog entry and installation instructions for the GitHub release.
It stops if notes remain pending or the changelog doesn't match the version.

### Desktop distribution

`bun run package:desktop` creates an ad hoc signed release build for local
testing under `dist/local/<version>/`. Open the DMG and drag Branchfolk to
Applications. The installed app stores trees in
`~/Library/Application Support/Branchfolk/`. The development launcher keeps
using `.family-desktop/` in this checkout. Opening a bundle directly from
Finder uses Application Support. Set `FAMILY_DESKTOP_DATA` to override this.
No existing trees are moved.

For notarized releases with automatic updates, use a **public GitHub downloads
repository** with an initial commit. Keep family data out of GitHub.
Reserve the downloads repository's latest release for Branchfolk: Sparkle
reads `releases/latest/download/appcast.xml` there.

On the signing Mac, install a Developer ID Application certificate with its
private key. Sign in with GitHub CLI (`gh auth login`), configure Apple
credentials interactively, and create the Sparkle signing key once:

```sh
security find-identity -v -p codesigning
xcrun notarytool store-credentials branchfolk
bun run keys:desktop
export APPLE_SIGN_IDENTITY='Developer ID Application: Your Name (TEAMID)'
export APPLE_NOTARY_PROFILE=branchfolk
export BRANCHFOLK_RELEASE_REPO=owner/branchfolk-downloads
```

Back up the Sparkle private key securely from Keychain. Reuse the same key,
Apple team, bundle identifier and downloads URL for future updates. Never
commit credentials. Prepare the release with Changesets as described above
(stable `major.minor.patch`, minor and patch 0–99). The internal bundle
version adds one to the major component so it is positive even before 1.0.

```sh
bun run release:desktop                     # verify, sign and notarize; no GitHub upload
bun run publish:desktop --confirm-publish   # build the release and publish it as v<version>
```

Both commands submit the app and DMG to Apple, staple the tickets and
produce a versioned DMG, SHA256SUMS and signed appcast in
`dist/releases/<version>/`. Publish runs the entire process, so you can
use it directly. Only these three files are uploaded. The distribution
build asks for permission to check for updates automatically and adds
**Check for Updates…** to the app menu. The local package has updates disabled.
Test updates from an older installed release before announcing a new one.

### GitHub Actions

The Branchfolk workflow checks pull requests and main on a hosted Mac.
Publishing is opt-in. Configure the following in the source repository:

- After the first local Cloudflare deployment, set the `CLOUDFLARE_API_TOKEN`
  secret in the `production` environment. Restrict it to `main`, require
  reviewers, and set the repository variable `ENABLE_WEB_DEPLOY=true`.
  Run the workflow manually on main with **production** selected to deploy
  after verification and environment approval.
- For desktop releases, use a dedicated trusted Apple silicon runner labeled
  `branchfolk-signing` with the tools above, an unlocked signing Keychain and
  the same Sparkle key. Limit the runner to trusted workflows. Protect `v*`
  tags and require reviewers for the `desktop-release` environment. Set
  its three variables from the exports above and a `DOWNLOADS_TOKEN` secret
  with contents write access only to the downloads repository. Enable
  `ENABLE_DESKTOP_PUBLISH=true` at repository level. Push a protected tag
  matching `v<version>` to publish. Keep this disabled for local-only signing.

### Private Cloudflare R2 storage

Cloudflare Containers use the private R2 binding through an outbound
intercept without S3 keys. For standalone Blood servers, create a
private R2 bucket and a bucket-scoped Object Read & Write token.
Pass the following environment variables to the **Blood server process**.
Use Cloudflare secrets for the credentials; never put them in the browser,
source code, container image, or desktop app.

- `R2_ACCOUNT_ID` — Cloudflare account ID
- `R2_BUCKET` — private bucket name
- `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` — S3 API credentials
- `FAMILY_REQUIRE_R2=1` — require remote storage (set in the Cloudflare image)

The server uses libcurl's AWS SigV4 support with the default R2 S3 endpoint
and `auto` region. No public bucket URL or CORS rule is needed. On Linux,
install libcurl development headers and CA certificates. The server requires valid R2 settings when
`FAMILY_PUBLIC_ORIGIN=https://branchfolk.com` or `FAMILY_REQUIRE_R2=1` is set.
With all R2 settings and the public origin unset, local development uses SQLite.

New attachments, embedded GEDZIP media and the complete immutable GEDZIP
are private R2 objects under `attachments/`. Only projected media can be
downloaded. The original archive (key: SHA-256 of `archive:<tree UUID>`)
can contain unreferenced files and private records and is never served by
the media route. Cloudflare also stores plain GEDCOM originals in R2.
Standalone servers keep plain originals in SQLite. Keep the same bucket and back up both stores together. Archiving
blocks reads. Permanent deletion queues removal after commit, with retries
at startup and on admin tree actions.

**Before enabling R2 on an existing server database**, back up
the database. At startup the server copies existing inline attachments and
GEDZIPs to R2, verifies the attachment and archive contents, then retires
their inline rows in one database transaction. Existing loose media folders
remain local. Failed uploads can leave unreferenced objects in R2; a database
rollback cannot undo writes to external storage.

For an isolated test against Miniflare's S3 endpoint, install the locked Bun
dependencies in `infrastructure/cloudflare` and run
`sh infrastructure/cloudflare/test-media.sh` from the workspace root.
This uses disposable credentials and a temporary build, with no live bucket.

### Deploy the API and UI to Cloudflare

Use Bun, Node 24+, Python 3, Docker with Linux AMD64 support, and a
Cloudflare Workers Paid account with Containers, R2 and Secrets Store.
Run from the repository root. After `bun run setup`, authenticate once
with `(cd infrastructure/cloudflare && bunx cf auth login)`. Confirm the
account owns branchfolk.com and check for conflicting DNS records.

```sh
bun run publish:production --dry-run
# This changes live resources and may incur charges:
bun run publish:production # https://branchfolk.com
```

`deploy:production` is an alias for `publish:production`. The live command checks
types, runs the isolated stack test (Docker running, port 8787 free), performs
a dry run, deploys and checks the target's /health response. A failed health
check reports failure after deployment; it does not roll back database changes.
Use `(cd infrastructure/cloudflare && bun run dev)` for the Worker emulator
at http://127.0.0.1:8787. Its first-run code is `local-development-only-setup`.

The deploy script pins the account, checks production Google credentials,
creates a private bucket on first deploy, rejects public buckets, and
generates a random `SETUP_CODE` Worker secret. Read the code privately from
`infrastructure/cloudflare/.cloudflare/bootstrap/production.json`. Create the first
administrator with the code, username and password, then remove the local
file. Registration disables the code. Redeploys retain existing secrets.
Dry runs skip remote provisioning.

The `branchfolk` Worker uses `branchfolk-media`. Production
reads `BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_ID` and
`BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_SECRET` from Secrets Store on container
startup. Restart the container after rotation. The Worker enforces HTTPS,
host and POST origin checks, rate limits sign-in, serves Workers Static
Assets including the OAuth callback shell, and proxies `/api/*` and
`/health` to Blood. Worker preview URLs are disabled.

**Database layout.** The standalone local API uses `.family-data/family.sqlite3`
and the desktop development launcher uses `.family-desktop/family.sqlite3`. Each works
offline and has its own migrations. Neither connects to D1 directly.
`(cd infrastructure/cloudflare && bun run dev)` exercises the Cloudflare deployment with local D1 and R2
emulators. Deploying does not upload any existing local data.

Production uses `branchfolk-db`.
The deployment command creates the matching D1 database on first deploy,
applies the SQL migrations under `infrastructure/cloudflare/migrations` by
database UUID, and binds that UUID as `DB`. If a Worker exists and its
database is missing, deployment stops. The first migration assumes a fresh
D1 database; it does not import a previously deployed Durable Object store.

**Transactions and recovery.** D1 holds queryable relational rows for accounts,
sessions, trees, people, changes, permissions, media references and audit
history. The Durable Object manages one API container. On cold start the
Blood server loads D1 rows over a private outbound intercept into a disposable
SQLite transaction workspace. It checks the D1 revision before requests,
journals changes in each local transaction, and publishes the changed rows
in an atomic D1 batch with a revision check before returning success. A stale
or failed commit discards the workspace. Reload before retrying a write
whose response was lost.

Use the API for changes. Direct SQL edits bypass the revision check; stop
the container before maintenance and restart it afterwards. Test cold-start
times and import sizes locally before deploying: the workspace loads all rows, and D1
limits individual rows to 2 MB. Original GEDCOM and GEDZIP files, extracted
media and attachments live in the private R2 bucket. Keep independent R2
backups; D1 Time Travel cannot restore deleted objects.
