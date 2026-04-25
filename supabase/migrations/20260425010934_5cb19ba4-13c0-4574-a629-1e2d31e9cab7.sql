
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule(
  'process-tax-cycles',
  '*/5 * * * *',
  $$ SELECT public.process_tax_cycles(); $$
);
