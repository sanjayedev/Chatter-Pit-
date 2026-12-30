export const MAX_TEXT = 4000;
export const MAX_IMAGE = 1_500_000;

// Six-character IDs were issued by the original client.
export function validId(id) {
  return typeof id === "string" && /^cp_[a-zA-Z0-9_-]{6,20}$/.test(id);
}

export function parseInvite(value) {
  const input = value.trim();
  if (validId(input)) return input;
  try {
    const url = new URL(input);
    if (!["https:", "http:"].includes(url.protocol)) return "";
    const id = url.pathname.match(/\/u\/([^/]+)\/?$/)?.[1];
    return validId(id) ? id : "";
  } catch {
    return "";
  }
}
