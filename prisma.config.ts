import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// `process.env` plutôt que `env()` : `prisma generate` doit fonctionner sans base
// (postinstall, CI). Les commandes qui touchent la base échoueront proprement sans URL.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx --tsconfig tsconfig.base.json prisma/seed.ts',
  },
  datasource: {
    url: process.env['DATABASE_URL'] ?? '',
  },
});
