import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient(url, key) : null;

export async function allRows(table, company, columns = '*', sort = 'id') {
  const rows = [];
  for (let start = 0; ; start += 500) {
    const result = await db.from(table).select(columns)
      .eq('company_id', company).order(sort).range(start, start + 499);
    if (result.error) throw result.error;
    rows.push(...result.data);
    if (result.data.length < 500) return rows;
  }
}
