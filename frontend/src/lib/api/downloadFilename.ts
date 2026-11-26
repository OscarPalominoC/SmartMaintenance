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
  // Parameters only (anchored after ";"), so "xfilename=" never counts.
  const extended = /(?:^|;)\s*filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(disposition);
  if (extended) {
    try {
      const decoded = baseName(decodeURIComponent(extended[2].trim().replace(/^"|"$/g, '')));
      if (decoded) return decoded;
    } catch {
      // Malformed percent-encoding: fall back to the plain parameter.
    }
  }
  const plain = /(?:^|;)\s*filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(disposition);
  if (!plain) return null;
  const value = plain[1] !== undefined ? plain[1].replace(/\\(.)/g, '$1') : plain[2];
  return baseName(value.trim());
}

function baseName(name: string): string | null {
  const last = name.split(/[\\/]/).pop()?.trim() ?? '';
  return last && last !== '.' && last !== '..' ? last : null;
}
