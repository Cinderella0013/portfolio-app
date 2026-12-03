import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { prisma } from '../../config/prisma.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { grade, validDigest, validId, validKey, validReporter, validSubmission } from './quiz.core.js';

export function createQuizRouter({
  db = prisma.cBasicsSubmission,
  key = process.env.C_BASICS_ANSWER_KEY,
  digest = process.env.C_BASICS_REPORTER_SHA256,
} = {}) {
  const router = Router();
  const ready = validKey(key) && validDigest(digest);
  const failure = (res, status, code) => res.status(status).json({ ok: false, code });
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/status', (_req, res) => res.json({ ready }));
  router.post('/submit', rateLimit({ windowMs: 60_000, max: 12, standardHeaders: 'draft-7', legacyHeaders: false }), asyncHandler(async (req, res) => {
    if (!ready) return failure(res, 503, 'QUIZ_NOT_READY');
    if (!req.is('application/json')) return failure(res, 415, 'JSON_REQUIRED');
    const data = validSubmission(req.body);
    if (!data) return failure(res, 400, 'INVALID_SUBMISSION');
    const { id, nickname, answers } = data;
    const result = grade(answers, key);
    let item = await db.findUnique({ where: { id } });
    if (!item) {
      try {
        item = await db.create({ data: { id, nickname, answers, ...result, deliveredAt: null } });
      } catch (error) {
        if (error?.code !== 'P2002') throw error;
        item = await db.findUnique({ where: { id } });
        if (!item) throw error;
      }
    }
    if (item.nickname !== nickname || item.answers.join('') !== answers.join('')) {
      return failure(res, 409, 'SUBMISSION_ID_USED');
    }
    return res.json({ ok: true, score: item.score, correct: item.correct });
  }));

  router.use('/reports', (req, res, next) => {
    if (!ready || !validReporter(req.get('Authorization'), digest)) return failure(res, 401, 'UNAUTHORIZED');
    return next();
  });
  router.get('/reports', asyncHandler(async (_req, res) => {
    const reports = await db.findMany({
      where: { deliveredAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 25,
      select: { id: true, nickname: true, answers: true, correct: true, score: true, createdAt: true },
    });
    res.json({ ok: true, reports });
  }));
  router.post('/reports/:id/delivered', asyncHandler(async (req, res) => {
    if (!validId(req.params.id)) return failure(res, 400, 'INVALID_ID');
    await db.updateMany({ where: { id: req.params.id, deliveredAt: null }, data: { deliveredAt: new Date() } });
    res.status(204).end();
  }));
  return router;
}
export default createQuizRouter();
