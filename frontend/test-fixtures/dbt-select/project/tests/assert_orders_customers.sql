select * from {{ ref('stg_orders') }} o left join {{ ref('stg_customers') }} c on o.id = c.id where c.id is null
