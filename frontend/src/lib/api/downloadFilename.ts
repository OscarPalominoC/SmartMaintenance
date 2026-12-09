/**
 * File name for a downloaded report (C-06).
 *
 * The server chooses the name (Content-Disposition); the RFC 5987 `filename*` form
 * wins over `filename`. Path segments are stripped so a header can never point
 * outside the downloads folder. Without a usable header the name falls back to
 * `report_<id>` plus an extension derived from the Content-Type.
 */
export function reportDownloadFilename(id: number, disposition: string | null, contentType: string | null): string {
  const fromHeader = parseDispositionFilename(disposition);
  if (fromHeader) return fromHeader;
  const type = (contentType || '').toLowerCase();
  if (type.includes('spreadsheetml') || type.includes('excel')) return `report_${id}.xlsx`;
  if (type.includes('csv')) return `report_${id}.csv`;
  return `report_${id}.pdf`;
}

function parseDispositionFilename(disposition: string | null): string | null {
  if (!disposition) return null;
  const params = dispositionParams(disposition);
  const extended = params.get('filename*');
  if (extended !== undefined) {
    // RFC 5987: charset'language'value. UTF-8 and ISO-8859-1 (the two the RFC requires)
    // are decoded; another charset or a malformed value falls back to filename=.
    const match = /^([^']*)'[^']*'(.*)$/.exec(extended);
    const charset = match?.[1].trim().toLowerCase();
    if (match && (charset === 'utf-8' || charset === 'iso-8859-1')) {
      try {
        const raw =
          charset === 'utf-8'
            ? decodeURIComponent(match[2])
            : match[2].replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
        const decoded = baseName(raw);
        if (decoded) return decoded;
      } catch {
        // Malformed percent-encoding: fall back to the plain parameter.
      }
    }
  }
  const plain = params.get('filename');
  return plain === undefined ? null : baseName(plain.trim());
}

/**
 * Splits the header into its parameters, respecting quoted strings, so a ";" or
 * "filename*=" inside a quoted value is never read as a separate parameter.
 * The first occurrence of each name wins; names are case-insensitive.
 */
function dispositionParams(header: string): Map<string, string> {
  const params = new Map<string, string>();
  // The disposition type ("attachment") is optional here: if the first segment is
  // already a parameter, start parsing at the beginning (as a virtual ";").
  const firstSemi = header.indexOf(';');
  const firstSegment = firstSemi < 0 ? header : header.slice(0, firstSemi);
  let i = firstSegment.includes('=') ? -1 : firstSemi;
  if (i < 0 && !firstSegment.includes('=')) return params;
  while (i < header.length) {
    i++; // skip ";"
    const eq = header.indexOf('=', i);
    const semi = header.indexOf(';', i);
    if (eq < 0 || (semi >= 0 && semi < eq)) {
      if (semi < 0) break;
      i = semi;
      continue;
    }
    const name = header.slice(i, eq).trim().toLowerCase();
    let j = eq + 1;
    while (j < header.length && /\s/.test(header[j])) j++;
    let value = '';
    if (header[j] === '"') {
      j++;
      while (j < header.length && header[j] !== '"') {
        if (header[j] === '\\' && j + 1 < header.length) j++;
        value += header[j];
        j++;
      }
      // Never closed: the header is malformed, so the parameter is dropped.
      if (j >= header.length) break;
      j++; // closing quote
      const next = header.indexOf(';', j);
      i = next < 0 ? header.length : next;
    } else {
      const next = header.indexOf(';', j);
      value = header.slice(j, next < 0 ? header.length : next).trim();
      i = next < 0 ? header.length : next;
    }
    if (name && !params.has(name)) params.set(name, value);
  }
  return params;
}

const MAX_NAME = 180;

/**
 * A name safe to save on any system (C-23): only the last path segment, without control
 * characters, with the characters Windows forbids replaced, without leading dots (no
 * hidden files) or trailing dots and spaces, and at most MAX_NAME characters with the
 * extension kept. Null when nothing usable is left.
 */
function baseName(name: string): string | null {
  const last = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = last
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/^[\s.]+/, '')
    .replace(/[\s.]+$/, '');
  if (!cleaned) return null;
  if (cleaned.length <= MAX_NAME) return cleaned;
  const dot = cleaned.lastIndexOf('.');
  const ext = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : '';
  return cleaned.slice(0, MAX_NAME - ext.length) + ext;
}
