{{ config(group="finance_team", contract={"enforced": false}, materialized="incremental") }}
select o.id, p.id as payment_id from {{ ref('stg_orders') }} o join {{ ref('stg_payments') }} p on o.id = p.id
