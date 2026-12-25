import { defineConfig, env } from "@prisma/prisma7/config";

export default defineConfig({
  schema: "src/db/prisma/schema.prisma",
  migrations: {
    path: "src/db/prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
