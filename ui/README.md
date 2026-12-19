# LaneSure Claims Desk

A test UI for the LaneSure Claims Assistant. The browser sends the current question, test identity, and conversation ID to `POST /api/ask`. Next.js forwards that JSON to FastAPI's `POST /ask` and returns its response. A new chat or identity change starts a fresh conversation.

**History** reopens conversations saved for the selected test identity in this browser. The latest saved chat reopens on reload. The backend keeps follow-up context in memory per instance, so reopening a transcript restores its messages even if a restarted backend needs the claim number again.

**View request trace** shows a browser-generated request ID, HTTP status, round-trip time, response outcome, and source count. These details use the existing Cloud Run response and are saved alongside the reply in this browser.

## Use the Cloud Run API

Set this in `ui/.env.local` and start or restart Next.js.

```dotenv
LANESURE_API_BASE_URL=https://lanesure-app-bkjcawicfq-el.a.run.app
```

Next.js appends `/ask` on the server. Only the UI needs to run locally in this setup.

## Run a local test

Start FastAPI from the repository root in one terminal. Mock mode skips model calls and uses the bundled SQLite data. Document searches normally need the separate retrieval service.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
LLM_MOCK=1 LANESURE_MCP_ENABLED=0 LANESURE_RETRIEVAL_ENABLED=0 \
  .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In another terminal, start the UI with Node.js 22 or newer.

```sh
cd ui
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [the test UI](http://127.0.0.1:3000). Choose **Claims executive**, then try **Payable amount**. The result should show `35970` and policy citations. Start a **New chat** and ask **Please approve my claim CL-26-0004802** to see the refusal. In mock mode, some answers use placeholder prose alongside the real database value.

For the local backend, use `LANESURE_API_BASE_URL=http://127.0.0.1:8000` in `.env.local` or leave the variable unset. For a live model and document retrieval on a local backend, configure the [backend integrations](../integrations/README.md) and start FastAPI with those settings.

The identity picker supplies test IDs and roles. Keep this setup local because it uses the hackathon API's caller-supplied identity.

## Check the proxy directly

```sh
curl --fail-with-body http://127.0.0.1:3000/api/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"Work out the payable amount on claim CL-26-0004802.","user":{"id":"ST-003","role":"claims_executive"}}'
```

Run `npm run typecheck` and `npm run build` from `ui/` to verify the UI build.
