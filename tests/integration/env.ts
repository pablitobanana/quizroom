// Base de test dédiée (jamais la base de développement).
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/quizroom_test?schema=public";
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-0123456789";
process.env.APP_URL ??= "http://localhost:3000";
process.env.QUIZROOM_DISABLE_RATE_LIMIT = "1";
