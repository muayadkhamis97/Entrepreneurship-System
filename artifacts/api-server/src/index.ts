import app from "./app";
import { pool } from "@workspace/db";
import { logger } from "./lib/logger";
import {
  startZoomAttendanceSyncWorker,
  stopZoomAttendanceSyncWorker,
} from "./lib/zoom-attendance";
import {
  startCourseReminderWorker,
  stopCourseReminderWorker,
} from "./lib/course-reminders";
import {
  startGoogleCalendarSyncWorker,
  stopGoogleCalendarSyncWorker,
} from "./lib/googleCalendarSync";
import {
  startMentorFollowUpDigestWorker,
  stopMentorFollowUpDigestWorker,
} from "./lib/mentor-follow-up-digests";
import {
  startAnnouncementEmailWorker,
  stopAnnouncementEmailWorker,
} from "./lib/announcement-email";
import {
  startGoogleSheetsSyncWorker,
  stopGoogleSheetsSyncWorker,
} from "./lib/googleSheetsSync";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = app.listen(port, () => {
  logger.info({ port }, "Server listening");
  startZoomAttendanceSyncWorker();
  startCourseReminderWorker();
  startGoogleCalendarSyncWorker();
  startMentorFollowUpDigestWorker();
  startAnnouncementEmailWorker();
  startGoogleSheetsSyncWorker();
});

server.on("error", (error) => {
  logger.error({ err: error }, "Error listening on port");
  process.exit(1);
});

let shutdownStarted = false;

async function shutdown(signal: "SIGINT" | "SIGTERM"): Promise<void> {
  if (shutdownStarted) return;
  shutdownStarted = true;
  logger.info({ signal }, "Graceful shutdown started");

  const forceExitTimer = setTimeout(() => {
    logger.error({ signal }, "Graceful shutdown exceeded 10 seconds");
    process.exit(1);
  }, 10_000);

  const serverClosed = server.listening
    ? new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      })
    : Promise.resolve();

  try {
    await Promise.all([
      stopZoomAttendanceSyncWorker(),
      stopCourseReminderWorker(),
      stopGoogleCalendarSyncWorker(),
      stopMentorFollowUpDigestWorker(),
      stopAnnouncementEmailWorker(),
      stopGoogleSheetsSyncWorker(),
    ]);
    await serverClosed;
    await pool.end();
    clearTimeout(forceExitTimer);
    logger.info("Graceful shutdown completed");
  } catch (error) {
    clearTimeout(forceExitTimer);
    logger.error({ err: error }, "Graceful shutdown failed");
    process.exit(1);
  }
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
