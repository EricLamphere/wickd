{{ config(tags=["daily"], meta={"owner": "payments"}) }}
select * from {{ ref('stg_charges') }} join {{ ref('country_codes') }} on 1=1
