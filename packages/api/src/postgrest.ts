import { throwDbError } from './errors';

// a double-quoted PostgREST filter value, so , . ( ) and : inside it stay part of the value
export const quote = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`;

// a POSIX regex that matches the text literally, for imatch filters
export const escapeRegex = (s: string) => s.replace(/[!-/:-@[-`{-~]/g, '\\$&');

// PostgREST answers at most max_rows (1000, config.toml and the cloud default) per request, so a whole list is read
// page by page; page() must order by a unique key, or rows can repeat or go missing between pages
export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  size = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throwDbError(error);
    rows.push(...(data ?? []));
    if ((data ?? []).length < size) return rows;
  }
}
