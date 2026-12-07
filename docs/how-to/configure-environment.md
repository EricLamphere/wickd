# How to Configure Environment and Targets

This guide covers environment variables, dbt targets, profiles, and requirements in wickd.

## Opening the Environment tab

Navigate to a project and click **Environment** in the project nav. The page has three tabs:

- **Settings** — project-specific settings (click a value to edit)
- **Variables** — global environment variables (read-only here), the active global profile, the project's environment variables and its profiles
- **Packages** — the project's dbt packages; see [Manage dbt packages](manage-packages.md)

> wickd Pro subscription management (license key, cancellation) lives in the **Global Settings** modal, not here — see below.

---

## Precedence

A variable can come from four places. When the same key is set in more than one, the highest wins:

1. **Project environment variables** (highest)
2. **Active profile**
3. **Global environment variables**
4. wickd's own process environment (lowest)

This applies to dbt commands and init pipeline steps. Global setup's pip install (which has no project) uses only global environment variables over the process environment.

---

## Global Environment Variables

Defaults applied to every project, and to the pip install that **Run global setup** (and the setup wizard's last step) performs, e.g. `PIP_INDEX_URL` / `PIP_EXTRA_INDEX_URL` for a private package index, or credentials your `profiles.yml` reads with `env_var()`.

They're edited in **Global Settings → Profiles → Global Environment Variables** (above the Profiles list), or in the setup wizard's **Default environment variables** step. The project Environment page lists them read-only, with an **Edit in Global Settings** link. Names must be letters, digits and `_`, and can't start with a digit.

---

## Environment Variables

Environment variables are injected into every dbt command and init pipeline step for this project.

**Add a variable:**
1. Click the **+** button in the Environment Variables section.
2. Enter the key and value.
3. Press Enter or click **Save**.

**Edit a variable:**
Click the value cell to open it for editing. Press Enter to save or Escape to cancel.

**Delete a variable:**
Click the trash icon on the variable row.

Variables set here take priority over the active profile, global environment variables and process-level env vars of the same name (see [Precedence](#precedence)). They are persisted in the database and survive server restarts.

> Some well-known keys have special meaning:
> - `dbt_target` — the active dbt target (managed by the Target dropdown, not directly here)
> - `REQUIREMENTS_PATH` — path to a project-specific `requirements.txt` (see Settings section below)
> - Any key exported by an init script is automatically captured here after the step runs

---

## dbt Targets

The **Target** dropdown in the top-right header controls which dbt target is active. Targets come from your `profiles.yml`.

**To switch targets:**
1. Click the Target dropdown in the header.
2. Select a target (e.g. `dev`, `prod`, `staging`).

The selection is stored per-project and applied to every subsequent dbt run as `--target <value>`.

**Where targets come from:**
wickd reads `profiles.yml` from the project directory first. If none is found there, it falls back to `~/.dbt/profiles.yml`. The available targets reflect the `outputs:` section of the active profile.

---

## Profiles (per-project)

Profiles are named sets of environment variables that can be activated as a group. This is useful for quickly switching between sets of credentials (e.g. "dev credentials" vs "staging credentials").

**Create a profile:**
1. Click **+ New Profile** in the Profiles section.
2. Enter a name.
3. Add key/value pairs to the profile.

**Activate a profile:**
Click **Activate** on any profile. Its variables are merged into the subprocess env for dbt runs and init pipeline steps, overriding global environment variables; project env vars override the profile.

Only one profile can be active at a time. Deactivating clears the overlay without deleting the profile.

---

## Global Profiles

Global profiles work the same as per-project profiles but are shared across all projects. They are managed from the **Global Settings** modal (click the gear icon on the Home page).

Use global profiles for credentials or env vars that apply to multiple projects (e.g. warehouse credentials shared across a team workspace).

### Profile on the Home page

The **Profile** dropdown in the Home page header picks the global profile for **combined docs** (Home → Docs). Generating combined docs runs each project's enabled init steps and then its docs, one project at a time, and both use:

1. the project's environment variables (highest)
2. the Home page profile, in place of the project's own active profile
3. global environment variables
4. wickd's process environment (lowest)

**Each project's own** (the default) uses whichever profile each project has active. The dropdown doesn't change any project's own selection, and it only affects combined docs. If a project's init step fails, its docs aren't regenerated: the project's card shows the failed step and its output, and the remaining projects continue.

---

## Settings

### Project settings

**INIT_SCRIPT_PATH** — the subdirectory within the project where init scripts are stored. Defaults to `init/`. Click the value to edit.

**REQUIREMENTS_PATH** — path to a `requirements.txt` file: absolute, `~/…`, or relative to the project root (e.g. `requirements.txt`). When set, this file is pip-installed into the dbt venv during every project open (the `base: pip install` init step). Click the value to edit; clear it to remove.

**WORKSPACE_PATH** — the subdirectory within the project where SQL Workspace files are stored. Defaults to `workspace/`. The directory is created automatically if it does not exist. Click the value to edit; clear it to reset to the default.

Use this to point the SQL Workspace at a different folder — for example `analysis/scratch` if you want workspace files committed alongside your models, or a path outside the project root for throwaway queries.

**DASHBOARDS_PATH** — the folder (inside the project) where metric dashboards are stored as YAML files. Defaults to `wickd/dashboards`. Click the value to edit; clear it to reset to the default. See [Build metric dashboards](metric-dashboards.md).

**NOTES_PATH** / **NOTES_IMG_PATH** — the folders (inside the project) for metric notes and the screenshots in them. Default `wickd/notes` and `wickd/img`. See [Write metric notes](metric-notes.md).

**DOCS_PATH** — the folder of Markdown pages shown in Docs → **Pages**, relative to the dbt project (it may point elsewhere in the git repo, e.g. `../docs`). Unset, wickd uses the project's `docs/`, else the git repo root's `docs/`. Click the value to edit; clear it to go back to the default. See [Browse project docs and Markdown pages](browse-docs.md).

**MONITOR_INTERVAL_HOURS** — how often metric monitors are checked automatically while wickd is open (wickd Pro), in whole hours (1 or more). Unset means off; builds and **Check now** still check them. See [Monitor metrics for anomalies](metric-monitors.md).

**MONITOR_SCHEDULE** — the same automatic check as a cron expression in your computer's local time, e.g. `0 9 * * 1-5` for weekdays at 9:00 (wickd Pro). It replaces `MONITOR_INTERVAL_HOURS` (saving one clears the other) and can fire at most every 15 minutes. Unset means off.

**METRIC_QUERY_TIMEOUT** — how many seconds each metric query (metric pages, the query view, dashboards, monitors) may run on your warehouse before it's stopped. Default 120, up to 3600. The clock starts once dbt has parsed the project, which has five minutes of its own.

**METRIC_QUERY_CONCURRENCY** — how many metric queries run at once, each `dbt show` in its own process (default 4, up to 16). Raise it for warehouses with a fixed cost per query, such as Athena, within your warehouse's limit on concurrent queries; each process takes a few hundred MB of memory. DuckDB projects always run one. See [Explore metrics](explore-metrics.md#slow-or-failing-queries).

**DIFF_BASE_TARGET** — the dbt target metric compare's "before" side reads (wickd Pro), e.g. `prod`. Unset, both sides read your active target, so only semantic YAML changes show. See [Compare metrics](compare-metrics.md).

**PROPAGATE_TAGS** — the column tags the Docs **Tags** tab follows through lineage (wickd Pro), comma-separated. Defaults to `pii,sensitive`. See [Inherit docs and trace tagged columns](inherit-docs-and-trace-tags.md).

**METRICFLOW_MODE** — whether MetricFlow runs for this project's semantic layer: `auto`, `off`, or empty to use the global default (`WICKD_METRICFLOW_MODE`). Choosing **Continue without MetricFlow** in the version dialog sets it to `off`. See [Use the semantic layer](semantic-layer.md).

### Global settings (read-only here)

Global settings are shown for reference but can only be edited in the Global Settings modal, whose Settings tab groups them into **dbt**, **AI** and **General** sections:

- **WICKD_DBT_PROJECTS_PATH** — the workspace directory scanned for dbt projects. List several folders separated by commas (`~/dbt-projects, ~/work/dbt`) and wickd treats them as one: every folder is scanned, and new projects are created in the first
- **WICKD_GLOBAL_REQUIREMENTS_PATH** — a global `requirements.txt` installed for every project
- **WICKD_DBT_CORE_VERSION** — the dbt-core release **Run global setup** installs when there's no global requirements file (blank = latest)
- **WICKD_LOG_LEVEL** — logging verbosity
- **WICKD_METRICFLOW_MODE** — the semantic layer default for projects: `auto` (default) or `off`
- **WICKD_SHARED_DOCS_PATHS** — Markdown folders outside any dbt project (for example a team's central `dbt/docs` next to `dbt/projects/`), comma-separated absolute paths, shown in the home page's combined docs **Pages** tab — see [Browse project docs](browse-docs.md#shared-docs-folders-in-combined-docs)
- **WICKD_PYTHON_PATH** — the Python interpreter dbt runs on (see below)

To change these, click the lock icon area or open Global Settings from the Home page.

### Choosing the Python version dbt runs on

dbt runs in its own virtual environment, built from a Python interpreter on your machine. On first launch wickd picks one automatically (the newest of `python3.13`, `python3.12`, `python3.11` it can find, including Homebrew and pyenv locations), and shows it as **WICKD_PYTHON_PATH** in Global Settings → Settings.

To switch, pick another interpreter from the dropdown. It lists every Python 3.11+ install wickd can find: PATH, Homebrew, pyenv's `~/.pyenv/versions/*`, and python.org installs under `/Library/Frameworks`. Symlinks to the same binary appear once, and interpreters inside a virtualenv are excluded. Installed a new Python? Click the rescan button next to the dropdown. You'll be asked to confirm, because switching rebuilds dbt's environment.

Switching rebuilds dbt's environment from scratch, so dbt-core and your adapters are removed. wickd then offers a **Run global setup** button to reinstall them from your global `requirements.txt`. Re-open any project that installs its own `REQUIREMENTS_PATH`. You can't switch while a dbt command, global setup, or init pipeline is running.

This works the same when running from a source checkout (`task start`): dbt gets its own venv at `data/dbt-venv`, separate from the backend's `backend/.venv`. The backend's Python is still chosen with `task install PYTHON=python3.12`.

---

## Subscription

Click the gear icon on the Home page to open **Global Settings**, then the **Subscription** tab. This shows the status of your wickd Pro license and lets you manage it without leaving the app. It's installation-wide, not per-project — the same license covers every project you open.

**If you have an active subscription:**
- Your license key is shown masked (`••••••••…`) by default. Click the eye icon to reveal it, and again to hide it. **Don't share this key** — anyone who has it can activate their own device on it, using up your device slots (and there's no other protection against this).
- To switch to a different key (e.g. a new subscription), click **Change license key** under it, paste the new key and click **Save key** (Enter also saves, Escape cancels). wickd saves it in place of the old key and checks it with Polar right away; if it's rejected, the reason shows under the box. Switching doesn't free this device's seat on the old key: do that in the customer portal.
- **Lost your license key?** Every license key box (Settings → Subscription, the Pricing page, and the upgrade prompt) links to the Polar customer portal. Sign in there with the email you purchased with to see your key, free up a device, or manage billing.
- Click **Manage subscription** to open the Polar customer portal (sign in with your purchase email). There you can see which devices use your key, free up a seat, update billing, or cancel. If you see more devices than you own, your key may have been shared or leaked: deactivate the extra one. Cancelling takes effect at the end of your current billing period, so Pro features keep working until then.

**If you don't have an active subscription:**
- Click **Subscribe to Pro** to open the checkout page.
- If you already have a license key (e.g. from a previous install or another device), click **Have a license key?** and paste it in, then click **Activate**.

---

## Requirements installation

wickd installs Python requirements into the same venv as the `dbt` binary (not into the app's own venv). Two sources are supported:

1. **Global** (`global_requirements_path`) — installed first, applies to all projects
2. **Per-project** (`REQUIREMENTS_PATH`) — installed second, applies to this project only

Both are installed during the `base: pip install` step every time you open a project. If neither is configured, the step is skipped.

Use this to install dbt packages, adapters, or other Python dependencies that your models or macros require.

These are Python packages. For dbt packages (`packages.yml`), see [Manage dbt packages](manage-packages.md).
