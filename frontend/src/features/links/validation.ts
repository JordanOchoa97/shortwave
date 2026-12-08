const authority = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::([0-9]{1,5}))?$/i;
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function validateDestination(value: string): string | undefined {
  if (!value.trim()) return "Enter a destination URL.";
  if (!/^https?:\/\//i.test(value)) return "Enter an absolute URL starting with https:// or http://.";
  if (value.length > 2048) return "Use a URL with at most 2,048 characters.";
  if (!/^[A-Za-z0-9:/?#[\]@!$&'()*+,;=._~%-]+$/.test(value)
      || /%(?![0-9a-f]{2})|%(?:[01][0-9a-f]|7f|5c)/i.test(value)) {
    return "Remove spaces, control characters, or unsupported URL characters.";
  }

  const name = value.slice(value.indexOf("://") + 3).split(/[/?#]/, 1)[0];
  const parts = authority.exec(name);
  if (parts && URL.canParse(value)) {
    const [, host, port] = parts;
    if (port === undefined || (Number(port) >= 1 && Number(port) <= 65535)) {
      if (host.startsWith("[")) return;
      const labels = host.split(".");
      const numericSuffix = /^(?:[0-9]+|0x[0-9a-f]*)$/i.test(labels[labels.length - 1]);
      if (host.length <= 253 && labels.every((label) => dnsLabel.test(label))
          && (!numericSuffix || new URL(value).hostname === host)) return;
    }
  }
  return "Enter a valid hostname and port without embedded credentials.";
}
