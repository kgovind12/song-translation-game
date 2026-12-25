import { createClient } from "redis";

let client;
let connection;

export const getRedisClient = async ({ required = false } = {}) => {
  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    if (required) {
      throw new Error("Set REDIS_URL to enable Vercel multiplayer.");
    }
    return null;
  }

  if (!client) {
    client = createClient({ url });
    client.on("error", (error) => {
      console.error("Redis client error:", error.message);
    });
    connection = client.connect();
  }

  await connection;
  return client;
};
