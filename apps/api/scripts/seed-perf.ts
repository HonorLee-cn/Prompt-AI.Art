import { performance } from 'node:perf_hooks';
import { pool, closeDb } from '../src/db/client';
import { listPublicPrompts } from '../src/prompts/service';

const COUNT = Number(process.env.PERF_COUNT ?? 10_000);

async function seed(): Promise<void> {
  await pool.query(`
    INSERT INTO tags (slug, name_zh)
    SELECT 'perf-tag-' || g, '标签' || g
    FROM generate_series(0, 19) g
    ON CONFLICT DO NOTHING
  `);

  await pool.query(
    `
    INSERT INTO prompts (
      slug, short_code, type, title, prompt_zh, prompt_en,
      nsfw_level, visibility, review_status, content_hash, reviewed_hash,
      published_at, search_text, created_at, updated_at
    )
    SELECT
      'perf-' || g,
      'perf' || g,
      'image',
      'Perf prompt ' || g,
      '性能测试 ' || g,
      'perf test ' || g,
      0,
      'public',
      'approved',
      md5('perf-' || g),
      md5('perf-' || g),
      now() - (g || ' seconds')::interval,
      'perf prompt ' || g || ' 性能测试 标签' || (g % 20),
      now(),
      now()
    FROM generate_series(1, $1) g
    ON CONFLICT DO NOTHING
  `,
    [COUNT],
  );

  await pool.query(`
    INSERT INTO prompt_tags (prompt_id, tag_id)
    SELECT p.id, t.id
    FROM prompts p
    JOIN tags t ON t.slug = 'perf-tag-' || ((substring(p.slug from 6))::int % 20)
    WHERE p.slug LIKE 'perf-%'
    ON CONFLICT DO NOTHING
  `);

  await pool.query(`
    UPDATE tags
    SET usage_count = (SELECT count(*)::int FROM prompt_tags WHERE tag_id = tags.id)
    WHERE slug LIKE 'perf-tag-%'
  `);
}

async function cleanup(): Promise<void> {
  await pool.query(`DELETE FROM prompts WHERE slug LIKE 'perf-%'`);
  await pool.query(`DELETE FROM tags WHERE slug LIKE 'perf-tag-%'`);
}

async function measure(label: string, run: () => Promise<unknown>): Promise<void> {
  const times: number[] = [];
  for (let index = 0; index < 5; index += 1) {
    const started = performance.now();
    await run();
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  const avg = times.reduce((sum, value) => sum + value, 0) / times.length;
  console.log(
    `${label}: avg=${avg.toFixed(1)}ms p95=${times[Math.floor(times.length * 0.95)]?.toFixed(1)}ms`,
  );
}

async function main(): Promise<void> {
  console.log(`seeding ${COUNT} prompts...`);
  await cleanup();
  await seed();

  try {
    await measure('search 中文 (newest)', () =>
      listPublicPrompts({
        limit: 24,
        q: '性能测试',
        sort: 'newest',
        viewer: null,
      }),
    );

    await measure('tag filter (popular)', () =>
      listPublicPrompts({
        limit: 24,
        tags: 'perf-tag-3',
        sort: 'popular',
        viewer: null,
      }),
    );

    await measure('search + tag (random)', () =>
      listPublicPrompts({
        limit: 24,
        q: 'perf',
        tags: 'perf-tag-3',
        sort: 'random',
        seed: 'perf-seed',
        viewer: null,
      }),
    );
  } finally {
    await cleanup();
  }
}

try {
  await main();
} finally {
  await closeDb();
}
