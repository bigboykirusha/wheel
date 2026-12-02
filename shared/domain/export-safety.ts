const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/

/**
 * Neutralizes CSV/XLSX formula injection triggers (=, +, -, @, \t, \r) per AC-RED-03 & OWASP.
 */
export function neutralizeSpreadsheetFormula(value: unknown): string {
  if (value === null || value === undefined) return ''
  const str = String(value).replace(/\0/g, '')
  if (!str) return ''
  if (FORMULA_TRIGGER_RE.test(str)) {
    return `'${str}`
  }
  return str
}

function escapeCsvCell(value: unknown): string {
  const safe = neutralizeSpreadsheetFormula(value)
  if (/[",;\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

/**
 * Produces a UTF-8 BOM formula-safe CSV document compatible with Russian Excel & LibreOffice.
 */
export function serializeFormulaSafeCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>
): string {
  const lines: string[] = []
  lines.push(headers.map(escapeCsvCell).join(','))
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
