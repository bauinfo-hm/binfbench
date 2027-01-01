// Prüft die Weiterleitung zu GitHub ohne Netz: node tests/feedback.mjs
import assert from 'node:assert/strict';
import dienst from '../weiterleitung/feedback.js';

const env = { REPO: 'o/r', GITHUB_TOKEN: 'geheim' };
const nummer = '12345678-1234-4123-8123-123456789abc';
const gut = { nummer, art: 'Problem', text: 'Der Knopf geht nicht', name: '', angaben: { Version: 'abc' }, bild: '/9j/4AAQSk==' };
let aufrufe = [];
let github = () => [200, []];
globalThis.fetch = async (url, { method = 'GET', body, headers }) => {
  const pfad = url.replace('https://api.github.com/repos/o/r/', '');
  assert.equal(headers.Authorization, 'Bearer geheim');
  aufrufe.push({ method, pfad, body: body && JSON.parse(body) });
  const [status, antwort] = github(method, pfad);
  return new Response(JSON.stringify(antwort), { status });
};
const schicken = async (inhalt, { method = 'POST', herkunft = 'https://bauinfo-hm.github.io' } = {}) => {
  aufrufe = [];
  return dienst.fetch(new Request('https://x.test/', {
    method, headers: { Origin: herkunft }, body: method === 'POST' ? (typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt)) : undefined
  }), env);
};

let a = await schicken(gut);
assert.equal(a.status, 201);
assert.equal(a.headers.get('Access-Control-Allow-Origin'), 'https://bauinfo-hm.github.io');
assert.deepEqual(aufrufe.map(x => x.method), ['GET', 'PUT', 'POST']);
assert.equal(aufrufe[1].body.content, gut.bild);
assert.match(aufrufe[2].body.body, /ohne Namen[\s\S]*bilder\/.*-12345678.*\.jpg\?raw=true/);
assert.equal(aufrufe[2].body.title, 'Problem: Der Knopf geht nicht');

await schicken({ ...gut, bild: undefined });
assert.deepEqual(aufrufe.map(x => x.method), ['GET', 'POST'], 'ohne Bild keine Datei');

// Fremder Text darf nichts auslösen
await schicken({ ...gut, text: 'Hallo @alle\n<img src=x> ![b](http://b) #12', name: '@chef **fett**', angaben: { 'x\n# y': 'a\n\n@b' } });
const { title, body } = aufrufe[2].body;
assert.ok(!/@[a-z]/.test(title + body), 'Erwähnung');
assert.ok(!/(^|[^\\])<img|(^|[^\\])!\[b|(^|[^\\])#12/.test(body), body);
assert.ok(!/\n# /.test(body), 'Überschrift');

for (const [was, kaputt] of Object.entries({
  leer: { ...gut, text: '  ' }, art: { ...gut, art: 'x' }, nummer: { ...gut, nummer: '../../x' }, bild: { ...gut, bild: 'PHN2Zz4=' }, json: '{', null: 'null'
})) {
  assert.equal((await schicken(kaputt)).status, 400, was);
  assert.equal(aufrufe.length, 0, `${was}: nichts an GitHub`);
}
assert.equal((await schicken('x'.repeat(5_000_001))).status, 413);
assert.equal((await schicken(gut, { herkunft: 'https://boese.test' })).status, 403);
assert.equal((await schicken(null, { method: 'OPTIONS' })).status, 204);
assert.equal((await schicken(null, { method: 'GET' })).status, 405);

github = m => [200, m === 'GET' ? Array(100).fill({}) : {}];
assert.equal((await schicken(gut)).status, 429);
assert.equal(aufrufe.length, 1);
github = m => (m === 'PUT' ? [422, {}] : [200, []]); // zweiter Versuch
assert.equal((await schicken(gut)).status, 201);
console.error = () => {};
github = () => [401, { message: 'Bad credentials' }];
a = await schicken(gut);
assert.equal(a.status, 502);
assert.equal(await a.text(), '', 'keine Einzelheiten nach außen');
console.log('ok      Weiterleitung');
