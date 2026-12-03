{{ config(enabled=true, persist_docs={"relation": true}) }}
select * from {{ source('stripe', 'charges') }}
