# Mermaid's own code, under the MIT License: see the repository's LICENSE.

"""Random small inputs for selection_differential_test.go.txt (#1479), in the graph JSON the
Mermaid adapter writes (packages/layout-tala/src/adapter/in.ts). Two families:

    python3 selection_inputs.py <count> <outdir>         # r00000.json ...: mixed graphs
    python3 selection_inputs.py <count> <outdir> turn    # t00000.json ...: turn graphs

Mixed: 1 to 28 nodes of eleven shapes, up to four groups nested three deep, edges with labels,
end labels, both or no arrowheads, self-loops and repeats, edges at groups, a direction on the
root and on groups, and pins. Turn: see turn_graph. Graph i is made from a seed of its own
(1479000 + i, 1479500000 + i), so a run writes the same files each time.
"""
import json, random, sys
count, out = int(sys.argv[1]), sys.argv[2]
family = sys.argv[3] if len(sys.argv) > 3 else "mixed"
SHAPES = ['Square', 'Square', 'Square', 'Oval', 'Circle', 'Diamond', 'Hexagon', 'Cylinder', 'Document', 'Cloud', 'Text']
DIRS = ['down', 'right', 'up', 'left']
def label(r, w=(20, 120), h=(17, 40)):
    return {"Text": "", "Position": "", "Width": r.randint(*w), "Height": r.randint(*h)}
def edge_record(k, a, b, r):
    return {"id": k, "d2id": f"e{k}", "from": a, "to": b, "points": [], "minWidth": 10, "minHeight": 10, "labelPercentage": 0, "style": {}, "sourceArrowhead": "none", "targetArrowhead": "triangle"}
def turn_graph(r):
    """A container with no direction of its own under a directed root: its interior a cycle
    with chords (no tree, no hierarchy, no run of steps), the container the source of three to
    five edges. Go may turn such an interior a quarter (orientSourceInterior)."""
    inner, outer = r.randint(3, 9), r.randint(3, 5)
    n = inner + outer
    gid = n + 1
    nodes = [{"id": k, "d2id": f"n{k}", "width": r.randint(40, 160), "height": r.randint(30, 80), "topLeft": None, "shapeType": "Square"} for k in range(1, n + 1)]
    nodes.append({"id": gid, "d2id": "g", "width": 80, "height": 20, "topLeft": None, "shapeType": "", "label": label(r, (30, 90), (17, 24))})
    pairs = [(k, k % inner + 1) for k in range(1, inner + 1)]
    for _ in range(r.randint(0, inner)):
        a, b = r.sample(range(1, inner + 1), 2)
        pairs.append((a, b))
    pairs += [(gid, inner + k) for k in range(1, outer + 1)]
    if r.random() < 0.3: pairs.append((gid, inner + r.randint(1, outer)))
    for _ in range(r.randint(0, 2)):
        a, b = r.sample(range(inner + 1, n + 1), 2)
        pairs.append((a, b))
    edges = [edge_record(k + 1, a, b, r) for k, (a, b) in enumerate(pairs)]
    containers = {"0": list(range(inner + 1, n + 1)) + [gid], str(gid): list(range(1, inner + 1))}
    return {"nodes": nodes, "edges": edges, "CellSize": 0, "containers": containers, "directions": {"0": r.choice(["right", "left", "right", "left", "up", "down"])}, "crossingCost": 0, "turnCost": 0, "nonCenterPortCost": 0}
for i in range(count if family == "turn" else 0):
    json.dump(turn_graph(random.Random(1479_500_000 + i)), open(f"{out}/t{i:05d}.json", "w"))
for i in range(count if family == "mixed" else 0):
    r = random.Random(1479_000 + i)
    n = r.randint(1, 14) if r.random() < 0.85 else r.randint(15, 28)
    groups = 0 if r.random() < 0.35 else r.randint(1, 4)
    nodes, containers = [], {"0": []}
    parent_of = {}
    for k in range(1, n + 1):
        shape = r.choice(SHAPES)
        w, h = r.randint(40, 200), r.randint(30, 90)
        if shape == 'Circle': h = w
        node = {"id": k, "d2id": f"n{k}", "width": w, "height": h, "topLeft": None, "shapeType": shape}
        if shape == 'Text': node["label"] = label(r)
        nodes.append(node)
    gids = list(range(n + 1, n + groups + 1))
    for j, gid in enumerate(gids):
        node = {"id": gid, "d2id": f"g{gid}", "width": r.randint(60, 120), "height": r.randint(17, 30), "topLeft": None, "shapeType": "", "label": label(r, (30, 110), (17, 24))}
        if r.random() < 0.1: del node["label"]
        nodes.append(node)
        # a group sits at the root or in an earlier group (depth at most 3)
        parent = 0
        if j > 0 and r.random() < 0.4:
            parent = r.choice(gids[:j])
            depth, p = 1, parent
            while parent_of.get(p, 0): depth, p = depth + 1, parent_of[p]
            if depth >= 3: parent = 0
        parent_of[gid] = parent
        containers.setdefault(str(parent), []).append(gid)
    for k in range(1, n + 1):
        parent = r.choice(gids) if gids and r.random() < 0.6 else 0
        containers.setdefault(str(parent), []).append(k)
    # a group with no member is a leaf with a label: drop it from being a container key
    # containers lists must be in node order per container
    for key in containers: containers[key].sort()
    containers = {k: v for k, v in containers.items() if v or k == "0"}
    members = set(int(k) for k in containers if k != "0")
    ends = [k for k in range(1, n + 1)]
    if r.random() < 0.3: ends += gids  # edges at groups
    m = 0 if n == 1 and r.random() < 0.5 else r.randint(max(0, n - 3), min(40, n + n // 2 + 2))
    edges = []
    def descends(a, b):  # a inside b
        p = None
        for key, kids in containers.items():
            if a in kids: p = int(key)
        while p:
            if p == b: return True
            p = parent_of.get(p, 0)
        return False
    for e in range(1, m + 1):
        mode = r.random()
        a = r.choice(ends)
        b = a if mode < 0.06 and a <= n else r.choice(ends)
        if edges and mode > 0.94: a, b = edges[-1]["from"], edges[-1]["to"]
        if a != b and (descends(a, b) or descends(b, a)): continue
        if a == b and a > n: continue
        heads = r.random()
        src, dst = ("none", "triangle") if heads < 0.8 else (("triangle", "triangle") if heads < 0.9 else ("none", "none"))
        edge = {"id": len(edges) + 1, "d2id": f"e{len(edges) + 1}", "from": a, "to": b, "points": [], "minWidth": 10, "minHeight": 10, "labelPercentage": 0, "style": {}, "sourceArrowhead": src, "targetArrowhead": dst}
        if r.random() < 0.25:
            edge["label"] = label(r, (20, 90), (17, 25))
            edge["minWidth"], edge["minHeight"] = edge["label"]["Width"] + 10, edge["label"]["Height"] + 10
        if r.random() < 0.04: edge["sourceArrowheadLabel"] = label(r, (10, 30), (15, 20))
        if r.random() < 0.04: edge["targetArrowheadLabel"] = label(r, (10, 30), (15, 20))
        if heads >= 0.97: edge["reversedForLayout"] = True
        edges.append(edge)
    directions = {"0": r.choice(DIRS) if r.random() < 0.6 else "down"}
    for gid in gids:
        if gid in members and r.random() < 0.2: directions[str(gid)] = r.choice(DIRS)
    if r.random() < 0.06:  # pins
        for node in r.sample(nodes[:n], k=min(n, r.randint(1, 3))):
            node["fixedTopLeft"] = {"x": r.randint(-300, 600), "y": r.randint(-300, 600)}
    g = {"nodes": nodes, "edges": edges, "CellSize": 0, "containers": containers, "directions": directions, "crossingCost": 0, "turnCost": 0, "nonCenterPortCost": 0}
    json.dump(g, open(f"{out}/r{i:05d}.json", "w"))
