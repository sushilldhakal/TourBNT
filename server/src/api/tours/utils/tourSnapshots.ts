import { sql } from 'drizzle-orm';
import { db, tours } from '../../../db';

/**
 * Tours embed copies of FAQs and facts in their `faqs` / `facts` JSON arrays. When the original is edited,
 * merges `patch` into every embedded copy with `idKey = id`, across all tours, in one statement (order
 * kept). Returns the ids of the tours it changed.
 */
export async function patchTourSnapshots(
  column: 'faqs' | 'facts',
  idKey: 'faqId' | 'factId',
  id: string,
  patch: Record<string, unknown>,
): Promise<string[]> {
  const col = tours[column];
  const rows = await db
    .update(tours)
    .set({
      [column]: sql`(select jsonb_agg(case when e.elem->>${idKey}::text = ${id}::text then e.elem || ${JSON.stringify(patch)}::jsonb else e.elem end order by e.ord)
        from jsonb_array_elements(${col}) with ordinality as e(elem, ord))`,
      updatedAt: new Date(),
    })
    .where(sql`exists (select 1 from jsonb_array_elements(${col}) elem where elem->>${idKey}::text = ${id}::text)`)
    .returning({ id: tours.id });
  return rows.map((r) => r.id);
}
