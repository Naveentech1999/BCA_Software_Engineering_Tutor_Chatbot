# SE Tutor: deploy on Vercel (Gemini)

An AI tutor for the five Software Engineering units (Osmania University MCA). The page is in `public/index.html`; the backend is `api/chat.js`. The Gemini API key is read only on the server.

## Deploy on Vercel

1. Import this GitHub repository at https://vercel.com/new.
2. Select **Other** as the framework. Leave build and output settings empty.
3. In Project Settings → Environment Variables, add `GEMINI_API_KEY` with your Google AI Studio API key.
4. Deploy (or redeploy after adding the variable).

Create a key at https://aistudio.google.com/apikey. Never commit the real key to GitHub.

## Optional environment variables

- `GEMINI_MODEL` (default: `gemini-flash-latest`)
- `MAX_TOKENS` (default: `1800`)
- `RATE_LIMIT_MAX` (default: `25`)
- `RATE_LIMIT_WINDOW_MIN` (default: `10`)

## Project files

- `public/index.html`: tutor interface and syllabus
- `api/chat.js`: server-side Gemini streaming endpoint
- `vercel.json`: serverless function configuration
