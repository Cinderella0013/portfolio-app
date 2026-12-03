const form = document.querySelector('#quiz');
const button = document.querySelector('#submit-quiz');
const status = document.querySelector('#quiz-status');
const result = document.querySelector('#quiz-result');
const fields = [...form.querySelectorAll('fieldset')];
const endpoint = '/api/c-basics';
let submission;
let sent = false;

async function ready() {
  try {
    const response = await fetch(endpoint + '/status', { cache: 'no-store' });
    if (response.ok && (await response.json()).ready && globalThis.crypto?.randomUUID) {
      status.textContent = '';
      button.disabled = false;
      return;
    }
  } catch {}
  status.textContent = 'ยังไม่เปิดรับคำตอบ ลองเปิดหน้านี้ใหม่ภายหลัง';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (button.disabled || sent) return;
  const data = new FormData(form);
  const nickname = String(data.get('nickname') ?? '').trim();
  if (!nickname) {
    status.textContent = 'กรุณากรอกชื่อเล่น';
    form.elements.nickname.focus();
    return;
  }
  const answers = fields.map((_, i) => data.get('q' + (i + 1)));
  if (answers.some((choice) => !['A', 'B', 'C', 'D'].includes(choice))) {
    status.textContent = 'กรุณาตอบให้ครบทั้ง 10 ข้อ';
    return;
  }
  const fingerprint = JSON.stringify([nickname, answers]);
  if (submission?.fingerprint !== fingerprint) submission = { fingerprint, id: crypto.randomUUID() };
  button.disabled = true;
  status.textContent = 'กำลังส่งคำตอบ…';
  try {
    const response = await fetch(endpoint + '/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: submission.id, nickname, answers }),
    });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!data.ok || !Number.isInteger(data.score) || !Array.isArray(data.correct) ||
        data.correct.length !== fields.length || data.correct.some((x) => typeof x !== 'boolean') ||
        data.score !== data.correct.filter(Boolean).length) throw new Error();
    result.querySelector('h2').textContent = 'คะแนน ' + data.score + ' / 10';
    const rows = data.correct.map((correct, i) => {
      const row = document.createElement('li');
      row.textContent = 'ข้อ ' + (i + 1) + ': ' + (correct ? 'ถูก' : 'ผิด');
      row.className = correct ? 'correct' : 'incorrect';
      return row;
    });
    result.querySelector('ol').replaceChildren(...rows);
    sent = true;
    form.querySelectorAll('input').forEach((input) => { input.disabled = true; });
    status.textContent = 'ส่งคำตอบสำเร็จ';
    result.hidden = false;
    result.focus();
  } catch {
    status.textContent = 'ยังยืนยันการส่งไม่ได้ กรุณากดส่งอีกครั้งโดยไม่เปลี่ยนคำตอบ';
    button.disabled = false;
  }
});

void ready();
