select *, 2 as extra from {{ ref('stg_customers') }}
