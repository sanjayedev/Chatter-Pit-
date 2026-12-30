# Chatter Pit

One-to-one chat using shareable IDs. The React web client, installable PWA and Capacitor Android app use the same Socket.IO server.

## Run locally

Use Node 22.13+ or Node 24. From the repository root run the following.

```sh
npm run setup
npm run dev
```

Open http://localhost:5173. The realtime server listens on port 3001. For a production build served with the backend on http://localhost:3001, run `npm run serve` instead. Run `npm test` and `npm run lint` from the root. Inside the `Chatter Pit` subdirectory, use `npm ci` in place of `npm run setup`.

## Try a conversation

1. Select **Get started**. Wait for **Online** and open **My ID**.
2. Copy the link into a separate browser profile. Tabs in the same profile share an ID. On another phone, use a reachable HTTPS link or scan the QR with the phone camera. Localhost points to the device opening the link.
3. Alternatively, select **New chat** and enter the other person's ID or link. Both users must have opened the app on the same server at least once.
4. Send a message or photo. The other person's inbox shows an unread badge and a preview. Messages are marked read when you reach the bottom of a visible chat. Use **Jump to latest** to return from older messages. Unsent drafts stay in session storage for the current tab, including across reloads. They appear in the inbox even before the first send. Check the thread before resending if confirmation times out.
5. When both users are online, try a voice or video call. Allow microphone and camera access. Keep the app open on both devices.

## Deploy together

Deploy the client and server from the same revision. Older clients use a different socket protocol. The root Render blueprint builds the app and starts the backend. The backend serves both the web client and the realtime endpoint. Health check at `/health`.

For GitHub Pages and Android, set the Actions repository variable `VITE_SOCKET_URL` to your deployed HTTPS server origin, then rebuild. A static host cannot run Socket.IO. For a manual override open **My ID → Realtime server**, enter a trusted HTTPS origin and save. For native invite links, the default server should also serve the web client. Set `VITE_PUBLIC_APP_URL` when building with a different public client base.

Calls use WebRTC. Configure a TURN relay on networks that block direct connections. The client accepts `VITE_TURN_URL`, `VITE_TURN_USERNAME` and `VITE_TURN_CREDENTIAL`. Build variables are public. Avoid embedding permanent secrets. See [mobile setup](MOBILE.md).

## Storage and limitations

- The browser stores an ID and a random key per server. A server binds the first key it sees for an ID and stores a hash. Legacy IDs remain usable on first registration. Original display-only pass keys cannot restore access. Clearing browser storage can permanently lose access.
- The default SQLite database lives in memory. Restarting the server clears registrations and history, so IDs can be claimed again. For continuity, configure `CHATTER_PIT_DB` with a writable SQLite path on a persistent volume outside the public directory. Run one server instance. Protect the database and its backups.
- Each pair retains up to 100 messages, shortened when encoded photos exceed 6 MB in total. The server can read messages and photos. There is no end-to-end message encryption, recovery flow, push notification service or background calling guarantee. Use HTTPS and avoid sensitive data.
- For a public rollout, add abuse controls and storage quotas, issue short-lived TURN credentials, and test across carriers and physical phones.
