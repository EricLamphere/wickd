select *, 1 as extra from {{ ref('stg_customers') }}
