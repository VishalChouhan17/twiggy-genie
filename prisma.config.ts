import { defineConfig } from "@prisma/prisma7/config";

export default defineConfig({
  schema: "src/db/prisma/schema.prisma",
  migrations: {
    path: "src/db/prisma/migrations",
  },
  datasource: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://user:pass@localhost:5432/twiggy",
  },
});
