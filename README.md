# Guessing Game

Simple live multiplayer guessing game using Socket.IO.

Run locally:

1. Install dependencies

```bash
npm install
```

2. Start server

```bash
npm start
```

3. Open `http://localhost:3000` in multiple browser windows and create/join sessions.

Notes:
- Game master creates session and sets the secret answer before starting.
- At least 3 players required to start.
- Each player has 3 attempts. First correct guess wins 10 points.
- Session is deleted when all players leave.
