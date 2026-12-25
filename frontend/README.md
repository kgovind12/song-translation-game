This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Play multiplayer locally

The host computer and players' phones need to be on the same Wi-Fi network.

1. Install dependencies from the repository root:

   ```bash
   npm install --prefix backend
   npm install --prefix frontend
   ```

2. Configure `backend/.env` with Spotify and Google Translation credentials. Start the backend in one terminal:

   ```bash
   npm --prefix backend start
   ```

   Authorize Spotify once at `http://127.0.0.1:3001/api/spotify/login`.

3. Start the frontend in another terminal:

   ```bash
   npm --prefix frontend run dev
   ```

4. On the host computer, open `http://localhost:3000` and choose **Host a game**. Create a room, share its code, and start when players have joined. Choose the lyrics and translation languages on the host screen each time before loading a song.
5. On each phone, open the same site using the host computer's Wi-Fi IP address (for example, `http://192.168.1.20:3000`), choose **Join a game**, and enter the room code. The host can copy an invite link when the site is opened using that Wi-Fi address.

Allow incoming connections to ports 3000 and 3001 if the computer's firewall asks. Rooms and scores are held in backend memory and are cleared if the backend stops or restarts.

For phone testing in development, Next.js allows the current Wi-Fi address (`192.168.68.52`) in `next.config.ts` so client-side controls and hot reload work over the LAN. If the computer's Wi-Fi IP changes, update `allowedDevOrigins` in that file and restart the frontend.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
