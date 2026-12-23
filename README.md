# Vocalink 🗨️

A chat application built with **Node.js**, **Express**, **Socket.IO**, **MongoDB** and **React**.

## ✅ Features (so far)

- User registration and login (JWT, bcrypt)
- Contacts by exact username, private one-to-one conversations
- End-to-end encrypted messages (libsodium), with a safety code to verify contacts
- One-to-one voice and video calls (WebRTC), directly between browsers
- Group video conferences (LiveKit), end-to-end encrypted, up to 16 people
- Video that adapts to the network and the device, down to audio only
- Real-time delivery, paginated history, online status for contacts

## 🗺️ Roadmap

1. ~~Repair and secure the base~~
2. ~~Messaging: contacts, private conversations, chat interface~~
3. ~~End-to-end encryption~~
4. ~~One-to-one voice and video calls (WebRTC)~~
5. ~~Adaptation to bandwidth and device~~
6. ~~Group video conferences (SFU)~~

## 🚀 Getting Started

Requires Node.js 22+ and Docker.

```bash
docker compose up -d        # MongoDB, from the project root

cd back
cp .env.example .env        # then set JWT_SECRET
npm install
npm run dev                 # http://localhost:3000

cd front                    # in a second terminal, from the project root
npm install
npm run dev                 # http://localhost:5173
```

If port 3000 is taken, change `PORT` in `back/.env` and put the same address in `front/.env.local`,
for example `VITE_SERVER_URL=http://localhost:3100`.

Tests: `npm test` in `back` (MongoDB must be running) and in `front`.

## 📞 Calls

Calls work as is on one machine or a local network. Browsers only allow the microphone and camera on
`localhost` or over HTTPS.

### Conferences

Conferences go through a LiveKit media server, which only relays encrypted streams. Fill in the conference
settings of `back/.env`, then run:

```bash
docker compose --env-file back/.env --profile conference up -d
```

In production, LiveKit needs a public address, HTTPS (`wss://`) and its own configuration.

### Relay for one-to-one calls

Over the internet, some networks block direct connections: a TURN relay (coturn) is then needed. To try it
locally, fill in the call settings of `back/.env`, then run:

```bash
docker compose --env-file back/.env --profile turn up -d
```

The coturn settings in `docker-compose.yml` are for development. In production, run it on a public address
and deny relaying to private networks (`denied-peer-ip`).

Video quality moves between five levels, from audio only to 720p, depending on the measured bandwidth,
packet loss, processor load and device. The rules are in `front/src/service/callQuality.js`.

## 🔒 Encryption

The password never leaves the browser, and the server only stores encrypted messages and an encrypted
private key. See `front/src/service/crypto.js` for the design. Known limits:

- A lost password cannot be reset without losing the messages.
- No forward secrecy: a stolen private key opens past messages.
- The server still sees who talks to whom, when, and the size of messages.
- Conferences share one key: someone who leaves keeps it, though the server no longer lets them in.
- In a conference, the server vouches for the names of the participants.
- The code has not had an independent security audit.
