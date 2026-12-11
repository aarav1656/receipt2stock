// Which of a user's verified receipts repeat, and what each plan sets aside a month. Pure functions.
const PLANS = {
  Netflix: [[/netflix/i, "Netflix"]],
  Apple: [[/iCloud\+/i, "iCloud+"], [/\bApple (Music|TV\+|One|Arcade)\b/i]],
  YouTube: [[/YouTube (Premium|Music)/i]],
  Google: [[/YouTube (Premium|Music)/i], [/Google One/i, "Google One"]],
  Amazon: [[/Prime (membership|monthly|annual)/i, "Amazon Prime"]],
  "Prime Video": [[/Prime Video (subscription|channel)/i, "Prime Video"]],
  Microsoft: [[/Microsoft 365/i, "Microsoft 365"], [/Game Pass/i, "Game Pass"]],
  Xbox: [[/Game Pass/i, "Game Pass"]],
  Uber: [[/Uber One/i, "Uber One"]],
};
// receipts advertise plans the buyer does not have
const PITCH = /\b(join|try|get|start|save|free|upgrade|learn more)\b/i;
const YEARLY = /\b(annual|yearly|12[- ]months?|per year|\/year)\b/i;

// The plan a receipt bills for: named in its subject, or on a body line that carries the price.
export function planOf(brand, subject, text) {
  const plans = PLANS[brand];
  if (!plans) return null;
  const lines = [subject, ...text.split("\n")];
  for (const [pattern, label] of plans)
    for (let i = 0; i < lines.length; i++) {
      const hit = lines[i].match(pattern);
      if (!hit || PITCH.test(lines[i])) continue;
      const near = lines.slice(i, i + 3).join(" ");
      if (i === 0 || brand === "Netflix" || /\d[.,]\d{2}(?!\d)/.test(near)) return { plan: label ?? hit[0], yearly: YEARLY.test(near) };
    }
  return null;
}

const DAY = 86_400_000;

// From verified receipt mail only: a named plan, or the same total from the same company a month apart.
export function subscriptions(items) {
  const groups = new Map();
  for (const i of items) {
    if (i.source !== "email" || !i.units || (i.status !== "pending" && i.status !== "bought")) continue;
    const key = i.merchant + "|" + (i.plan ?? i.total + " " + i.currency);
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups.values()].flatMap((group) => {
    group.sort((a, b) => (a.sent ?? a.at) - (b.sent ?? b.at));
    const monthly = group.some((i, n) => {
      const gap = n && ((i.sent ?? i.at) - (group[n - 1].sent ?? group[n - 1].at)) / DAY;
      return gap >= 25 && gap <= 35;
    });
    const last = group.at(-1);
    if (!last.plan && !monthly) return [];
    return [{ merchant: last.merchant, plan: last.plan ?? last.merchant, symbol: last.symbol, units: Math.round(Number(last.units) / (last.yearly ? 12 : 1)), count: group.length }];
  });
}
