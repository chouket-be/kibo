export function sourceLink(source: string) {
  const citation = source.trim();
  const named = /^\[([^\]]+)\]\((https:\/\/[^\s]+)\)$/i.exec(citation);
  const href = named?.[2] ?? citation;
  if (!/^https:\/\/[^\s\\]+$/i.test(href)) return null;
  try {
    const url = new URL(href);
    if (url.username || url.password) return null;
    return { label: named?.[1] ?? url.hostname, href: url.href };
  } catch {
    return null;
  }
}
