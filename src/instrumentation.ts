export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build" || process.env.PUSH_WORKER_ENABLED === "0") return;
  const { startPushScheduler } = await import("@/lib/push-notifications");
  startPushScheduler();
}
