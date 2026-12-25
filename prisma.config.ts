import { definePrismaConfig } from "prisma/config";

export default definePrismaConfig({
  schema: "src/db/prisma/schema.prisma",
  migrations: {
    path: "src/db/prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
