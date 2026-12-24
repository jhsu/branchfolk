# Family Blood

Family Blood is a family tree manager being built in [Blood](https://github.com/anomalyco/blood). The goal is to connect people and relationships with the photos, videos, audio recordings, and documents that tell their stories.

## Planned experience

- **Family tree:** Create profiles, record relationships, and explore generations of a family.
- **Multimedia:** Link an item to multiple people or events. A family reunion photo, for example, could appear on each relative’s profile without uploading separate copies.
- **Desktop and web:** Each app will have its own interface and feature set. They’ll share family data definitions and rules, not necessarily screens or workflows.

The web app stores trees on a local Blood server. Desktop currently opens local files independently.

## Explore a GEDCOM tree

Both apps read UTF-8 GEDCOM 7.0 files, including the 7.0.18 specification
(`HEAD / GEDC / VERS 7.0` or a numeric 7.0 patch version). They start on the
first individual. Select a parent or grandparent to move up the tree, a child
to move down, or Back to retrace your steps. Both canvases show the connected family, with parents above their children. The fictional Bennett–Lin example has 36 people in 17 family records. Try searching for `林志遠`,
`Zhiyuan Lin` or `Daniel Lin` to open the same person. His children, Zoë Mei
Bennett-Lin and Émile Jun Wei Bennett-Lin, also have Chinese names.

Use **Tree** and **Fan** at the bottom left to switch views. Fan places
the selected person in the center. The upper fan shows parents, grandparents
and great-grandparents. Purple wedges below show children, grandchildren
and great-grandchildren, grouped by parent. Each wedge follows a recorded parent connection;
a shared ancestor can appear in more than one branch. Click a wedge to
inspect details, double-click to center the fan on that person, or use
**Back** to return. Switching to Fan ends line tracing. Returning to Tree
keeps your manually arranged cards in the same connected family.

On the web, **Switch trees** lists your active trees and trees shared with you.
Search by title or ID and select a row to open it. The current tree appears
first. **Add Bennett–Lin example** appears separately if you do not already
own that original. On desktop, open without a file to see the example.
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
covers all branches and also accepts record IDs and birth dates. Use ↑/↓ and
Enter or click a match to center it and open its details. Escape cancels.

Select a card to open **Person details**. The panel shows the GEDCOM record ID,
birth and death information, and links to parents and children. Close it to
expand the canvas. Selecting another person opens it again. On narrow web
screens the panel sits below the canvas.

From the workspace root, use Blood 0.0.22 and Xcode Command Line Tools on macOS:

```sh
blood pkg fetch
apps/desktop/run.sh "/path/to/family.ged"
# Or open a zipped tree with its media:
apps/desktop/run.sh "/path/to/family.gedzip"
```

Omit the file argument to see the example. The launcher builds the executable if missing.
After source changes, rebuild with `blood build desktop.main --dev -o dist/branchfolk`.
The development app `dist/Branchfolk.app` depends on the workspace and its sibling executable.

- Drag the background to pan, drag a card to reposition it, and scroll to zoom
  around the pointer. Select a card for the person's profile.
- **Fit tree** shows the connected family. **Center** returns to the selected
  person at reading size. **Reset layout** restores automatic card positions.
- **All people** searches by name or record ID across disconnected branches.
  Switching branches resets the layout. Manual changes are temporary.

### Maternal and paternal lines

Select anyone, then choose **Maternal line** (purple) or **Paternal line**
(gold). The tree highlights the direct line and the sidebar counts generations
from the selection. Click a relative to trace from them. Use the **eye** to
hide or restore other relatives, preserving card positions. Switch lines
directly or choose **Stop tracing**.

Both views highlight ancestors and descendants together. **Maternal line**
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

From the workspace root, build and run the Blood HTTP server:

```sh
sh apps/server/build.sh
dist/family-server
```

Visit http://127.0.0.1:3070. On first launch, run `cat .family-data/setup-code`
in a private terminal and enter that code to create the administrator. You can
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
the browser assets and imports up to 32 MiB directly in Blood. Use **Saved
trees** to reopen a tree, or bookmark the URL with its tree ID. The example
is saved on first use. Identical imports reopen the same tree with all edits.
A changed source file is a new tree. Loose media folders stay in the browser;
use GEDZIP to store photos and other attachments with the tree.

### Storage and HTTP API

The server uses `FAMILY_DATA` (default `.family-data`). Desktop uses
`FAMILY_DESKTOP_DATA` (default `.family-desktop`). Keep each folder private:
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
  all fields is one revision with the same checks as a rename.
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

On macOS, **Link account** opens the server in your browser. Compare codes,
approve within three minutes, then select trees or **Skip for now**. **Use saved login**
retrieves a 30-day device token from Keychain. Disconnect and link again to
upgrade an older identity-only login. If macOS declines to save it, the link stays active in memory for this session. Error `-25308` means macOS disallowed interaction. Click **Retry save** in the foreground on your Mac.
This checks the default Keychain, asks macOS to unlock it if locked, then adds or updates
the entry directly. Some terminal sessions can display windows but cannot show Keychain
prompts. From the workspace root, run `apps/desktop/run.sh` to open a new instance through
macOS LaunchServices in the graphical login session, then link again. The launcher
forwards `FAMILY_SERVER`, `FAMILY_USER`, `FAMILY_PERMISSIONS` and `FAMILY_DESKTOP_DATA`.
**Disconnect** revokes the temporary session without deleting a previous saved login. Set `FAMILY_SERVER` to change
the default origin (`http://127.0.0.1:3070`). Once the hosted service is live, use `FAMILY_SERVER=https://branchfolk.com apps/desktop/run.sh`. Approval alone transfers only the list of eligible trees.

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
work from an existing copy. A saved Keychain login can reopen cached trees
while the server is unreachable. Session-only logins require reapproval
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
- Sync compares each edited profile with its last downloaded version. A
  conflicting profile stops that tree's update and keeps both versions.
  Review the two copies and make the profile values agree before retrying.
  Trees synced earlier in the same run remain saved. Publishing the original
  and syncing edits are separate steps; if interrupted, link the matching import.
  Interactive conflict merging is not available.

### Multimedia and GEDZIP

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
- The first populated `NAME` is the display name. Additional `NAME` values
  and their `TRAN` translations appear under **Also known as** and are
  searchable. Editing the display name preserves these imported alternatives.
  All linked parent families appear together. Person details mark adoptive
  and foster links. New imports also show marriage, engagement, divorce,
  adoption, graduation, immigration, naturalization and custom events.
- Citations and notes are ignored.
  It does not validate the entire GEDCOM specification or convert older
  GEDCOM versions.
- Duplicate individual/family IDs, missing headers or trailers, and families
  with more than 16 linked partners are rejected.

### Development

`shared/` contains the Blood importer, relationship model and tests.
`apps/desktop/` contains the native Blood UI. `database/` contains the shared SQLite adapter and migrations. `apps/server/` contains the Blood HTTP service. `apps/web/` contains the browser UI and example GEDCOM. Bun is only needed for JS and HTTP tests.

```sh
blood test
sh apps/server/build.sh
bun test apps/web
blood check
blood lint
blood build desktop.main --dev -o dist/branchfolk
# Render the desktop example with the details panel open:
mkdir -p dist/screenshots
dist/branchfolk --preview-example
dist/branchfolk --preview-example --command
```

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
Run these commands from the repository root. The package scripts prepare
the UI allowlist before `cf` inspects the assets directory.

```sh
cd infrastructure/cloudflare
bun install --frozen-lockfile
bun run check
bun run test:stack
bun run deploy:staging --dry-run
bun run deploy --dry-run
```

`bun run dev` serves `http://127.0.0.1:8787`. Its first-run code is
`local-development-only-setup`. The stack test needs port 8787 free. It
runs two separate local servers against disposable state to test recovery,
sign-in, desktop sync and private media. The Docker smoke script separately
tests a restricted `/health` mode.

**Publish staging first.** Sign in with `bunx cf auth login` if needed.
Confirm the account owns `branchfolk.com` and check for conflicting DNS
records before publishing. These commands change live resources and may
incur charges:

```sh
bun run deploy:staging         # https://staging.branchfolk.com
# Verify /health, create a staging admin and test an import.
bun run deploy                 # https://branchfolk.com
```

The deploy script pins the account, checks production Google credentials,
creates a private bucket on first deploy, rejects public buckets, and
generates a random `SETUP_CODE` Worker secret per environment. Read the
code privately from `.cloudflare/bootstrap/staging.json` or
`.cloudflare/bootstrap/production.json` in this directory. Create the first
administrator with the code, username and password, then remove the local
file. Registration disables the code. Redeploys retain existing secrets.
Dry runs skip remote provisioning.

The `branchfolk` Worker uses `branchfolk-media`; `branchfolk-staging` uses
`branchfolk-staging-media`. They have separate databases. Only production
reads `BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_ID` and
`BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_SECRET` from Secrets Store on container
startup. Restart the container after rotation. The Worker enforces HTTPS,
host and POST origin checks, rate limits sign-in, serves Workers Static
Assets including the OAuth callback shell, and proxies `/api/*` and
`/health` to Blood. Worker preview URLs are disabled.

**Database layout.** The standalone local API uses `.family-data/family.sqlite3`
and the native macOS app uses `.family-desktop/family.sqlite3`. Each works
offline and has its own migrations. Neither connects to D1 directly.
`bun run dev` exercises the Cloudflare deployment with local D1 and R2
emulators. Deploying does not upload any existing local data.

Production uses `branchfolk-db` and staging uses `branchfolk-staging-db`.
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
times and import sizes in staging: the workspace loads all rows, and D1
limits individual rows to 2 MB. Original GEDCOM and GEDZIP files, extracted
media and attachments live in the private R2 bucket. Keep independent R2
backups; D1 Time Travel cannot restore deleted objects.
