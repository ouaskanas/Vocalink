# Vocalink 🗨️

A chat application built with **Node.js**, **Express**, **Socket.IO**, **MongoDB** and **React**.

## ✅ Features (so far)

- User registration and login (JWT, bcrypt)
- Authenticated real-time connection, with the list of online users
- Room messaging and history on the server (no chat interface yet)

## 🗺️ Roadmap

1. ~~Repair and secure the base~~
2. Messaging: contacts, private conversations, chat interface
3. End-to-end encryption
4. One-to-one voice and video calls (WebRTC)
5. Adaptation to bandwidth and device
6. Group video conferences (SFU)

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

Server tests (MongoDB must be running): `npm test` in `back`.
