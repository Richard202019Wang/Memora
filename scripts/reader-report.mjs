import { models, readers, records, summary } from '../web/showcase/metrics.ts';

// Recompute the public tables using the same definitions as the interactive page.
for (const lang of ['all', 'en', 'zh']) {
  const rows = records.filter((r) => lang === 'all' || r.lang === lang);
  console.log(lang, rows.length, 'synthetic questions');
  console.table(
    models.map((model) => {
      const r = summary(rows, model);
      return {
        reader: readers[model],
        exact: `${r.exact}/${r.n}`,
        recall: `${r.hits}/${r.required}`,
        extra: r.extra,
        multi: `${r.completeMulti}/${r.multi}`,
        unsupported: `${r.unsupported}/${r.absent}`,
        medianMs: r.p50,
        p95Ms: r.p95,
      };
    }),
  );
}
