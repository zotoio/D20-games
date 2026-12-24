/** A content table: rows keyed by id, each row carrying its own id. */
export type Table<K extends string, D> = Readonly<Record<K, D & { readonly id: K }>>;

/**
 * Turns an object of rows into a table. Ids come from the keys, so they are written once and
 * cannot disagree. Declaration order is kept and is safe to rely on.
 */
export function table<K extends string, D extends object>(rows: Readonly<Record<K, D>>): Table<K, D> {
  return Object.fromEntries(Object.entries<D>(rows).map(([id, row]) => [id, { id, ...row }])) as unknown as Table<K, D>;
}

/** The ids of a table, in declaration order. */
export const idsOf = <K extends string>(t: Readonly<Record<K, unknown>>): readonly K[] => Object.keys(t) as K[];
