{{ config(tags=["pii"], materialized="incremental", unique_key="id") }}
select * from {{ source('shop', 'payments') }}
