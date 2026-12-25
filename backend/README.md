# Backend deployment

The backend can be deployed as a separate Vercel project from this repository.
Set the project's Root Directory to `backend` and keep the existing frontend
project's Root Directory set to `frontend`.

The Express app serves `/api/song`, `/api/spotify`, and `/api/feedback`.
Multiplayer Socket.IO runs from the Vercel Function at
`/api/socket-io/socket.io` and uses WebSocket transport.

## Vercel project settings

- Enable Fluid Compute. `vercel.json` also enables it for this project.
- Use a stable production domain for this backend and ensure that domain is
  public. Do not configure the frontend to use a protected deployment URL.
- Add these environment variables to the backend project:
  - `REDIS_URL`: Redis protocol URL (`rediss://...`) for shared room state,
    Socket.IO broadcasts, and Spotify OAuth tokens.
  - `FRONTEND_ORIGINS`: comma-separated allowed origins, without trailing
    slashes, such as `https://song-translation-game.vercel.app`.
  - `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`.
  - `REDIRECT_URI`: `https://<backend-production-domain>/api/spotify/callback`.
  - `GOOGLE_API_KEY`.
  - `MUSIXMATCH_API_KEY` if that lyrics provider is configured.
  - `EMAIL_USER` and `EMAIL_PASS` if feedback email delivery is configured.
- Register the exact `REDIRECT_URI` in the Spotify application settings.

Create/connect the Redis database before deploying. Spotify tokens are stored
in Redis in this deployment, not in the function's temporary filesystem.

After deployment, set `NEXT_PUBLIC_API_URL` in the frontend project to the
backend production origin, with no trailing slash, and redeploy the frontend.
The host and player clients automatically reconnect and restore their room
session if a Vercel Function connection closes.

## Local backend

From the repository root, run `npm --prefix backend start`. The local server
uses in-memory room state unless `REDIS_URL` is configured.
