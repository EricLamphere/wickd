"""Regenerate the DAG selector parity fixture from real `dbt ls` (plan 35).

The DAG's selector bar evaluates dbt selectors in TypeScript (src/routes/Project/lib/dbtSelect/).
This script records what dbt itself selects for every case below, on the fixture project next to
it, plus the graph wickd's backend builds from that project's manifest, into
src/routes/Project/lib/dbtSelect/parity.fixture.json. dbtSelect/parity.test.ts asserts the
engine selects the same nodes.

Run from the repo root with the backend venv (needs a dbt with the duckdb adapter):

    backend/.venv/bin/python frontend/test-fixtures/dbt-select/generate.py [path/to/dbt]

The dbt defaults to data/dbt-venv/bin/dbt.
"""

import json
import shlex
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
PROJECT = HERE / "project"
OUT = REPO / "frontend/src/routes/Project/lib/dbtSelect/parity.fixture.json"

sys.path.insert(0, str(REPO / "backend"))
from app.dbt.manifest import load_manifest  # noqa: E402

# What a user types in the selector bar. Words before any flag are `--select` values.
CASES = [
    # names, fqn, folders, packages
    "stg_orders",
    "fct_revenue",
    "staging",
    "marts.finance",
    "sel_fixture.staging.shop",
    "util_pkg",
    "util_pkg.stg_orders",
    "orders",
    "stg_*",
    "*_revenue",
    "marts.*",
    "fct_?evenue",
    "stg_[co]*",
    "fqn:stg_orders",
    "fqn:*",
    "dim_customers",
    "dim_customers.v2",
    "dim_customers_v2",
    "dim_customers.v3",
    "revenue_dashboard",
    "STG_ORDERS",
    # graph operators
    "+fct_revenue",
    "fct_revenue+",
    "+fct_revenue+",
    "1+fct_revenue",
    "stg_orders+1",
    "2+customer_orders",
    "@stg_customers",
    "+source:shop.orders",
    "source:shop+",
    "raw_customers+2",
    "@fct_revenue",
    "2+fct_revenue+1",
    "+exposure:customer_app",
    # set operations
    "stg_orders stg_customers",
    "tag:finance,tag:nightly",
    "tag:staging,config.materialized:view",
    "staging,stg_*",
    "+fct_revenue,+fct_charges",
    "tag:finance tag:pii,staging",
    # methods
    "tag:nightly",
    "tag:nightly*",
    "tag:finance",
    "tag:pii",
    "source:shop",
    "source:shop.orders",
    "source:stripe.*",
    "source:sel_fixture.shop.payments",
    "source:*",
    "resource_type:seed",
    "resource_type:test",
    "resource_type:exposure",
    "resource_type:source",
    "path:models/staging",
    "path:models/staging/shop",
    "path:models/staging/shop/stg_orders.sql",
    "path:models/staging/_staging.yml",
    "path:models/*/finance",
    "path:models/**/*.sql",
    "path:seeds",
    "path:models",
    "path:models/",
    "path:./models/staging",
    "path:models/stg_orders.sql",
    "path:models/**",
    "path:*/staging",
    "path:snapshots/orders_snapshot.sql",
    "models/marts",
    "file:stg_orders.sql",
    "file:stg_orders",
    "file:fct_*",
    "stg_orders.sql",
    "package:util_pkg",
    "package:this",
    "package:sel_*",
    "config.materialized:incremental",
    "config.materialized:view",
    "config.unique_key:id",
    "config.meta.owner:fin_team",
    "config.persist_docs.relation:true",
    "config.enabled:true",
    "config.severity:warn",
    "config.severity:WARN",
    "config.contract.enforced:false",
    "config.tags:pii",
    "config.access:public",
    "group:core_team",
    "group:*_team",
    "access:public",
    "access:protected",
    "version:latest",
    "version:old",
    "version:prerelease",
    "version:none",
    "test_type:generic",
    "test_type:singular",
    "test_type:data",
    "test_name:unique",
    "test_name:not_*",
    "test_name:relationships",
    "exposure:revenue_dashboard",
    "exposure:*",
    "exposure:sel_fixture.customer_app",
    # indirect selection (eager by default)
    "stg_customers",
    "--select stg_customers --indirect-selection cautious",
    "--select stg_orders stg_customers --indirect-selection cautious",
    "--select stg_customers --indirect-selection buildable",
    "--select +stg_orders --indirect-selection buildable",
    "--select stg_customers --indirect-selection empty",
    # --exclude
    "+fct_revenue --exclude stg_orders",
    "staging --exclude tag:pii",
    "--exclude staging",
    "--select tag:finance --exclude fct_charges+",
    "--select marts --exclude dim_customers.v1 dim_customers.v3",
    "--select stg_customers --exclude stg_customers --indirect-selection cautious",
    # YAML selectors
    "--selector nightly_finance",
    "--selector staging_no_pii",
    "--selector cli_style",
    "--selector core_parents",
    "--selector reuse",
    "--selector kids",
    "selector:nightly_finance",
    "selector:core_parents+",
    # resource types
    "--select +fct_revenue --resource-type model",
    "--select +fct_revenue --resource-type model --resource-type seed",
    "--select +fct_revenue --exclude-resource-type test",
    "--resource-type source",
    "--select fct_revenue+ --exclude-resource-type exposure --exclude-resource-type test",
    "--select=stg_orders --exclude=tag:pii",
    "-s 'tag:finance tag:pii'",
    # errors
    "@+fct_revenue",
    "bogus_method:x",
    "version:newest",
    "source:a.b.c.d",
    "test_type:schemaless",
    "--selector no_such_selector",
]


def dbt_argv(text: str) -> list[str]:
    tokens = shlex.split(text)
    if tokens and not tokens[0].startswith("-"):
        tokens = ["--select", *tokens]
    return tokens


def run_case(dbt: str, text: str, node_ids: set[str]) -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        proc = subprocess.run(
            [dbt, "ls", *dbt_argv(text), "--output", "json", "--output-keys", "unique_id",
             "--profiles-dir", str(PROJECT), "--target-path", tmp, "--quiet"],
            cwd=PROJECT, capture_output=True, text=True,
        )
    if proc.returncode != 0:
        return {"text": text, "error": True}
    ids: list[str] = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if line.startswith("{"):
            uid = json.loads(line).get("unique_id")
            # analyses and unit tests aren't DAG nodes
            if uid in node_ids and uid not in ids:
                ids.append(uid)
    return {"text": text, "expected": sorted(ids)}


def main() -> None:
    dbt = sys.argv[1] if len(sys.argv) > 1 else str(REPO / "data/dbt-venv/bin/dbt")
    subprocess.run([dbt, "deps", "--profiles-dir", str(PROJECT), "--quiet"], cwd=PROJECT, check=True)
    subprocess.run([dbt, "parse", "--profiles-dir", str(PROJECT), "--quiet"], cwd=PROJECT, check=True)
    manifest = load_manifest(PROJECT / "target/manifest.json")
    assert manifest is not None
    node_ids = {n.unique_id for n in manifest.nodes}
    nodes = []
    for n in sorted(manifest.nodes, key=lambda n: n.unique_id):
        d = n.to_dict()
        nodes.append({k: d[k] for k in (
            "unique_id", "name", "resource_type", "fqn", "package_name", "original_file_path", "patch_path",
            "tags", "config", "source_name", "test_metadata_name", "version", "latest_version", "access",
        )})
    unique_cases = list(dict.fromkeys(CASES))
    with ThreadPoolExecutor(max_workers=6) as pool:
        cases = list(pool.map(lambda t: run_case(dbt, t, node_ids), unique_cases))
    fixture = {
        "generated_with": subprocess.run([dbt, "--version"], capture_output=True, text=True).stdout.split("\n")[1].strip(),
        "project_name": manifest.project_name,
        "selectors": manifest.selectors,
        "nodes": nodes,
        "edges": sorted([list(e) for e in manifest.edges()]),
        "cases": cases,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(fixture, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {len(cases)} cases to {OUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
