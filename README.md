# Vocalink

End-to-end encrypted messaging, voice and video calls, and group conferences in the browser. Video adapts
continuously to the network and the device, down to audio only when the connection is weak.

![A conversation in Vocalink, with the contact list on the left](docs/chat.png)

![A conference with four participants](docs/conference.png)

## Features

- **Private messaging.** Real-time one-to-one conversations with online status, unread counts and full history
  on any device.
- **End-to-end encryption.** Messages, call signalling and conference media are encrypted in the browser. A safety
  code lets two contacts check that nobody is intercepting them.
- **Voice and video calls.** Direct connections between browsers over WebRTC, with an optional relay for
  restrictive networks.
- **Group conferences.** Up to 16 participants through a media server that only forwards encrypted streams.
- **Adaptive quality.** Five levels, from audio only to 720p, chosen from the measured bandwidth, packet loss,
  processor load and device. A data saving mode is available in every call.
- **Responsive interface.** Desktop and mobile layouts, in light and dark.

## Technology

| Part | Built with |
| --- | --- |
| Front end | React 19, Vite, Socket.IO client, libsodium, LiveKit client |
| Back end | Node.js, Express 5, Socket.IO, Mongoose, JSON Web Tokens |
| Infrastructure | MongoDB, LiveKit (conferences), coturn (call relay), Docker Compose |

## Getting started

You need Node.js 22 or later and Docker.

**1. Start the database**, from the project root:

```bash
docker compose up -d
```

**2. Start the back end.** Create its settings file:

```bash
cd back
cp .env.example .env
```

Set `JWT_SECRET` in `back/.env` (the command to generate one is in the file), then:

```bash
npm install
npm run dev
```

**3. Start the front end**, in a second terminal:

```bash
cd front
npm install
npm run dev
```

Open http://localhost:5173 and create an account. To try a conversation on one machine, sign in with a second
account in a private window.

Messages and one-to-one calls work with this setup. Conferences need one more service, described below.

## Configuration

### Back end (`back/.env`)

| Variable | Purpose | Required |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB connection string | Yes |
| `JWT_SECRET` | Signs session tokens | Yes |
| `PORT` | HTTP port, `3000` by default | No |
| `CLIENT_ORIGIN` | Allowed front-end origins, comma separated | No |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Conference server | For conferences |
| `STUN_URLS`, `TURN_URLS`, `TURN_SECRET` | Call relay | For calls over the internet |

### Front end (`front/.env.local`)

| Variable | Purpose |
| --- | --- |
| `VITE_SERVER_URL` | Back-end address, `http://localhost:3000` by default |

### Conferences

Fill in the `LIVEKIT_*` variables, then start LiveKit from the project root and restart the back end:

```bash
docker compose --env-file back/.env --profile conference up -d
```

### Call relay

Some networks block direct connections between browsers, and calls then need a TURN relay. To try it locally, fill
in `STUN_URLS`, `TURN_URLS` and `TURN_SECRET`, then start coturn and restart the back end:

```bash
docker compose --env-file back/.env --profile turn up -d
```

## Tests

```bash
cd back && npm test     # needs MongoDB
cd front && npm test
cd front && npm run lint
```

Run each line from the project root.

## Project structure

```
back/
  config/        Database and LiveKit settings
  controller/    Accounts, conversations and call relay credentials
  middleware/    Token verification
  models/        Users, conversations and messages
  routes/        HTTP routes
  socket/        Real-time messages, calls, conferences and presence
front/
  src/components/  Interface components
  src/pages/       Log in, registration and chat
  src/service/     Encryption, calls, conferences and quality adaptation
docker-compose.yml   MongoDB, LiveKit and coturn for development
```

## Security

The password never leaves the browser. It derives two keys with Argon2id: one proves the user's identity to the
server, the other protects their private key, which the server only stores encrypted. Messages are encrypted with
XChaCha20-Poly1305, using keys agreed over X25519. The design is documented in
[`front/src/service/crypto.js`](front/src/service/crypto.js).

Known limits:

- The code has not had an independent security audit.
- A lost password cannot be reset without losing the messages.
- There is no forward secrecy: a stolen private key opens past messages.
- The server sees who talks to whom, when, and the size of messages.
- A conference uses one shared key. Someone who leaves keeps it and can come back while the conference is open.
  The host cannot remove a participant, only end the conference for everyone.
- In a conference, the server vouches for the names of the participants.

## Deployment

The Docker Compose services are meant for development and only listen on the local machine. In production:

- Serve the application over HTTPS. Browsers otherwise block the camera and microphone outside `localhost`.
- Run LiveKit on a public address, over `wss://`, with its own configuration.
- Run coturn on a public address and deny relaying to private networks (`denied-peer-ip`).
- Add rate limiting on login and registration, which the application does not provide.
