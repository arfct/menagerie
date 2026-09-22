import { applyD1Migrations, env } from "cloudflare:test";

// Every test file starts from the full schema. Storage is isolated per test
// by vitest-pool-workers, so this runs once per file and is cheap.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
