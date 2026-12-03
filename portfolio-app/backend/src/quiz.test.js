import test from 'node:test';
import assert from 'node:assert/strict';
import { grade, validSubmission, validReporter } from './modules/quiz/quiz.core.js';
import { createHash } from 'node:crypto';

test('grades submitted choices without returning the answer key', () => {
  const answers = [...'ABCDABCDAB'];
  const result = grade(answers, 'ABADABCDAB');
  assert.deepEqual(result, { score: 9, correct: [true,true,false,true,true,true,true,true,true,true] });
});

test('accepts a nickname and exactly ten choices, rejects extra fields and control characters', () => {
  const body = { id:'4fa109b8-d8ce-4d6f-b6cf-35fc2f16af91', nickname:' ทดสอบ ', answers:[...'ABCDABCDAB'] };
  assert.equal(validSubmission(body)?.nickname, 'ทดสอบ');
  assert.equal(validSubmission({...body, answers:['A']}), null);
  assert.equal(validSubmission({...body, score:10}), null);
  assert.equal(validSubmission({...body, nickname:'one\ntwo'}), null);
});

test('only the quiz reporter token matches the configured digest', () => {
  const token = 'f'.repeat(64);
  const hash = createHash('sha256').update(token).digest('hex');
  assert.equal(validReporter('Bearer '+token, hash), true);
  assert.equal(validReporter('Bearer '+'e'.repeat(64), hash), false);
  assert.equal(validReporter(undefined, hash), false);
  assert.equal(validReporter('Bearer '+token, undefined), false);
});

test('submission persists and returns grading; report queue requires its own token and acknowledges a specific result', async () => {
  process.env.DATABASE_URL ||= 'mongodb://127.0.0.1:27017/quiz_test';
  process.env.JWT_SECRET ||= 'test-secret-not-used-in-production';
  const { default: express } = await import('express');
  const { createQuizRouter } = await import('./modules/quiz/quiz.routes.js');
  const id = '4fa109b8-d8ce-4d6f-b6cf-35fc2f16af91';
  const rows = new Map();
  const db = {
    findUnique: async ({where}) => rows.get(where.id),
    create: async ({data}) => {
      const row = {...data, createdAt:new Date()};
      rows.set(row.id, row);
      return row;
    },
    findMany: async () => [...rows.values()].filter(row => !row.deliveredAt),
    updateMany: async ({where,data}) => {
      const row = rows.get(where.id);
      if (row && !row.deliveredAt) Object.assign(row, data);
    },
  };
  const token = '1'.repeat(64);
  const digest = createHash('sha256').update(token).digest('hex');
  const app = express();
  app.use(express.json());
  app.use(createQuizRouter({db, key:'ABADABCDAB', digest}));
  const server = await new Promise(resolve => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const reportHeaders = { Authorization: 'Bearer ' + token };
    assert.equal((await fetch(origin + '/reports')).status, 401);
    assert.equal((await fetch(origin + '/status')).status, 200);
    const options = {method:'POST', headers:{'Content-Type':'application/json'}};
    const body = {id, nickname:'Tester', answers:[...'ABCDABCDAB']};
    const submit = () => fetch(origin + '/submit', {...options, body:JSON.stringify(body)});
    const first = await submit();
    assert.equal(first.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await first.json(), {ok:true, ...grade(body.answers,'ABADABCDAB')});
    assert.equal((await submit()).status, 200);
    assert.equal(rows.size, 1);
    const pending = await (await fetch(origin + '/reports', {headers:reportHeaders})).json();
    assert.equal(pending.reports[0].nickname, 'Tester');
    assert.deepEqual(pending.reports[0].answers, body.answers);
    assert.equal((await fetch(origin + '/reports/' + id + '/delivered', {method:'POST',headers:reportHeaders})).status, 204);
    assert.deepEqual((await (await fetch(origin + '/reports', {headers:reportHeaders})).json()).reports, []);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
