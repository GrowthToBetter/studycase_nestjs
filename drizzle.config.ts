import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema/index.ts',
  out: './drizzle',
  schemaFilter: ['event_ticket'],
  migrations: {
    schema: 'event_ticket',
  },
  dbCredentials: {
    url: process.env.DIRECT_URL!,
  },
});
