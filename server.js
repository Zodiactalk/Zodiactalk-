const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, { maxHttpBufferSize: 2000 });
app.get('/', (q, r) => r.sendFile(__dirname + '/index.html'));
app.get('/rules.html', (q, r) => r.sendFile(__dirname + '/rules.html'));

const SIGNS = ['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
let waiting = [];
const fs = require('fs');
const reports = new Map(), banned = new Set();
const BAD = /\b(fuck\w*|shit|bitch|nudes?|sex\w*)\b/gi;
const who = s => require('crypto').createHash('sha256').update(String((s.handshake.headers['x-forwarded-for'] || s.handshake.address)).split(',').pop().trim()).digest('hex');

function leave(s) {
  waiting = waiting.filter(w => w !== s);
  const p = s.partner;
  s.partner = null;
  if (p) { p.partner = null; p.emit('left'); }
}

io.on('connection', s => {
  if (banned.has(who(s))) return s.disconnect(true);
  s.blocked = new Set();
  let last = 0;
  s.on('find', sign => {
    if (!SIGNS.includes(sign)) return;
    leave(s);
    s.sign = sign;
    const p = waiting.find(w => !s.blocked.has(w.id) && !w.blocked.has(s.id));
    if (!p) return waiting.push(s);
    waiting = waiting.filter(w => w !== p);
    s.partner = p; p.partner = s;
    s.emit('matched', p.sign); p.emit('matched', s.sign);
  });
  s.on('msg', text => {
    if (!s.partner || typeof text !== 'string' || Date.now() - last < 500) return;
    last = Date.now();
    s.partner.emit('msg', text.slice(0, 300).replace(BAD, '***').replace(/\d[\d\s-]{6,}\d/g, '[number removed]').replace(/(https?:\/\/|www\.)\S+/gi, '[link removed]'));
  });
  s.on('report', () => {
    if (!s.partner) return;
    const p = s.partner, k = who(p);
    const set = reports.get(k) || new Set();
    reports.set(k, set.add(who(s)));
    fs.appendFile('reports.log', `${new Date().toISOString()} ${k} reports=${set.size}\n`, () => {});
    if (set.size >= 3) { banned.add(k); setTimeout(() => p.disconnect(true), 100); }
    s.blocked.add(s.partner.id);
    leave(s);
  });
  s.on('leave', () => leave(s));
  s.on('disconnect', () => leave(s));
});

http.listen(process.env.PORT || 3000, () => console.log('Running'));
