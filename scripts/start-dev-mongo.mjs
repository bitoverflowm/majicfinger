#!/usr/bin/env node
import { MongoMemoryServer } from "mongodb-memory-server";

const port = Number(process.env.DEV_MONGO_PORT || 27018);
const server = await MongoMemoryServer.create({ instance: { port, ip: "127.0.0.1" } });
const uri = server.getUri("production");
process.stdout.write(`${uri}\n`);
process.on("SIGINT", async () => {
  await server.stop();
  process.exit(0);
});
await new Promise(() => {});