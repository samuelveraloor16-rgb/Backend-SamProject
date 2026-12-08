// Config explícita sin dotenv ni acceso a secretos; únicamente validación offline.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: './schema.prisma',
  datasource: { url: 'postgresql://offline:offline@127.0.0.1:1/offline' },
});
