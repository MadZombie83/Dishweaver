/** FCC has its own explicit household trust boundary; recipe-page URLs use a separate policy. */
export function fccOrigin(value: string, allowLegacyHttp = false): string {
  const input = value.trim();
  if (!input) throw new Error("Enter the Family Command Center address shown with the pairing code.");
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`); }
  catch { throw new Error("That server address doesn't look right. It should look like https://your-household.duckdns.org."); }
  if (input.length > 2000 || url.username || url.password || !url.hostname) throw new Error("Use the household server's https address without a username or password.");
  if (url.protocol !== "https:" && !(allowLegacyHttp && url.protocol === "http:")) {
    throw new Error("Family Command Center now connects over https. Use the https address shown with the pairing code.");
  }
  return url.origin;
}
