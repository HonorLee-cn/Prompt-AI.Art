import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://localhost:5432/prompt_ai_art_test',
      RATE_LIMIT_ENABLED: 'false',
      CAPTCHA_ENABLED: 'false',
      MAIL_TRANSPORT: 'file',
      UPLOAD_DIR: 'var/test-upload',
    },
  },
});
