# how we implemented access to fileserver in sm20 webapp
# We created a thin express project: sm20-fileserver-bridge
Thin Node/Express relay that lets the sm20 webapp (a pure browser SPA) read and
write `.svg`, `.txt` and `.csv` files, as plain strings, on the LAN file server
share `\\svr-file1\General Share` — without ever putting the share's SMB
credentials in the browser bundle.

Browsers cannot open a Windows UNC path or authenticate to an SMB share
directly, so this bridge does that over SMB2 (via `@marsaud/smb2`) and exposes
a tiny HTTP API on the LAN for sm20 to call instead. See
`sm20/src/fileserver/How to test file server operations.md` for curl examples.

## Setup

```powershell
cd D:\n20a-pkg\n20a-24\sm-workspace\sm20-fileserver-bridge
npm install
Copy-Item .env.example .env
notepad .env   # fill in FILESERVER_PASSWORD and adjust the other values
npm start
```

## Configuration (`.env`)

| Variable | Description |
| --- | --- |
| `FILESERVER_SHARE` | UNC share, e.g. `\\svr-file1\General Share` |
| `FILESERVER_DOMAIN` | Domain for the share account, blank for a local account |
| `FILESERVER_USERNAME` | Share account username |
| `FILESERVER_PASSWORD` | Share account password |
| `FILESERVER_BASE_FOLDER` | Optional subfolder inside the share to read/write from |
| `PORT` | HTTP port the bridge listens on (sm20's `VITE_FILESERVER_API_URL` must match) |
| `ALLOWED_ORIGIN` | CORS origin allowed to call this bridge |

## Endpoints

- `GET /health` — connectivity/sanity check.
- `GET /api/files/download?fileName=<name>.(svg\|txt\|csv)` — returns `{ fileName, content }`.
- `POST /api/files/upload` with JSON body `{ fileName, content }` — writes the
  file (overwriting if it already exists) and returns `{ fileName, bytesWritten }`.

`fileName` must be a plain file name (no folders, no `..`) ending in `.svg`,
`.txt` or `.csv`.
#################################################################################################################


# How to test file server operations

This explains the two pieces involved in uploading/downloading `.svg`, `.txt`
and `.csv` files (as plain strings) to the LAN file server share
`\\svr-file1\General Share`, and gives PowerShell `curl` commands to exercise
each function directly, without the sm20 UI.

## Why there are two pieces

sm20 is a browser-only React/Vite app. Browsers cannot open a Windows UNC path
or authenticate an SMB connection directly — there is no `fs` module in
JavaScript running in a browser. So:

- **`sm20-fileserver-bridge`** (`D:\n20a-pkg\n20a-24\sm-workspace\sm20-fileserver-bridge`)
  is a small standalone Node/Express service. It is the only piece that holds
  the actual share credentials (in its own `.env`, never shipped to the
  browser) and talks SMB2 to `\\svr-file1\General Share`. It exposes a tiny
  HTTP API on the LAN.
- **[fileoperations.ts](d:/n20a-pkg/n20a-24/sm-workspace/sm20/src/fileserver/fileoperations.ts)**
  is the sm20 frontend code. It only knows the bridge's HTTP URL
  (`VITE_FILESERVER_API_URL`, not sensitive) and calls it with `fetch`.

```
sm20 (browser)  --HTTP-->  sm20-fileserver-bridge (Node)  --SMB2-->  \\svr-file1\General Share
```

## Can the bridge be deployed as part of the sm20 deployment?

**No — it must be deployed independently, as its own always-running Node process.**

sm20 only ever ships as static files:

- `npm run deploy` / `deploy:hosting` runs `vite build` then `firebase deploy`,
  which uploads the `dist` folder to **Firebase Hosting** — a static file CDN
  with no ability to run a persistent Node/Express server (see
  `firebase.json`: `hosting.public` is `dist`, and the only server-side
  rewrite is to the unrelated `n20-storage-cloudrun` Cloud Run service).
- `npm run deploy:zip` (`scripts/deploy.js`) just zips the same `dist` folder
  for an on-premises/IIS static site drop (see `public/web.config`, which only
  configures IIS static-file rewrite rules, not a Node runtime).

Neither path executes `node server.js` for you, and bundling the bridge into
the Vite build wouldn't help even if it did — a static SPA bundle can't open
a persistent SMB2 connection or listen on a TCP port.

So `sm20-fileserver-bridge` has to run as a separate, long-lived process on a
machine that:

1. Is on the same LAN as `\\svr-file1\General Share` (so the SMB2 connection
   works), and
2. Is reachable over HTTP from wherever sm20 is loaded in the browser (so
   `VITE_FILESERVER_API_URL` can actually be reached).

In practice that's usually either the file server machine itself, or the same
on-premises IIS/Windows box that serves the sm20 static files — see
**Deploying the bridge** below.

## 1. Start the bridge (local/dev)

```powershell
cd D:\n20a-pkg\n20a-24\sm-workspace\sm20-fileserver-bridge
npm install
npm run sync-config   # bootstraps .env from env-master and generates config.js
notepad .env            # set the real FILESERVER_PASSWORD (account: mgsy) and review the rest
npm start               # re-syncs config.js from .env, then starts the server
```

You should see:

```
✓ Synced config.js from .env
sm20-fileserver-bridge listening on http://0.0.0.0:6470
Relaying to share \\svr-file1\General Share\sm-uploads
```

`config.js` is what `server.js` actually reads its settings from (not
`process.env` directly) — it's regenerated from `.env` every time you run
`npm run sync-config` or `npm start`, and is gitignored since it contains the
real share password.

Point sm20 at the bridge by setting `VITE_FILESERVER_API_URL` in sm20's
`env-master` / `.env.production` (already defaults to
`http://localhost:6470`), then `npm run sync-config` inside `sm20/` to
regenerate `public/config.js`.

## 2. Deploying the bridge for production

The bridge is a plain Node process (`node server.js`), so it needs to be kept
running and auto-restarted on reboot/crash on whichever LAN machine you pick
(see "Can the bridge be deployed..." above). Pick one of these approaches:

### Option A — Windows Service via NSSM (recommended for on-prem Windows)

```powershell
# On the target machine, once:
cd D:\n20a-pkg\n20a-24\sm-workspace\sm20-fileserver-bridge
npm install --omit=dev
npm run sync-config   # bootstraps .env from env-master and generates config.js
notepad .env            # fill in the real FILESERVER_PASSWORD etc.
npm run sync-config   # regenerate config.js now that .env has real values

# Install nssm (https://nssm.cc) then register the service:
nssm install Sm20FileServerBridge "C:\Program Files\nodejs\node.exe" "D:\n20a-pkg\n20a-24\sm-workspace\sm20-fileserver-bridge\server.js"
nssm set Sm20FileServerBridge AppDirectory "D:\n20a-pkg\n20a-24\sm-workspace\sm20-fileserver-bridge"
nssm set Sm20FileServerBridge Start SERVICE_AUTO_START
nssm start Sm20FileServerBridge
```

The service then survives reboots and restarts automatically if it crashes.
Check `Get-Service Sm20FileServerBridge` and `http://<that-machine>:6470/health`.

NSSM runs `node server.js` directly (not `npm start`), so whenever you edit
`.env` on this machine, run `npm run sync-config` yourself and then
`nssm restart Sm20FileServerBridge` to pick up the regenerated `config.js`.

### Option B — PM2 process manager

```powershell
npm install -g pm2
cd D:\n20a-pkg\n20a-24\sm-workspace\sm20-fileserver-bridge
npm run sync-config   # generate config.js from .env before the first start
pm2 start server.js --name sm20-fileserver-bridge
pm2 save
pm2-startup install   # registers PM2 itself to start on boot
```

As with Option A, re-run `npm run sync-config` and `pm2 restart
sm20-fileserver-bridge` after any `.env` change.

### Option C — iisnode (only if you must host it under the same IIS site as sm20)

Requires installing the [iisnode](https://github.com/Azure/iisnode) module
and adding an `iisnode.yml`/handler mapping in a *separate* IIS application
(not the sm20 static site's `web.config`, which only has static rewrite
rules). This is more setup than Options A/B for no real benefit here, since
the bridge doesn't need to share a domain/port with sm20 — it's called from
the browser as an independent LAN URL.

### After deploying

1. Note the bridge's LAN URL, e.g. `http://svr-file1:6470` or
   `http://10.0.0.25:6470`.
2. Set `VITE_FILESERVER_API_URL` in `sm20/env-master` and
   `sm20/.env.production` to that URL.
3. Run `npm run sync-config` (or let `npm run build` do it) to regenerate
   `public/config.js` / `public/web.config` before deploying sm20.
4. Confirm `ALLOWED_ORIGIN` in the bridge's `.env` matches (or is `*` for) the
   origin sm20 is actually served from.

## 3. Functions in `fileoperations.ts`

### `downloadFile(fileName: string): Promise<string>`

Downloads a single `.svg`, `.txt` or `.csv` file from the share and resolves
with its content as a plain string. Throws if `fileName` has a folder, `..`,
or an unsupported extension, or if the bridge returns an error (e.g. 404 when
the file doesn't exist).

```ts
import { downloadFile } from "./fileoperations";

const svgMarkup = await downloadFile("diagram.svg");
const csvText = await downloadFile("export.csv");
```

### `uploadFile(fileName: string, content: string): Promise<{ fileName: string; bytesWritten: number }>`

Uploads a plain string as a `.svg`, `.txt` or `.csv` file, creating it or
overwriting it if it already exists. Same `fileName` validation as
`downloadFile`; also throws if `content` is not a string.

```ts
import { uploadFile } from "./fileoperations";

await uploadFile("diagram.svg", "<svg xmlns='http://www.w3.org/2000/svg'></svg>");
await uploadFile("notes.txt", "hello from sm20");
await uploadFile("export.csv", "col1,col2\n1,2\n");
```

### `getFileServerApiUrl(): string`

Returns the bridge base URL currently configured via
`window.APP_CONFIG.FILESERVER_API_URL` (falls back to
`http://localhost:6470` if unset). Mainly useful for diagnostics/logging.

## 4. Testing the bridge directly with PowerShell `curl`

`curl` in PowerShell is aliased to `Invoke-WebRequest`; the examples below use
`Invoke-RestMethod` (parses JSON automatically) and plain `curl.exe` where a
literal `curl` command is more convenient. Run these from any machine that can
reach the bridge's LAN address (replace `localhost:6470` as needed).

### Health check

```powershell
Invoke-RestMethod -Uri "http://localhost:6470/health"
```

```powershell
curl.exe http://localhost:6470/health
```

Expected: `{"status":"ok","share":"\\\\svr-file1\\General Share","baseFolder":"sm-uploads"}`

### Test `uploadFile` — upload an `.svg`

```powershell
$body = @{ fileName = "test-upload.svg"; content = "<svg xmlns='http://www.w3.org/2000/svg'><circle r='5'/></svg>" } | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:6470/api/files/upload" -Method Post -ContentType "application/json" -Body $body
```

```powershell
curl.exe -X POST "http://localhost:6470/api/files/upload" `
  -H "Content-Type: application/json" `
  -d '{\"fileName\":\"test-upload.svg\",\"content\":\"<svg xmlns=''http://www.w3.org/2000/svg''><circle r=''5''/></svg>\"}'
```

Expected: `{"fileName":"test-upload.svg","bytesWritten":58}`

### Test `uploadFile` — upload a `.txt`

```powershell
$body = @{ fileName = "test-upload.txt"; content = "hello from powershell" } | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:6470/api/files/upload" -Method Post -ContentType "application/json" -Body $body
```

### Test `uploadFile` — upload a `.csv`

```powershell
$body = @{ fileName = "test-upload.csv"; content = "col1,col2`n1,2`n3,4" } | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:6470/api/files/upload" -Method Post -ContentType "application/json" -Body $body
```

### Test `downloadFile` — read each file back

```powershell
Invoke-RestMethod -Uri "http://localhost:6470/api/files/download?fileName=test-upload.svg"
Invoke-RestMethod -Uri "http://localhost:6470/api/files/download?fileName=test-upload.txt"
Invoke-RestMethod -Uri "http://localhost:6470/api/files/download?fileName=test-upload.csv"
```

```powershell
curl.exe "http://localhost:6470/api/files/download?fileName=test-upload.svg"
```

Each call returns `{"fileName":"...","content":"..."}` with the exact string
that was uploaded.

### Validation / error cases

```powershell
# Missing/invalid extension -> 400
try { Invoke-RestMethod -Uri "http://localhost:6470/api/files/download?fileName=notes.pdf" }
catch { $_.ErrorDetails.Message }

# Path traversal attempt -> 400
try { Invoke-RestMethod -Uri "http://localhost:6470/api/files/download?fileName=../secret.txt" }
catch { $_.ErrorDetails.Message }

# File that doesn't exist on the share -> 404
try { Invoke-RestMethod -Uri "http://localhost:6470/api/files/download?fileName=does-not-exist.txt" }
catch { $_.ErrorDetails.Message }
```

## 5. Testing from the browser console (optional)

With sm20 running (`npm run dev`) and the bridge started, open the browser
devtools console on any sm20 page and run:

```js
const { downloadFile, uploadFile } = await import("/src/fileserver/fileoperations.ts");
await uploadFile("console-test.txt", "written from the browser console");
await downloadFile("console-test.txt");
```
