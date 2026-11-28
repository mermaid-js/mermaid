// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank_queue.go (d2 411e9ce52):
// `nodeMinHeap`, the binary min-heap of node indexes behind the stable Kahn traversals.

/** Go's `nodeMinHeap`: node indexes, which already follow entity-id order. */
export type NodeMinHeap = number[];

/** Go's `(*nodeMinHeap).push`. */
export function heapPush(heap: NodeMinHeap, node: number): void {
  heap.push(node);
  for (let child = heap.length - 1; child > 0; ) {
    const parent = Math.floor((child - 1) / 2);
    if ((heap[parent] as number) <= (heap[child] as number)) break;
    swap(heap, parent, child);
    child = parent;
  }
}

/** Go's `(*nodeMinHeap).pop`: the smallest index. The heap must not be empty. */
export function heapPop(heap: NodeMinHeap): number {
  const root = heap[0] as number;
  const last = heap.pop() as number;
  if (heap.length === 0) return root;
  heap[0] = last;
  for (let parent = 0; ; ) {
    const left = parent * 2 + 1;
    if (left >= heap.length) break;
    let child = left;
    const right = left + 1;
    if (right < heap.length && (heap[right] as number) < (heap[left] as number)) child = right;
    if ((heap[parent] as number) <= (heap[child] as number)) break;
    swap(heap, parent, child);
    parent = child;
  }
  return root;
}

function swap(heap: NodeMinHeap, i: number, j: number): void {
  const t = heap[i] as number;
  heap[i] = heap[j] as number;
  heap[j] = t;
}
