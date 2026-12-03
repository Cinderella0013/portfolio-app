import { createHash, timingSafeEqual } from 'node:crypto';

export const validId = (value) => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
export const validKey = (value) => typeof value === 'string' && /^[A-D]{10}$/.test(value);
export const validDigest = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export function validSubmission(body) {
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 3) return null;
  const { id, nickname, answers } = body;
  if (!validId(id) || typeof nickname !== 'string' ||
      /[\p{Cc}\p{Cf}]/u.test(nickname) || nickname.trim().length < 1 || nickname.trim().length > 32 ||
      !Array.isArray(answers) || answers.length !== 10 ||
      !answers.every((answer) => typeof answer === 'string' && /^[A-D]$/.test(answer))) return null;
  return { id, nickname: nickname.trim(), answers };
}

export function grade(answers, key) {
  const correct = answers.map((answer, index) => answer === key[index]);
  return { score: correct.filter(Boolean).length, correct };
}

export function validReporter(header, configuredDigest) {
  if (!validDigest(configuredDigest) || typeof header !== 'string') return false;
  const match = /^Bearer ([a-f0-9]{64})$/.exec(header);
  return Boolean(match && timingSafeEqual(
    createHash('sha256').update(match[1]).digest(),
    Buffer.from(configuredDigest, 'hex'),
  ));
}
