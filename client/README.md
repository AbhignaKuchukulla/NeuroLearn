# NeuroLearn client (Vite + React)

Quick start:

```bash
cd client
npm install
npm run dev
```

- `npm run dev` starts the Vite dev server (fast HMR).
- `npm run build` builds the production files to `dist`.
- `npm run preview` serves the built files locally.
The Vite dev server is configured to proxy `/api` requests to `http://localhost:5000`, so you can run the Flask backend locally and keep relative fetch paths in the client.

Run the Flask backend (example using Anaconda/Windows PowerShell):

```powershell
# from repo root
conda activate <your-env>
set FLASK_APP=app.py
set FLASK_ENV=development
flask run --port 5000
```

Then in another terminal start the client:

```bash
cd client
npm install
npm run dev
```

Notes:
- Client fetches use `credentials: 'include'` so cookies/sessions work; the Vite proxy keeps same-origin for `/api` during dev.
- For production build, run `npm run build` and serve the `client/dist` files from Flask (the Flask app already falls back to `client/dist/index.html` when present).
