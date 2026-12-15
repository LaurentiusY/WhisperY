const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function isPrivateIPv4(host: string): boolean {
  const [first, second] = host.split(".").map(Number);
  if (first === 10 || first === 127) return true;
  if (first === 192 && second === 168) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 100 && second >= 64 && second <= 127) return true;
  if (first === 169 && second === 254) return true;
  return host === "0.0.0.0";
}

function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  // Public names such as 10.example.com must not pass as addresses
  if (IPV4_PATTERN.test(h)) return isPrivateIPv4(h);
  if (h === "localhost" || h === "::1") return true;

  const isIPv6 = h.includes(":");
  if (isIPv6 && (h.startsWith("fe80") || h.startsWith("fc") || h.startsWith("fd"))) return true;
  if (h.endsWith(".local")) return true;

  return false;
}

export function isSecureEndpoint(url: string): boolean {
  try {
    const parsed = new URL(url);
    // fetch rejects URLs with credentials and repeats them in its error message
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === "https:" || isPrivateHost(parsed.hostname);
  } catch {
    return false;
  }
}
