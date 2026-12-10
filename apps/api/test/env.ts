import { inject } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = inject('databaseUrl');
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789abcdef';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-0123456789abcdef';
process.env.DEMO_MODE = 'false';
process.env.RUN_JOBS = 'false';
process.env.LOGIN_RATE_LIMIT = '30';
delete process.env.REDIS_URL;
