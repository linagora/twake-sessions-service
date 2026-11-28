/**
 * Alive while the client has been seen connected within the last `graceMs`.
 * The client keeps reconnecting on its own, so this only restarts a client
 * stuck disconnected; the grace has to outlast broker outages a restart would
 * not fix. Connection state is sampled on each call, so the probe period must
 * stay well under `graceMs`.
 */
export function createLiveness(isConnected: () => boolean, graceMs: number, now = Date.now) {
  let lastConnected = now();
  return () => {
    if (isConnected()) {
      lastConnected = now();
    }
    return now() - lastConnected <= graceMs;
  };
}
