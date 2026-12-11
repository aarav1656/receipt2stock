// Merchant ownership graph: the brand that sent the receipt -> the listed parent whose stock token the buyer gets.
// A receipt is accepted only from these domains (the merchant's own, or its known receipt-sending one).
// `senders` limits domains that also carry other people's text (notifications, invites, messages).
const AMAZON_TLDS = ["com", "co.uk", "de", "fr", "it", "es", "ca", "co.jp", "in", "com.au", "com.br", "com.mx", "nl", "se", "pl", "ae", "sa", "sg", "com.tr", "eg", "com.be", "ie"];
const BILLING = /^(billing|receipts?|invoices?|no-?reply|payments?)([-+._].*)?$/;

/** @type {[string, string, string[], RegExp?][]} */
const TABLE = [
  ["Netflix", "NFLXc", ["netflix.com"]],
  ["Uber", "UBERc", ["uber.com"]],
  ["Amazon", "AMZNc", AMAZON_TLDS.map((t) => "amazon." + t)],
  ["AWS", "AMZNc", ["aws.amazon.com"]],
  ["Prime Video", "AMZNc", ["primevideo.com"]],
  ["Whole Foods", "AMZNc", ["wholefoodsmarket.com"]],
  ["Audible", "AMZNc", ["audible.com", "audible.co.uk", "audible.de", "audible.in"]],
  ["Twitch", "AMZNc", ["twitch.tv"]],
  ["Apple", "AAPLc", ["apple.com"]],
  ["YouTube", "GOOGLc", ["youtube.com"]],
  ["Google", "GOOGLc", ["google.com"], /^(googleplay-noreply|googlestore-noreply|payments-noreply|googleone-noreply)$/],
  ["Instagram", "METAc", ["instagram.com"], BILLING],
  ["WhatsApp", "METAc", ["whatsapp.com"], BILLING],
  ["Meta", "METAc", ["facebookmail.com", "meta.com"], /^(advertise-noreply|receipts?|billing|invoices?|payments?)([-+._].*)?$/],
  ["Microsoft", "MSFTc", ["microsoft.com"], /(no-?reply|billing|invoice|receipt)/],
  ["Xbox", "MSFTc", ["xbox.com"]],
  ["LinkedIn", "MSFTc", ["linkedin.com"], /^(billing|receipts?|invoices?|payments?)([-+._].*)?$/],
  ["GitHub", "MSFTc", ["github.com"], /^(billing|noreply)$/],
  ["McDonald's", "MCDc", ["mcdonalds.com", "mcdonalds.co.uk", "mcdonalds.de", "mcdonalds.fr", "mcdonalds.ca", "mcdonalds.com.au"]],
  ["Starbucks", "SBUXc", ["starbucks.com", "starbucks.co.uk", "starbucks.ca"]],
  ["DoorDash", "DASHc", ["doordash.com"]],
  ["KFC", "YUMc", ["kfc.com", "kfc.co.uk"]],
  ["Pizza Hut", "YUMc", ["pizzahut.com", "pizzahut.co.uk"]],
  ["Taco Bell", "YUMc", ["tacobell.com"]],
  ["Chipotle", "CMGc", ["chipotle.com"]],
  ["Wendy's", "WENc", ["wendys.com"]],
  ["Chili's", "EATc", ["chilis.com"]],
  ["Dutch Bros", "BROSc", ["dutchbros.com"]],
  ["Krispy Kreme", "DNUTc", ["krispykreme.com"]],
  ["Papa Johns", "PZZAc", ["papajohns.com"]],
  ["Sweetgreen", "SGc", ["sweetgreen.com"]],
  ["Target", "TGTc", ["target.com"]],
  ["Ulta", "ULTAc", ["ulta.com"]],
  ["Lululemon", "LULUc", ["lululemon.com"]],
  ["Gap", "GAPc", ["gap.com", "oldnavy.com"]],
  ["Chewy", "CHWYc", ["chewy.com"]],
  ["GameStop", "GMEc", ["gamestop.com"]],
  ["Lyft", "LYFTc", ["lyft.com", "lyftmail.com"]],
  ["Southwest", "LUVc", ["southwest.com"]],
  ["American Airlines", "AALc", ["aa.com"]],
  ["Xfinity", "CMCSAc", ["xfinity.com", "comcast.com"]],
  ["PlayStation", "SONYc", ["playstation.com", "playstationemail.com"]],
  ["Adobe", "ADBEc", ["adobe.com"]],
  ["Duolingo", "DUOLc", ["duolingo.com"]],
  ["Peloton", "PTONc", ["onepeloton.com"]],
  ["Reddit", "RDDTc", ["reddit.com"], BILLING],
  ["Snapchat", "SNAPc", ["snapchat.com"], BILLING],
  ["Tesla", "TSLAc", ["tesla.com"]],
];
export const BRANDS = TABLE.map(([name, symbol, domains, senders]) => ({ name, symbol, domains, senders }));

export const within = (domain, parent) => domain === parent || domain.endsWith("." + parent);

// The most specific brand domain wins, so aws.amazon.com is AWS and amazon.com is Amazon.
export function merchantFor(address) {
  const at = String(address ?? "").lastIndexOf("@");
  if (at < 1) return null;
  const local = address.slice(0, at).toLowerCase();
  const domain = address.slice(at + 1).toLowerCase();
  if (domain.startsWith("marketplace.")) return null; // buyer and seller messages
  let best = null;
  for (const brand of BRANDS)
    for (const root of brand.domains)
      if (within(domain, root) && (!best || root.length > best.root.length)) best = { ...brand, root };
  if (!best || (best.senders && !best.senders.test(local))) return null;
  return best;
}
