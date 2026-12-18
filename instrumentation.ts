export async function register() {
  // Only in the Node.js server (not the edge runtime or the build).
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { ensureTrip } = await import("./lib/trips");
  try { ensureTrip(); } catch (e) { console.error("[startup] trip:", e); }

  // The nightly backup and the daily update check, each hour.
  const { nightlyBackup } = await import("./lib/backupCore");
  const { backupConfig } = await import("./lib/backup");
  const { checkForUpdate } = await import("./lib/updateCore");
  const { sendReminders } = await import("./lib/reminders");
  const jobs = async () => {
    await nightlyBackup(backupConfig).catch((e) => console.error("[backup] nightly copy failed", e));
    await checkForUpdate("rayderc/redline");
    await sendReminders().catch((e) => console.error("[reminders]", e));
  };
  setTimeout(jobs, 60_000).unref();
  setInterval(jobs, 60 * 60 * 1000).unref();
}
