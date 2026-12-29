// A check that stops the report: the message names the block and says what to do.
export class Refusal extends Error {}
export const need = (ok, where, what) => { if (!ok) throw new Refusal(where ? `${where}: ${what}` : what) }
// '@' too: page numbers are filled into "@@id@@" places, and user text must not look like one.
export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/@/g, '&#64;')
// User text inside a CSS string, which itself stands inside <style>.
export const cssString = s => `"${String(s ?? '').replace(/[\\"<>\n\r\f]/g, c => `\\${c.charCodeAt(0).toString(16)} `)}"`
export const text = (v, where, field) => { need(typeof v === 'string' && v.trim(), where, `"${field}" must be a text`); return v }
// A number is drawn with two decimals at most; more would be rounded without a word.
export const exact = (n, where, how = `write it as text ("${n}")`) => need(Math.abs(n * 100 - Math.round(n * 100)) <= 1e-9 + Math.abs(n) * 1e-12, where, `${n} has more than two decimals and would be rounded; ${how}`)
export const array = (v, where, field, max, min = 1) => { need(Array.isArray(v) && v.length >= min && v.length <= max, where, `"${field}" must be a list of ${min} to ${max}`); return v }
