# How to Navigate and Filter the DAG

The **Models** page shows your dbt project as an interactive directed acyclic graph (DAG). This guide explains how to navigate it and use the filter bar.

## Opening the DAG

Click **Models** in the project nav. The DAG renders with all nodes laid out left-to-right using automatic dagre layout. Each node represents a model, source, seed, snapshot, or test.

## Node colors and status

Node colors reflect the last known run status:
- **Gray** — idle / not yet run
- **Blue** — currently running (live overlay)
- **Green** — last run succeeded
- **Red** — last run errored
- **Yellow/orange** — last run warned

Status updates in real time as runs execute — no page refresh needed.

## Selecting a model

Click any node to open the **SidePane** on the right. The SidePane shows:
- Model name, type, materialization, schema, and database
- File path and upstream dependencies
- Tags and description (from schema.yml)
- Current run status and last message
- Run controls (3×3 grid of run/build/test × upstream/only/downstream)
- A toolbar stuck to the top of the pane. On the left, **Open in** **Files** (or **DAG** on the Files page), **Docs** and **Workspace** (a copy of a model's, snapshot's or data test's SQL in the SQL Workspace; see [Use the SQL Workspace](use-sql-workspace.md)). On the right, the actions that change files, shown as icons whose name slides open when you hover or tab to them: **Generate docs YAML**, **Inherit descriptions** (Pro), **Add to semantic layer** (Pro), **Clone from prod**, **Rename** (Pro, see [Refactor models and columns](refactor.md)) and **Delete**. Only the ones the node offers are shown. The Open in buttons fill the room up to the first icon and give some of it back while a name is open, down to their icons. When the pane is too narrow for that, they move to a row of their own with their labels (wrapping onto more lines if needed) and the icons go on the row below

A failed or warning test also gets a **Failed Rows** tab, which runs `dbt show` on the test to list the rows that broke it. Cmd/ctrl-click several nodes and, when more than one of them is a failed test, the multi-selection panel gets a **Failed Rows** tab too: pick a test by name from its dropdown to switch between their rows. Every results table (failed rows, data preview, profile, …) has **Copy** and **CSV** above it; **CSV** saves the rows shown to a folder you choose.

**Generate docs YAML** reads the node's actual columns from the warehouse (so it must be built) and opens the review window with the change: nothing is written until you accept it. It adds `- name:` entries for the node and any undocumented columns to its schema YAML — the file it's already documented in, else a YAML in its folder that has a `models:` (or `seeds:`/`snapshots:`) list, else a new `schema.yml`. Only lines are added; existing content, comments and indentation are untouched. The manifest recompiles afterwards so the SidePane picks up the new columns.

## Navigating the graph

- **Pan** — click and drag the canvas background
- **Move nodes** — drag a node to rearrange the graph. Dragged nodes stay where you put them while you select, filter and run, and when you come back to the DAG, until you reload the app. **Reset layout** (top of the canvas) puts them back
- **Zoom** — scroll wheel, or use the zoom controls in the corner
- **Fit to view** — double-click the canvas background, or use the fit button in the controls
- **After filtering** — the camera re-centers automatically on the visible nodes (200ms ease)

## Deep-linking to a model

You can link directly to a model in the DAG using the `?model=<unique_id>` query parameter:

```
http://localhost:5173/projects/1/models?model=model.my_project.my_model
```

The model will be pre-selected, highlighted, and centered and zoomed in on, and the SidePane will open automatically. Search results (the project home page's search, the home page's ⌘K) open this way. If the Type filter hides the node (a test, a source, the semantic layer), its type is added to the filter so the node is on screen. Clicking nodes inside the DAG, and back/forward between them, never moves the view.

The URL tracks the selected node as you click around, so the header's back/forward arrows (⌘[ / ⌘] or ⌘← / ⌘→) step through the nodes you've selected.

## Using the filter bar

The filter bar sits above the DAG. It has two text bars, the **dbt selector** and the **search**, and two menus: **Filters** and **Overlays**. Each narrows the one before: the selector picks a slice of the project, the search finds nodes within it, and the Filters menu applies last.

The two bars share the row. The one you click into widens and the other shrinks to a small box you can still click. When you click away, a bar with text stays wide while an empty one stays small, so you can tell at a glance which bar is filtering the DAG. If both have text, they go back to the same width.

### dbt selector

The selector bar selects exactly what `dbt ls --select` would, using dbt's own rules. Everything dbt supports works:

| Syntax | Selects |
|---|---|
| `orders` | The node named `orders` (exact, case-sensitive), or every node in a folder or package named `orders` |
| `+orders`, `orders+`, `+orders+` | orders plus its ancestors, descendants, or both |
| `2+orders`, `orders+1` | ancestors / descendants up to that many steps away |
| `@orders` | orders, its descendants, and every ancestor of those |
| `stg_*`, `marts.finance.*` | globs, matched the way dbt matches them (against the folder path, so `stg_*` only matches models whose folder path starts with `stg_`) |
| `tag:nightly`, `tag:nightly*` | nodes with that tag (globs allowed) |
| `source:shop`, `source:shop.orders` | sources (`source:package.source.table` too) |
| `path:models/staging`, `file:orders.sql` | by file path (globs, `**`) or file name |
| `package:dbt_utils`, `package:this` | by package |
| `config.materialized:incremental`, `config.meta.owner:fin` | by any config value |
| `resource_type:seed`, `test_type:singular`, `test_name:unique` | by type, test type, generic test name |
| `group:finance`, `access:public`, `version:latest` | model governance |
| `exposure:x`, `metric:x`, `semantic_model:x`, `saved_query:x` | those resources by name |
| `a b` | union (space) |
| `a,b` | intersection (comma), e.g. `tag:nightly,config.materialized:table` |
| `+orders --exclude tag:deprecated` | everything in the first part except the second |
| `--selector nightly` | a YAML selector from `selectors.yml` |
| `--indirect-selection cautious` | how tests are pulled in (eager, cautious, buildable, empty) |
| `--resource-type model` | only those resource types |

Like dbt, selecting a model also selects its tests (eager indirect selection); the default **Type** filter hides tests, so they only show when you add `test` to it. You can paste a whole command such as `dbt build -s +fct_orders --exclude tag:pii --target prod`: wickd keeps the selection flags, ignores the rest (an ⓘ icon lists what it ignored), and shows only the resource types that command runs (`dbt run` → models).

A selector dbt would reject (an unknown method, a bad `version:` value, …) gets a red outline; hover the ⚠ icon for dbt's message. Until it's fixed, the selector bar filters nothing.

**`state:`, `result:` and `source_status:`** compare against your production manifest, so only dbt can evaluate them. Type one and press **Enter** (or click **↵ dbt ls**): wickd runs `dbt ls` against your project's state source (the same one slim builds use, see [Build only what changed](slim-builds.md)) and shows how long it took; expect a few seconds. It never writes to your project's `target/`.

### Search

The search bar finds nodes by name or by column name, fuzzily: `stgord` finds `stg_orders`, and `custid` finds `customer_id`. Space-separated words must all match. The DAG shows only the matching nodes (within the selector's result, if there is one), and a node that matched by a column opens its column list with the matching columns highlighted. The count at the right of the bar says how many nodes matched.

Columns include **undocumented** ones: columns in the warehouse that aren't in your schema YAML, read from `catalog.json` (written by **Generate docs** or `dbt docs generate`). With Pro, a model the catalog doesn't know yet gets its columns from column lineage (its compiled SQL) instead, so you don't need to generate docs first. Undocumented columns appear in every node's column list after the documented ones, in gray italics and labelled `undoc.` (hover for where they came from), and they count toward test coverage. A pill at the bottom of the DAG says how old `catalog.json` is (amber once it's over a week old, or when there isn't one) with a **Generate docs** button (its **×** hides it for that project until the app reloads): columns added since the last docs generate don't show until you run it (or the init pipeline's `dbt docs generate` step). The DAG updates by itself when docs finish.

### Filters menu

Click **Filters** to open a menu with one bar per filter; click a bar to expand its options (several can be open at once, and **Clear** on a bar empties it). The button's badge counts the selected values that exist in the project, so a default type the project doesn't have (e.g. exposure) isn't counted:
- **Type** — model, source, seed, snapshot, test, and (for projects with a semantic layer) semantic_model, metric, saved_query. Semantic nodes are hidden by default; opening one from Docs or search turns them on. See [Use the semantic layer](semantic-layer.md)
- **Materialization** — table, view, incremental, ephemeral
- **Tag** — any tag defined in schema.yml
- **Status** — idle, running, success, error, warn, stale

Values within a filter are **OR** (any match). Different filters are **AND** (all must match). This means "Type: model AND Status: error" shows only failed models.

### Test coverage overlay

Open **Overlays** and check **Coverage** (beaker icon) to toggle an optional overlay showing per-column test coverage.

When the overlay is active:
- **Model headers** display a badge showing the percentage of schema-defined columns with at least one test:
  - Red (0% coverage)
  - Amber (1–66% coverage)
  - Light emerald (67–99% coverage)
  - Bright emerald (100% coverage)
- **Expanded column rows** are color-coded by test count:
  - Gray — untested (0 tests)
  - Light green — low coverage (1 test)
  - Medium green — medium coverage (2 tests)
  - Bright green — high coverage (3+ tests)
- Hover over a column row to see the exact test count and test type names (e.g., "uniqueness", "not_null")
- A **legend** appears in the top-right corner showing all four coverage buckets

Coverage data is derived client-side from the full DAG (not filtered) — the overlay reflects all tests even if you've applied other filters. The toggle state persists across page reloads via sessionStorage.

### Durations overlay

Check **Durations** (timer icon) under **Overlays** to badge each node with its median successful run time from run history, colored by how it ranks against nodes of the same type (models vs models, tests vs tests, seeds vs seeds): green (fastest half), yellow (top 50%), orange (top 20%), red (top 5%). Nodes under a second are never marked slow, and nodes that haven't run yet get no badge. The overlay refreshes after every run; the toggle is remembered for the session. See [Analyze run performance](analyze-run-performance.md).

### Column-level lineage

Click **Load column lineage** in the filter bar to compute column-to-column lineage across the whole project. This traces exactly which upstream column each downstream column was derived from, by parsing each model's compiled SQL with sqlglot.

- **Loaded once, then cached.** The result is saved and loads automatically every time you open the DAG. It stays valid across `dbt run`, `build`, `compile` and `parse`; only a real change to a model's SQL, columns, dependencies or macros, new columns in `catalog.json`, or a wickd update to the lineage engine makes it out of date. Then the button reads **Refresh column lineage**, and hovering it shows why. While the lineage is current, there's no button.
- **Refreshes are incremental.** A refresh re-traces only the models whose inputs changed and reuses the rest, so after editing one model it finishes almost immediately even on a large project. The cached lineage stays usable while a refresh runs.

Key points:
- **No yml documentation required.** Lineage is derived from a model's compiled SQL alone — a model with SQL but no `columns:` block in its schema.yml still gets full lineage. `SELECT *` is expanded from the upstream models' columns, so undocumented columns passed through a star still get lineage. yml-documented columns are only used as a fallback for cases the SQL can't resolve on its own (for example, a model that hasn't been compiled yet).
- **Generate docs for complete lineage.** Without `catalog.json`, wickd only knows a source's columns from your yml and from the columns your SQL reads, so columns that reach a model only through `SELECT *` from an under-documented source can't be listed. **Generate docs** writes the catalog; the next lineage refresh picks up every column (the button reads *Refresh column lineage* when the catalog adds columns).
- **Ephemeral models** are shown as the source of the columns they pass on, like any other model.
- **Case-insensitive matching.** Warehouses that normalize unquoted identifier casing (e.g. Snowflake uppercases them) still resolve correctly — parent/column matching is case-insensitive, and the resulting column names are always shown in their original, correctly-cased spelling.
- **UNPIVOT-aware.** A model whose outer `SELECT` reads from an `UNPIVOT`'d table still resolves lineage for every column *except* the pivoted output columns themselves (e.g. the metric-name and metric-value columns) — those genuinely have no single upstream column, since they fan in from several source columns at once, so they're correctly shown as having no lineage rather than a wrong or crashed trace.
- **Runs in the background.** The scan is computed server-side across multiple worker processes rather than blocking the UI — the button shows `Column lineage: {checked}/{total}…` while it's running, and the rest of the app (including other DAG interactions) stays responsive the whole time.
- Once loaded, expand a model node to reveal its columns. Click a column to highlight its lineage — connected columns and models are highlighted, everything else dims.
- Cmd/ctrl-click multiple columns to select several traces at once.
- Toggle **Direct lineage** / **Full lineage** (the pill above the canvas, visible once a column is selected) to switch between showing only immediate upstream/downstream columns versus the full transitive closure.
- Click **Refresh column lineage** (shown only once the lineage is out of date) to bring it up to date. If any model is missing compiled SQL (after `dbt parse` or a run of a few models), wickd runs `dbt compile` first.

### Clearing filters

Click **Clear** in the filter bar to reset all filters and return to the full graph.

The node count in the filter bar shows how many nodes are visible. While the selector or search is in use, it also says how many of the nodes they found the Filters menu hides (`24 nodes · 9 hidden by filters`), so a selector that seems to show nothing (for example sources under the default Type filter) is explained.

## Exporting the DAG

Click **Export** in the filter bar to open the export dialog. The export is the DAG exactly as it's shown on screen: the same selector, type, materialization, tag and status filters, the same node positions (including any you dragged), and the same expanded column lists. The filters are summarized in the dialog and printed at the top of the exported file.

Choose a format:

- **Interactive HTML** — a single offline file that opens in any browser. Scroll to zoom, drag to pan, and use the search box to find a node (Enter jumps to it). Hover a node for its details, and click it to open a side panel with its metadata and columns. The page has the same filter bar as the app (the dbt selector and search bars, then Type, Materialization, Tag and Status), running the same selector engine, so it selects exactly like the app; `state:`, `result:` and `source_status:` need dbt and don't work in an exported page; changing a filter lays the graph out again, **Clear** removes every filter, and **Reset** goes back to the filters it was exported with. Tick what to include:
  - **Whole project** (on by default) — every node in the project, opening with your on-screen filters, so viewers can widen them as well as narrow them. Turn it off to include only the nodes shown, if you'd rather not share the rest of the project; viewers can then only filter within those.
  - **Model lineage** — clicking a node highlights everything upstream and downstream of it.
  - **Column lineage** (Pro) — clicking a column (in the panel, or in an expanded node) traces where its data comes from and where it goes. This needs column lineage loaded; if it isn't, the dialog offers to load it.
- **SVG image** — a vector image, sharp at any size.
- **PNG image** — rendered at 2× resolution. Very large DAGs are scaled down to fit browser canvas limits (the dialog tells you when that happens); use SVG for full detail.

Pick a **Dark** or **Light** theme, then a folder (defaults to `~/Downloads`; **Browse…** opens a folder picker) and a file name. If the file already exists, **Export** turns into **Replace** so nothing is overwritten by accident. When it's done, **Show in Finder** reveals the file. The dialog remembers your format, theme, options and folder for next time.

## Viewing a node's lineage in the bottom pane

The **Node DAG** tab in the bottom pane shows the selected node's full upstream and downstream lineage (`+model+`), centered on that node. It follows your selection on the DAG page, and on the Files page it follows the model whose file is open (or the test you're on in a YAML file). 

The **Node SQL** tab, next to it, shows the selected node's uncompiled SQL (or Python) read-only, straight from its file, and refreshes when the file changes. Sources, seeds and YAML-defined tests have no SQL of their own, so the tab says so. **Open in Files** opens the file for editing.

- Use the **Type**, **Materialization**, and **Status** dropdowns in the tab's header to narrow the lineage (same multi-select behavior as the main DAG's filters; saved per project for the session). The selected node always stays visible. When filtered-out nodes sit between two visible ones, a dashed edge connects them so the lineage stays readable. Type defaults to `seed`, `source`, `model`, and `exposure` (tests hidden); check `test` to show tests. The tab always shows the selected node's full `+node+` lineage; there's no Clear button, so the dropdowns only narrow which node types appear.
- Click the crosshair button in the tab's header to re-center after panning.
- Cmd/ctrl-click any node to open its file in the Files page.

## Seeing what a change would affect

The **Downstream impact** card in the SidePane summarizes what sits downstream of the selected node, e.g. `5 models · 5 exposures · 79 tests`, followed by risk flags:

- **untested**: downstream models or snapshots with no data or unit tests, where a break would go unnoticed
- **exposure**: dashboards or apps that read from the node's lineage
- **metric**: metrics or saved queries in the semantic layer whose numbers may change
- **incremental**: incremental models that may need `--full-refresh` if the schema changes
- **failing** / **stale**: nodes whose last run errored or warned, or that are out of date

**Build impacted…** opens the same build dialog as the Impact tab's button: it starts on the selected node(s) and everything downstream (`dbt build --select <node>+`), and you can switch to what changed vs production, pick the state method, prune to the smallest safe set or defer, and check the exact command and nodes before clicking **Run build**. **Show impact** opens the **Impact** tab in the bottom pane, which lists the selected node and then every downstream node grouped by depth (direct children first). Each row shows its type, materialization, data/unit test count, column test coverage, and flags. The tab follows your selection like the Node DAG tab does. With several nodes Cmd/ctrl-clicked on the DAG, the card (in the multi-selection panel) and the tab show their combined impact: each downstream node appears once, at its shortest distance from any selected node, and Build impacted… starts from `a+ b+ …`. Use **Copy selector** for the `--select` value, and Cmd/ctrl-click a name to open its file.

The switch at the left of the Impact tab's toolbar picks what to analyze:
- **Selection**: the node(s) selected on the DAG or Files page (described above)
- **Uncommitted**: everything you've changed but not committed, including staged and untracked files
- **Branch**: everything on the current branch since it split from a base branch, plus uncommitted changes. Pick the base in the **vs** dropdown (it defaults to the remote's default branch, or `main`/`master`)

The toolbar's **Build impacted…** button opens the build dialog: choose what the Impact view shows or what changed compared with production (`state:modified+`), downstream and defer options, see the exact dbt command (copyable) and the nodes, then **Run build**. See [Build only what changed](slim-builds.md).

**Column-level impact (Pro).** In **Selection** mode, turn on **Columns** in the toolbar, load column lineage if prompted, then pick the columns you're changing (or **all columns**, e.g. for a filter or join change). The list narrows to what those columns actually reach:
- An **Affected columns** column shows the downstream columns each node gets them through. `all · rows via <model>.<column>` means the node filters, joins or groups on an affected column, so every row and column can change. `all · not traced` means wickd couldn't trace that model's SQL, so it's assumed fully affected.
- **Tests** shows how many of each node's tests check an affected column ("3 of 12"), and the toolbar shows how many downstream nodes are unaffected.
- **Build impacted…** (with *What the Impact view shows*) builds exactly the affected nodes.

Shortcut: with column lineage loaded on the DAG, clicking a column in an expanded node (Cmd+click for several) makes the Impact tab show that column's column-level impact automatically. Click the canvas to clear the column selection.

Without a Pro license, the toggle offers an upgrade instead. Uncommitted and Branch modes stay node-level for now.

### Contract checks (Pro)

In **Uncommitted** or **Branch** mode, turn on **Contracts** in the toolbar and click **Check contracts**. wickd compiles your changed models and the version you're comparing with (HEAD, or where your branch left its base) into its own folder, then compares each changed model's columns:
- **Enforced contracts**: a model with `contract: {enforced: true}` whose SQL no longer produces its declared columns (missing or extra columns, which would fail `dbt build`). **Check types** also reads the column types from your target with an empty `LIMIT 0` query and compares them with the declared `data_type`s (`varchar` and `text`, `int` and `integer` count as the same).
- **Breaking changes**: columns the change removes, renames or retypes, and everything that still uses them: downstream models (including ones that filter, join or group on the column), tests, exposures, and the semantic layer (semantic model entities, dimensions and measures, the metrics and saved queries built on them, and the dashboards and metric monitors that show those metrics). A rename is recognized when the new column comes from the same upstream column as the old one.

Changes to a model with an enforced contract or versions are errors when something uses the column, with a hint to add a new model version instead; on other models they're warnings, and unused columns are just listed. Changed models get a **breaking** badge in the table's Flags column. Cmd/ctrl-click a model, test or exposure to open its file; metric, dashboard and monitor chips open them on the Metrics page. Load column lineage (Columns in Selection mode) to follow consumers past direct children. The Git page's **Impact** section shows a one-line summary of the last Uncommitted check. Nothing blocks a commit.

If the base can't be compiled (some adapters need a warehouse connection to compile), only the enforced contracts are checked and a note says why.

### Data diff (Pro)

Turn on **Data diff** in the toolbar (Uncommitted / Branch): its section above the table (collapsible, like Contracts) builds the changed models in dev and compares their rows with prod (`DIFF_BASE_TARGET`), then sums up how each came out. A **Data** column shows each model's result (`+12 −3 ~140 rows`, `no changes`, …); click it for counts, changed columns, schema differences and sample rows. The side pane's **Data diff** section (collapsed by default) diffs the selected model on its own. See [Diff data between dev and prod](diff-data.md).

In the git modes the first group is **Changed**, and each node shows why it counts: `edited`, `new file`, the schema YAML that documents it, or `via macro <name>` when you changed a macro it calls (directly or through another macro). A notice above the list says what was compared. It also warns when `dbt_project.yml`, `packages.yml` or similar project-wide files changed, and lists changed files the manifest doesn't know yet (new files appear after **Refresh DAG**). Editing a schema YAML marks every model it documents as changed, even if you only touched one of them. Exposures are listed but left out of **Build impacted**.

## Viewing model details in the SidePane

With a model selected, the SidePane is persistent — it stays open as you click different nodes. Resize it by dragging the left edge. Collapse it by clicking the collapse arrow.

The toolbar's **Files** button navigates to the File Explorer with the model's `.sql` file open. The **Docs** button opens the native docs browser for that model.

**Wicky** (Pro), the AI panel on the far right (⌘I), uses the selected node as context: it documents the node and answers questions about it. See [Use the AI assistant](use-ai.md).
