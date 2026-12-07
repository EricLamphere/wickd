// Create a workspace file from a model: a copy of its SQL, or a starter query that selects from it.
import { api, type FileNode, type ModelNode } from '../../../lib/api';
import { importedFileBase, uniqueSqlName } from './importModel';
import { nextUntitledName } from './openFile';

export type FromModelMode = 'copy' | 'query';

const QUERY_LIMIT = 100;

function starterQuery(modelName: string): string {
  return `select *\nfrom {{ ref('${modelName}') }}\nlimit ${QUERY_LIMIT}\n`;
}

/** Writes the new file into `dirPath` (named after the model) and returns it. */
export async function createFromModel(
  projectId: number,
  dirPath: string,
  model: ModelNode,
  mode: FromModelMode,
): Promise<FileNode> {
  if (mode === 'copy' && !model.original_file_path) {
    throw new Error(`${model.name} has no SQL file`);
  }
  const content = mode === 'copy'
    ? (await api.files.getContent(projectId, model.original_file_path as string)).content
    : starterQuery(model.name);
  const siblings = await api.files.list(projectId, dirPath);
  const taken = siblings.map((n) => n.name);
  const name = mode === 'copy' ? uniqueSqlName(importedFileBase(model.name), taken) : nextUntitledName(taken);
  const created = await api.files.newFile(projectId, name, dirPath, false);
  await api.files.putContent(projectId, created.path, content);
  return created;
}
