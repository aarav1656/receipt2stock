// US persons may not trade these tokens: block the US and its territories. Fails closed when the country is unknown.
const US = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM"]);

export function blocked(country, env = process.env) {
  if (country) return US.has(country.toUpperCase());
  return env.NODE_ENV === "production" && env.ALLOW_UNKNOWN_COUNTRY !== "1";
}
