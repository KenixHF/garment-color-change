# Garment Color Change

Project is split into separate client and server folders for easier future management.

## Structure

- `client/`: Frontend web app (UI + image editing logic)
- `server/`: Backend service and API routes

## Run (Two Ports)

From project root:

1) Start server (API on port 8000)

```bash
python3 server/app.py
```

2) Start client (static frontend on port 3000)

```bash
python3 -m http.server 3000 --directory client
```

Then open client:

- `http://127.0.0.1:3000`

API base URL:

- `http://127.0.0.1:8000`

## API (starter)

- `GET /api/health` -> `{ "status": "ok" }`
- `POST /api/remove-background` -> placeholder (`501 Not Implemented`)
