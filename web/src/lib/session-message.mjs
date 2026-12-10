export const sessionMessage = (host, account, expires) =>
  `Receipt2Stock\n${host}\nLet the agent buy tokenized stock for ${account} under the spend permission I sign.\nI am not a US person.\nExpires ${expires}`;
