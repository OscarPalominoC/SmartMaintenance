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
    // RFC 5987: charset'language'value. Only UTF-8 is decoded; any other charset
    // (or a malformed value) falls back to the plain filename= parameter.
    const match = /^([^']*)'[^']*'(.*)$/.exec(extended);
    if (match && match[1].trim().toLowerCase() === 'utf-8') {
      try {
        const decoded = baseName(decodeURIComponent(match[2]));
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

function baseName(name: string): string | null {
  const last = name.split(/[\\/]/).pop()?.trim() ?? '';
  return last && last !== '.' && last !== '..' ? last : null;
}
