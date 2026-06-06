const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// In-memory sessions
const sessions = {}; // sessionId -> {id, players:[], masterId, inProgress, question, answer, timer}

function makeId(len = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

io.on('connection', (socket) => {
  socket.on('create_session', ({name}, cb) => {
    if (!name || typeof name !== 'string') return cb && cb({error: 'Invalid name'});
    const id = makeId();
    const session = {
      id,
      players: [],
      masterId: socket.id,
      inProgress: false,
      question: null,
      answer: null,
      timer: null
    };
    sessions[id] = session;
    // add master as first player
    const player = {id: socket.id, name, score: 0, attemptsLeft: 3};
    session.players.push(player);
    socket.join(id);
    socket.sessionId = id;
    socket.playerName = name;
    io.to(id).emit('session_update', sessionForClients(session));
    cb && cb({ok: true, sessionId: id});
  });

  socket.on('list_sessions', (cb) => {
    const list = Object.values(sessions).map(s => ({id: s.id, players: s.players.length, inProgress: s.inProgress}));
    cb && cb(list);
  });

  socket.on('join_session', ({sessionId, name}, cb) => {
    const session = sessions[sessionId];
    if (!session) return cb && cb({error: 'Session not found'});
    if (session.inProgress) return cb && cb({error: 'Session in progress'});
    if (!name || typeof name !== 'string') return cb && cb({error: 'Invalid name'});
    if (session.players.find(p => p.name === name)) return cb && cb({error: 'Name already taken'});
    const player = {id: socket.id, name, score: 0, attemptsLeft: 3};
    session.players.push(player);
    socket.join(sessionId);
    socket.sessionId = sessionId;
    socket.playerName = name;
    io.to(sessionId).emit('session_update', sessionForClients(session));
    cb && cb({ok: true});
  });

  socket.on('set_question', ({sessionId, question, answer}, cb) => {
    const session = sessions[sessionId];
    if (!session) return cb && cb({error: 'Session not found'});
    if (socket.id !== session.masterId) return cb && cb({error: 'Only master can set question'});
    if (!question || !answer) return cb && cb({error: 'Question and answer required'});
    session.question = String(question);
    session.answer = String(answer).trim().toLowerCase();
    io.to(sessionId).emit('session_update', sessionForClients(session));
    cb && cb({ok: true});
  });

  socket.on('start_game', ({sessionId, timeout = 60}, cb) => {
    const session = sessions[sessionId];
    if (!session) return cb && cb({error: 'Session not found'});
    if (socket.id !== session.masterId) return cb && cb({error: 'Only master can start'});
    if (session.inProgress) return cb && cb({error: 'Already in progress'});
    if (session.players.length < 3) return cb && cb({error: 'Need at least 3 players'});
    if (!session.question || !session.answer) return cb && cb({error: 'Question not set'});

    // initialize attempts
    session.players.forEach(p => p.attemptsLeft = 3);
    session.inProgress = true;
    io.to(sessionId).emit('game_started', {question: session.question, timeout});

    // start timer
    session.timer = setTimeout(() => {
      endGame(sessionId, null, 'timeout');
    }, timeout * 1000);

    cb && cb({ok: true});
  });

  socket.on('guess', ({sessionId, guess}, cb) => {
    const session = sessions[sessionId];
    if (!session) return cb && cb({error: 'Session not found'});
    if (!session.inProgress) return cb && cb({error: 'No active game'});
    const player = session.players.find(p => p.id === socket.id);
    if (!player) return cb && cb({error: 'Not in session'});
    if (player.attemptsLeft <= 0) return cb && cb({error: 'No attempts left'});
    if (session.winner) return cb && cb({error: 'Game already won'});
    player.attemptsLeft -= 1;
    const normalized = String(guess).trim().toLowerCase();
    if (normalized === session.answer) {
      // winner
      endGame(sessionId, player.id, 'correct');
      cb && cb({ok: true, correct: true});
    } else {
      io.to(sessionId).emit('guess_result', {player: player.name, correct: false, attemptsLeft: player.attemptsLeft});
      cb && cb({ok: true, correct: false, attemptsLeft: player.attemptsLeft});
    }
    io.to(sessionId).emit('session_update', sessionForClients(session));
  });

  socket.on('leave_session', ({sessionId}, cb) => {
    leaveSession(socket, sessionId);
    cb && cb({ok: true});
  });

  socket.on('disconnect', () => {
    if (socket.sessionId) leaveSession(socket, socket.sessionId);
  });
});

function endGame(sessionId, winnerId, reason) {
  const session = sessions[sessionId];
  if (!session) return;
  if (session.timer) { clearTimeout(session.timer); session.timer = null; }
  session.inProgress = false;
  session.winner = null;
  if (winnerId) {
    const player = session.players.find(p => p.id === winnerId);
    if (player) {
      player.score = (player.score || 0) + 10;
      session.winner = {id: player.id, name: player.name};
    }
  }
  io.to(sessionId).emit('game_ended', {winner: session.winner, answer: session.answer || null, reason});
  // rotate master: pick next player in list (first player not the old master)
  if (session.players.length > 0) {
    const idx = session.players.findIndex(p => p.id === session.masterId);
    const nextIdx = (idx + 1) % session.players.length;
    session.masterId = session.players[nextIdx].id;
  }
  io.to(sessionId).emit('session_update', sessionForClients(session));
}

function leaveSession(socket, sessionId) {
  const session = sessions[sessionId];
  if (!session) return;
  session.players = session.players.filter(p => p.id !== socket.id);
  socket.leave(sessionId);
  delete socket.sessionId;
  if (session.players.length === 0) {
    // delete session
    if (session.timer) clearTimeout(session.timer);
    delete sessions[sessionId];
  } else {
    // if master left, assign new
    if (session.masterId === socket.id) {
      session.masterId = session.players[0].id;
    }
    io.to(sessionId).emit('session_update', sessionForClients(session));
  }
}

function sessionForClients(session) {
  return {
    id: session.id,
    players: session.players.map(p => ({name: p.name, score: p.score, attemptsLeft: p.attemptsLeft})),
    masterName: (session.players.find(p => p.id === session.masterId) || {}).name || null,
    inProgress: session.inProgress,
    questionSet: !!session.question
  };
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server listening on', PORT));
