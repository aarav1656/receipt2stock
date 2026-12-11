// Runs with the server: collects forwarded mail, watches wallet payments, and fills buckets that are due.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.R2S_TICK_MS === "0") return;
  const { pullMail, tick } = await import("./lib/engine");
  const every = Number(process.env.R2S_TICK_MS) || 20_000;
  const loop = async () => {
    await pullMail().catch((e: Error) => console.error("mail pull", e.message));
    await tick().catch((e: Error) => console.error("tick", e.message));
    setTimeout(loop, every);
  };
  setTimeout(loop, every);

  // mailboxes have their own loop, so a long first scan never delays a buy
  const { syncAll } = await import("./lib/inboxes");
  const inboxEvery = Number(process.env.R2S_INBOX_SYNC_MS) || 180_000;
  const inboxes = async () => {
    await syncAll().catch((e: Error) => console.error("inbox scan", e.message));
    setTimeout(inboxes, inboxEvery);
  };
  setTimeout(inboxes, Math.min(inboxEvery, 10_000));
}
