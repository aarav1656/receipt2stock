// One signature when the user authorizes the agent; after that, receipts buy without a popup.
import { createHmac, timingSafeEqual } from "node:crypto";

export { sessionMessage } from "./session-message.mjs";

const mac = (secret, body) => createHmac("sha256", secret).update(body).digest("hex");

export function issue(secret, account, expires) {
  const body = account.toLowerCase() + "." + expires;
  return body + "." + mac(secret, body);
}

export function check(secret, token, account, now = Date.now()) {
  const [who, expires, tag] = String(token ?? "").split(".");
  if (!tag || who !== account.toLowerCase() || !(Number(expires) > now)) return false;
  const want = Buffer.from(mac(secret, who + "." + expires));
  return tag.length === want.length && timingSafeEqual(Buffer.from(tag), want);
}
