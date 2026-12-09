import { termIndex, paginate } from './site';
export async function taxPaths(tax: string) {
  const out = [];
  for (const { term, items } of (await termIndex()).filter((x) => x.term.tax === tax)) {
    const pages = paginate(items);
    pages.forEach((list, i) => out.push({ params: { term: term.slug, page: i ? `page/${i + 1}` : undefined }, props: { term, items: list, current: i + 1, total: pages.length } }));
  }
  return out;
}
