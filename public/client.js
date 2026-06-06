const socket = io();

const nameInput = document.getElementById('nameInput');
const createBtn = document.getElementById('createBtn');
const joinBtn = document.getElementById('joinBtn');
const joinId = document.getElementById('joinId');
const listBtn = document.getElementById('listBtn');
const sessionIdEl = document.getElementById('sessionId');
const playersList = document.getElementById('playersList');
const playerCount = document.getElementById('playerCount');
const masterName = document.getElementById('masterName');
const messages = document.getElementById('messages');
const masterPanel = document.getElementById('masterPanel');
const questionInput = document.getElementById('questionInput');
const answerInput = document.getElementById('answerInput');
const setQ = document.getElementById('setQ');
const startGame = document.getElementById('startGame');
const guessInput = document.getElementById('guessInput');
const guessBtn = document.getElementById('guessBtn');
const leaveBtn = document.getElementById('leaveBtn');

let curSession = null;
let myName = '';

function addMsg(txt) { const el = document.createElement('div'); el.textContent = txt; messages.appendChild(el); messages.scrollTop = messages.scrollHeight; }

createBtn.onclick = () => {
  myName = nameInput.value.trim();
  if (!myName) return alert('Enter your name');
  socket.emit('create_session', {name: myName}, (res) => {
    if (res && res.ok) {
      addMsg('Created session ' + res.sessionId);
      curSession = res.sessionId; sessionIdEl.textContent = curSession;
    } else addMsg('Error: ' + (res && res.error));
  });
};

joinBtn.onclick = () => {
  myName = nameInput.value.trim();
  const sid = joinId.value.trim();
  if (!myName) return alert('Enter your name');
  if (!sid) return alert('Enter session id to join');
  socket.emit('join_session', {sessionId: sid, name: myName}, (res) => {
    if (res && res.ok) {
      addMsg('Joined ' + sid);
      curSession = sid; sessionIdEl.textContent = curSession;
    } else alert(res && res.error);
  });
};

listBtn.onclick = () => {
  socket.emit('list_sessions', (list) => {
    addMsg('Sessions: ' + JSON.stringify(list));
  });
};

setQ.onclick = () => {
  if (!curSession) return alert('Not in session');
  const q = questionInput.value.trim();
  const a = answerInput.value.trim();
  if (!q || !a) return alert('Question and answer required');
  socket.emit('set_question', {sessionId: curSession, question: q, answer: a}, (res) => {
    if (res && res.ok) addMsg('Question set'); else alert(res && res.error);
  });
};

startGame.onclick = () => {
  if (!curSession) return alert('Not in session');
  socket.emit('start_game', {sessionId: curSession, timeout: 60}, (res) => {
    if (res && res.ok) addMsg('Game started'); else alert(res && res.error);
  });
};

guessBtn.onclick = () => {
  const g = guessInput.value.trim();
  if (!curSession) return alert('Not in session');
  if (!g) return;
  socket.emit('guess', {sessionId: curSession, guess: g}, (res) => {
    if (res && res.error) addMsg('Error: ' + res.error);
    else addMsg('You guessed: ' + g + (res.correct ? ' — Correct!' : ' — Incorrect'));
  });
  guessInput.value = '';
};

leaveBtn.onclick = () => {
  if (!curSession) return;
  socket.emit('leave_session', {sessionId: curSession}, () => { addMsg('Left session'); curSession = null; sessionIdEl.textContent = '-'; });
};

socket.on('session_update', (s) => {
  playerCount.textContent = s.players.length;
  masterName.textContent = s.masterName || '-';
  playersList.innerHTML = '';
  s.players.forEach(p => {
    const li = document.createElement('li'); li.textContent = p.name + ' — ' + p.score + ' pts' + (p.attemptsLeft !== undefined ? ' ('+p.attemptsLeft+' attempts)' : '');
    playersList.appendChild(li);
  });
  // show master panel if I'm the master
  if (nameInput.value.trim() === s.masterName) masterPanel.style.display = 'block'; else masterPanel.style.display = 'none';
});

socket.on('game_started', ({question, timeout}) => {
  addMsg('Game started. Question: ' + question + ' (you have 3 attempts)');
});

socket.on('guess_result', ({player, correct, attemptsLeft}) => {
  addMsg(player + (correct ? ' guessed correctly!' : ` guessed wrong — ${attemptsLeft} attempts left`));
});

socket.on('game_ended', ({winner, answer, reason}) => {
  if (winner) addMsg(winner.name + ' won! Answer: ' + answer);
  else addMsg('Game ended with no winner. Answer was: ' + answer);
});

socket.on('disconnect', () => addMsg('Disconnected from server'));
