# Use the SQL Workspace

The SQL Workspace is a standalone SQL scratchpad inside each project. It lets you write ad-hoc queries with Jinja and dbt refs, see the compiled SQL, and run the query against your database — without creating a model file.

Navigate to **SQL Workspace** in the project sidebar.

---

## Layout

The page has three resizable panels:

| Panel | Purpose |
|---|---|
| File tree (left) | Create, browse, rename, and delete `.sql` files in the workspace folder |
| Editor (center) | Monaco editor with Code and Compiled SQL tabs |
| Results pane (right) | Query output — columns and rows; **Copy** or **CSV** (save the rows to a file) above the table; drag the handle to open/close |

---

## Writing SQL

Open or create a `.sql` file in the file tree. **+** (or **New file** on a folder's right-click menu) creates `untitled.sql` — then `untitled 2.sql`, `untitled 3.sql`, … — and puts the cursor in the editor, so you can start typing right away; rename it later: double-click it in the tree, or click it and press **Enter** (macOS) or **F2** (the same as on the Files page), or use the right-click menu. The name is selected without its extension (`test` of `test.sql`), so typing replaces just the name. **Enter** saves the new name and **Escape** cancels. On Windows/Linux, **Enter** opens the clicked file or folder.

The page always opens on a file: the one you had open last time (remembered per project, also after restarting wickd), or, when there isn't one or it's gone, the first file in the tree. Within a session, each file reopens at the scroll position and cursor you left it at.

The editor supports full SQL syntax highlighting, bracket colorization, and auto-indent.

Jinja expressions (`{{ ref('my_model') }}`, `{{ var('x') }}`, `{% if ... %}`) are supported — the compile step resolves them using dbt's templating engine.

**Keyboard shortcuts:**
- `Cmd+S` (Mac) / `Ctrl+S` (Windows/Linux) — save the current file
- `Cmd+Enter` / `Ctrl+Enter` — run the query under the cursor (or the selection)
- **Format** button — pretty-prints the SQL (Jinja-aware; preserves `{{ }}` blocks)

---

## Autocomplete

The editor provides context-aware completions sourced from the project's `manifest.json`:

| Trigger | Completions |
|---|---|
| `{{ ref('` | All models, seeds, and snapshots — with materialization and schema as detail |
| `{{ source('schema',` | Source table names for the typed schema |
| `{{ source('` | All source schema names |
| `FROM ` / `JOIN ` | Models as `{{ ref('...') }}` and sources as `{{ source('...', '...') }}` |
| After `SELECT`, `DISTINCT`, `WHERE`, `ON`, `HAVING`, `CASE`/`WHEN`/`THEN`, `IN`, a function's `(`, a comma, a dot or an operator (also across lines) | Column names, scoped to models referenced in the current SQL statement |

Suggestions are prefix-filtered and ranked (exact match first, then alphabetical). Trigger autocomplete manually with `Ctrl+Space`.

---

## Navigating to a Ref or Source

Hold **Cmd** (Mac) or **Ctrl** (Windows/Linux) over any `ref(...)` or `source(...)` expression — it becomes underlined as a clickable link. **Cmd+click** opens the referenced model's source file in the File Explorer.

This works the same way as the cmd+click navigation in the File Explorer editor.

---

## Running a Query

Click **Run** or press `Cmd+Enter`. Only the query under the cursor runs: queries are separated by `;` (semicolons inside quotes, comments and Jinja don't count). Select text to run exactly the selection instead. Thin bars between the line numbers and the code show what's going on: a gray bar follows the cursor over the query Run will execute (or the selected lines), and the query you last ran gets a blue bar while it runs, then green if it succeeded or red if it failed. The colored bar stays on that query when you move elsewhere and takes priority over the gray one; editing inside that query clears it. The backend calls `dbt show --inline "<sql>" --limit <n>`. Results appear in the right pane with a row count and timestamp.

- Default limit: 100 rows (configurable up to 5000 by including a `LIMIT` clause in your SQL)
- If your SQL ends with `LIMIT <n>`, that value is used and the default is ignored
- Results persist in `sessionStorage` so they survive navigation within the browser session
- A query with an error fails on the first try and shows the database's message. On Athena, dbt would otherwise retry it up to five times (several minutes); wickd turns those retries off for queries and previews only, so builds keep your profile's `num_retries`

---

## Compiled SQL Tab

Click **Compiled SQL** in the tab bar to see the SQL after dbt's Jinja engine has resolved all macros, refs, and sources. The backend calls `dbt compile --inline "<sql>"`.

- The compiled view is read-only
- Click **Refresh** to re-compile after editing the source SQL
- The compiled result is cleared automatically when you edit the code

---

## Managing Files

### Create a file

Click the **+** icon in the file tree header, or right-click a folder and choose **New File**. Files are always saved with a `.sql` extension — you don't need to type it.

### Start from a model or test

With no file open (an empty workspace), the editor area offers **New file**, **Import SQL from model or test**, **Query a model** and **New folder**. The two actions open a searchable list of the project's models and snapshots (type to filter, ↑/↓ and **Enter** to pick); **Import SQL** lists the project's data tests too:

- **Import SQL from model or test** copies its SQL into a new file named with a `ws_` prefix (`ws_customers.sql`, then `ws_customers 2.sql`, …). A singular test's SQL comes from its file; a generic test (defined in schema YAML) is copied as its compiled SQL. The same picker is on the file tree header's import icon.
- **Query a model** creates `untitled.sql` (or `untitled 2.sql`, …) holding `select * from {{ ref('<model>') }} limit 100`.

The DAG and Files side pane's **Open in SQL Workspace** button does the same for the selected model, snapshot or data test: it copies its SQL into a new `ws_<name>.sql` at the top of the workspace and opens it there. The original file is never changed.

### Create a folder

Click the folder icon in the file tree header, or right-click a folder and choose **New Folder**.

### Rename or delete

Hover a file or folder to see its full path. Double-click it to rename it, or right-click it to rename or delete it. Deleting the currently open file closes the editor.

---

## Workspace Directory

By default workspace files are stored at `<project_path>/workspace/`. To use a different path, set the `WORKSPACE_PATH` project env var on the **Environment** page to a relative path inside the project (e.g. `analysis/scratch`).

The directory is created automatically if it does not exist.

---

## Filtering Files

Type in the **Filter** input above the file tree to narrow the list by filename (case-insensitive substring match).
