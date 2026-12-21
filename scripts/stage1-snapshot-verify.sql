-- Stage 1 delivery-config + attempt snapshot verification (read-only).

select
  (select count(*) from public.exams) as exams_total,
  (select count(*) from public.exam_delivery_configs where version=1) as delivery_configs_v1,
  (select count(*) from public.exam_attempts) as exam_attempts_total,
  (select count(*) from public.exam_attempt_snapshots where source_table='exam_attempts') as attempt_snapshots;

select migration_id, source_table, destination_table, expected_count, actual_count, failed_count, status, error_summary
from public.migration_reconciliations
where migration_id='20261221000006_stage1_delivery_config_and_attempt_snapshots'
order by destination_table;

-- spot check snapshot shape (no rows is fine when no attempts exist)
select source_id, jsonb_object_keys(snapshot) as snapshot_keys
from public.exam_attempt_snapshots
where source_table='exam_attempts'
limit 20;
