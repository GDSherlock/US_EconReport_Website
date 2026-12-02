import { z } from 'astro/zod';
import { isISODate } from './report-utils.mjs';

export const reportSchema = z.object({
    locale: z.enum(['zh', 'en']).default('zh'),
    title: z.string().min(1),
    date: z.string().refine(isISODate, 'Use a real calendar date in YYYY-MM-DD format'),
    description: z.string().min(1),
    draft: z.boolean().default(false),
    takeaways: z.array(z.object({ title: z.string().min(1), text: z.string().min(1) })).min(1),
    focus: z.string().optional(),
    // Body-wide release pin for new authored reports; historical chart pins are independent.
    dataReleaseId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).optional(),
    dataCutoff: z.iso.datetime({ precision: 3 }).optional(),
    charts: z.array(z.object({
      chartId: z.string().min(1), releaseId: z.string().min(1),
      range: z.object({from:z.string(),to:z.string()}),
      caption: z.string().min(1), versionNote: z.string().min(1),
      selectedPeriod: z.string().optional(),
    })).optional(),
  }).superRefine((report, ctx) => {
    if (Boolean(report.dataReleaseId) !== Boolean(report.dataCutoff)) {
      ctx.addIssue({ code: 'custom', message: 'dataReleaseId and dataCutoff must be supplied together' });
    }
    if (report.dataCutoff && report.dataCutoff.slice(0, 10) > report.date) {
      ctx.addIssue({ code: 'custom', message: 'Data cutoff cannot be after report date' });
    }
  });
