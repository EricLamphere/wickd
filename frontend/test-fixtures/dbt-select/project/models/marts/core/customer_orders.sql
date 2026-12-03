{{ config(group="core_team", access="protected") }}
select c.id from {{ ref('dim_customers') }} c join {{ ref('stg_orders') }} o on c.id = o.id
