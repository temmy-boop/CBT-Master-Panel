-- Stage 1 entitlement/payment reconciliation verification (read-only).
-- No secrets, keys, PIN codes or raw gateway payloads are printed.

select source_table, status, entitlement_type, count(*) as entitlements
from public.entitlements
where source_table in ('practice_pin_orders', 'payments', 'school_subscriptions')
group by source_table, status, entitlement_type
order by source_table, status, entitlement_type;

select migration_id, source_table, destination_table, expected_count, actual_count,
       failed_count, status, error_summary
from public.migration_reconciliations
where migration_id = '20261221000008_stage1_entitlement_payment_reconciliation'
order by source_table;

select source_table, count(*) as ledger_rows
from public.migration_records
where migration_id = '20261221000008_stage1_entitlement_payment_reconciliation'
group by source_table
order by source_table;

-- Source-history counts (must remain unchanged by the additive migration).
select
  (select count(*) from public.practice_pin_orders) as practice_pin_orders_total,
  (select count(*) from public.payments) as payments_total,
  (select count(*) from public.school_subscriptions) as school_subscriptions_total,
  (select count(*) from public.receipts) as receipts_total;
