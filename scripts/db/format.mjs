// Small terminal formatting helpers for the db CLI. No dependencies.

const MAX_CELL = 80

function cell(value, maxWidth = MAX_CELL) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'boolean') return value ? 't' : 'f'
  if (value instanceof Date) return value.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '+00')
  let text
  if (Array.isArray(value)) text = `{${value.map((v) => cell(v, maxWidth)).join(',')}}`
  else if (typeof value === 'object') text = JSON.stringify(value)
  else text = String(value)
  text = text.replace(/\s*\n\s*/g, ' ').replace(/\t/g, ' ')
  return text.length > maxWidth ? `${text.slice(0, maxWidth - 1)}…` : text
}

/**
 * Prints rows as an aligned table. `columns` preserves the query's column order (also for zero
 * rows, where row objects carry no keys).
 */
export function printTable(rows, columns) {
  const names = columns?.length ? columns : Object.keys(rows[0] ?? {})
  if (!rows.length || !names.length) {
    console.log('(0 rows)')
    return
  }
  const body = rows.map((row) => names.map((name) => cell(row[name])))
  const widths = names.map((name, i) => Math.max(name.length, ...body.map((row) => row[i].length)))
  const line = (cells) => cells.map((value, i) => value.padEnd(widths[i])).join(' | ').trimEnd()
  console.log(line(names))
  console.log(widths.map((width) => '-'.repeat(width)).join('-+-'))
  for (const row of body) console.log(line(row))
  console.log(`(${rows.length} ${rows.length === 1 ? 'row' : 'rows'})`)
}

/** JSON output; bigint values (postgres.js may return them) become strings so JSON stays valid. */
export function printJson(value) {
  console.log(
    JSON.stringify(
      value,
      (_key, v) => (typeof v === 'bigint' ? v.toString() : v),
      2,
    ),
  )
}

/** Prints one or more postgres.js results (multi-statement SQL returns an array of results). */
export function printResults(result, json) {
  const results = Array.isArray(result) && Array.isArray(result[0]) ? result : [result]
  results.forEach((rows, i) => {
    if (results.length > 1) console.log(`-- result ${i + 1}`)
    if (json) {
      printJson(rows)
      return
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      const count = rows?.count
      if (typeof count === 'number' && !Array.isArray(rows)) console.log(`${count} ${count === 1 ? 'row' : 'rows'} affected`)
      else printTable([], rows?.columns?.map((c) => c.name))
      return
    }
    printTable(rows, rows.columns?.map((c) => c.name))
  })
}
