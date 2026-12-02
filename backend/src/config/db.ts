import mongoose from "mongoose";
import { logger } from "../utils/logger.js";

export async function connectDatabase(mongoUri: string): Promise<void> {
  await mongoose.connect(mongoUri);
  logger.info("Connected to MongoDB");
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}

export function getDatabaseStatus(): "connected" | "connecting" | "disconnected" {
  switch (mongoose.connection.readyState) {
    case 1:
      return "connected";
    case 2:
      return "connecting";
    default:
      return "disconnected";
  }
}
