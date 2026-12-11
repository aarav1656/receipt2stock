// Delivers a raw message to the address's own mail server, as a forwarding mailbox does. Needs outbound port 25.
import { connect } from "node:net";
import { resolveMx } from "node:dns/promises";

export async function smtpSend(raw, to) {
  const [mx] = (await resolveMx(to.split("@")[1])).sort((a, b) => a.priority - b.priority);
  const socket = connect(25, mx.exchange);
  socket.setTimeout(30_000, () => socket.destroy(new Error("SMTP timed out")));
  let buffer = "";
  let said = "";
  const waiting = [];
  socket.on("data", (d) => {
    buffer += d;
    const done = buffer.match(/^(\d{3}) .*\r\n/m);
    if (done) {
      said = buffer.trim();
      waiting.shift()?.resolve(done[1]);
      buffer = "";
    }
  });
  socket.on("error", (e) => waiting.shift()?.reject(e));
  const reply = (line, want) =>
    new Promise((resolve, reject) => {
      waiting.push({ resolve, reject });
      if (line !== null) socket.write(line + "\r\n");
    }).then((code) => {
      if (!code.startsWith(want)) throw new Error("SMTP " + said + " after " + String(line).slice(0, 20));
    });
  // lines end in CRLF and a leading dot is doubled (RFC 5321 4.5.2)
  const body = raw.toString("latin1").replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..").replace(/\r\n$/, "");
  await reply(null, "2");
  await reply("EHLO receipt2stock.localdomain", "2");
  await reply("MAIL FROM:<>", "2");
  await reply("RCPT TO:<" + to + ">", "2");
  await reply("DATA", "3");
  socket.write(body + "\r\n", "latin1");
  await reply(".", "2");
  socket.end("QUIT\r\n");
}
