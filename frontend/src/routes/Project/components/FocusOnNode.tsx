import { useEffect } from 'react';
import { useNodesInitialized, useReactFlow, type Node } from '@xyflow/react';
import { NODE_HEIGHT, NODE_WIDTH } from '../lib/layout';

/** Zoom a node opened from elsewhere is shown at: its name and columns read at a glance. */
export const FOCUS_ZOOM = 1.25;
const FOCUS_DURATION_MS = 300;

export interface FocusRequest {
  uid: string;
  /** Bumped per request, so asking for the same node again re-centers. */
  seq: number;
}

interface FocusOnNodeProps {
  request: FocusRequest | null;
  nodes: Node[];
  onDone: () => void;
}

/** Point the viewport should center on to show `node` (its measured box, else the layout size). */
export function nodeCenter(node: Pick<Node, 'position' | 'measured'>): { x: number; y: number } {
  const width = node.measured?.width ?? NODE_WIDTH;
  const height = node.measured?.height ?? NODE_HEIGHT;
  return { x: node.position.x + width / 2, y: node.position.y + height / 2 };
}

/**
 * Centers and zooms the DAG on the requested node once it's on screen (measured), then calls
 * `onDone`. A request for a node that isn't in the graph yet waits (a filter change may be
 * about to show it); the page drops it when the user moves on.
 */
export function FocusOnNode({ request, nodes, onDone }: FocusOnNodeProps) {
  const { setCenter } = useReactFlow();
  const initialized = useNodesInitialized();

  useEffect(() => {
    if (!request || !initialized) return;
    const node = nodes.find((n) => n.id === request.uid);
    if (!node) return;
    const { x, y } = nodeCenter(node);
    void setCenter(x, y, { zoom: FOCUS_ZOOM, duration: FOCUS_DURATION_MS });
    onDone();
  }, [request, nodes, initialized, setCenter, onDone]);

  return null;
}
