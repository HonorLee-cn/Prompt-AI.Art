import { Router, type Request } from 'express';
import { z } from 'zod';
import { searchSuggestions } from '../tags/service';

const suggestQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
});

export const searchRouter = Router();

function canSeeNsfw(req: Request): boolean {
  const user = req.auth?.user;
  return Boolean(user && (user.role === 'admin' || user.nsfwPref));
}

searchRouter.get('/suggest', async (req, res) => {
  const query = suggestQuerySchema.parse(req.query);
  res.json(await searchSuggestions(query.q, canSeeNsfw(req)));
});
