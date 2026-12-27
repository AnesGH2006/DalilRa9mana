/** Fired when the user completes a meaningful task — used to time the PWA install prompt. */
export const TASK_COMPLETE_EVENT = "dalil:task-complete";

export function emitTaskComplete(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TASK_COMPLETE_EVENT));
}
