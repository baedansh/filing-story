// Turns raw text into a filings list, or a readable error. Works in browser and Node.
export function parseInput(text) {
  if (typeof text !== 'string' || !text.trim()) return fail('The file is empty.');
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return fail('This file is not valid JSON.');
  }
  if (!data || !Array.isArray(data.filings)) return fail('Expected an object with a "filings" list.');
  if (data.filings.length === 0) return fail('The "filings" list is empty.');
  return { ok: true, data };
}

function fail(error) {
  return { ok: false, error };
}
