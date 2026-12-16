/** Calls `request` again when it fails (API restarting, network drop), waiting longer each time; throws the last error. */
export async function withRetry(request, { attempts = 4, delayMs = 1500, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await wait(delayMs * attempt);
    }
  }
}
