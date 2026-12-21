// Create a workspace file from a model or test: a copy of its SQL, or a starter query that selects
// from it. Generic tests (defined in schema YAML) have no .sql file, so their compiled SQL is copied.
import { api, type FileNode, type ModelNode } from '../../../lib/api';
import { importedFileBase, sqlFromFile, uniqueSqlName } from './importModel';
import { nextUntitledName, rememberOpenFile } from './openFile';
import { CONTENT_KEY, TAB_KEY } from './sessionKeys';

export type FromModelMode = 'copy' | 'query';

const QUERY_LIMIT = 100;

function starterQuery(modelName: string): string {
  return `select *\nfrom {{ ref('${modelName}') }}\nlimit ${QUERY_LIMIT}\n`;
}

async function copiedSql(projectId: number, node: ModelNode): Promise<string> {
  if (!node.original_file_path) throw new Error(`${node.name} has no SQL file`);
  if (sqlFromFile(node)) return (await api.files.getContent(projectId, node.original_file_path)).content;
  const { compiled_sql } = await api.models.getCompiled(projectId, node.unique_id);
  return `-- Compiled SQL of the test ${node.name} (defined in ${node.original_file_path})\n${compiled_sql.trim()}\n`;
}

/** Writes the new file into `dirPath` (named after the model or test) and returns it. */
export async function createFromModel(
  projectId: number,
  dirPath: string,
  model: ModelNode,
  mode: FromModelMode,
): Promise<FileNode> {
  const content = mode === 'copy' ? await copiedSql(projectId, model) : starterQuery(model.name);
  const siblings = await api.files.list(projectId, dirPath);
  const taken = siblings.map((n) => n.name);
  const name = mode === 'copy' ? uniqueSqlName(importedFileBase(model.name), taken) : nextUntitledName(taken);
  const created = await api.files.newFile(projectId, name, dirPath, false);
  await api.files.putContent(projectId, created.path, content);
  return created;
}

/**
 * Side pane "Open in Workspace": copy the node's SQL into a new file at the workspace's top level
 * and have the SQL Workspace open it. The caller navigates there.
 */
export async function copyNodeToWorkspace(projectId: number, node: ModelNode): Promise<string> {
  const { relative_path: workspace } = await api.workspace.getPath(projectId);
  const created = await createFromModel(projectId, workspace, node, 'copy');
  rememberOpenFile(projectId, created.path);
  try {
    sessionStorage.removeItem(CONTENT_KEY(projectId, created.path));
    sessionStorage.setItem(TAB_KEY(projectId), 'code');
  } catch {
    // storage unavailable: the Workspace just won't preselect the file
  }
  return created.path;
}
