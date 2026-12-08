import json, uuid, copy
from pathlib import Path
# Game loads claude/assets via <base href="claude/"> — patch BOTH copies.
T_LDTK = 16
ROOT = Path(__file__).resolve().parents[1]
PATHS = [
    ROOT / "claude" / "assets" / "levels" / "awdjoo-beta.ldtk",
    ROOT / "assets" / "levels" / "awdjoo-beta.ldtk",
]
# Paulo: A front M&V; A slope top; A Laitu right; TrynGlow roof / gate / basement
SPAWNS = [
    ("A", None, 36, 31),
    ("A", None, 79, 25),
    ("A", None, 72, 25),
    ("A", "tri", 60, 14),
    ("A", "tri", 110, 31),
    ("A", "tri", 60, 44),
]

def patch(path: Path):
    d = json.loads(path.read_text(encoding="utf-8"))
    layer = next(L for L in d["levels"][0]["layerInstances"] if L.get("__type") == "Entities")
    tmpl = next(e for e in layer["entityInstances"] if e["__identifier"] == "Enemy")
    layer["entityInstances"] = [e for e in layer["entityInstances"] if e["__identifier"] != "Enemy"]
    for kind, ai, c, r in SPAWNS:
        e = copy.deepcopy(tmpl)
        e["iid"] = str(uuid.uuid4())
        e["__grid"] = [c, r]
        e["px"] = [c * T_LDTK, r * T_LDTK]
        e["__cx"], e["__cy"] = c, r
        e["width"], e["height"] = 16, 16
        fields, have = [], set()
        for f in e.get("fieldInstances", []):
            f = dict(f)
            fid = f["__identifier"]; have.add(fid)
            if fid == "kind":
                f["__value"] = kind
                if "v" in f: f["v"] = kind
            elif fid == "ai":
                f["__value"] = ai
                if "v" in f: f["v"] = ai
            fields.append(f)
        if "kind" not in have:
            fields.append({"__identifier": "kind", "__value": kind, "__type": "String", "defUid": 0, "realEditorValues": []})
        if "ai" not in have:
            fields.append({"__identifier": "ai", "__value": ai, "__type": "String", "defUid": 0, "realEditorValues": []})
        e["fieldInstances"] = fields
        layer["entityInstances"].append(e)
    path.write_text(json.dumps(d, indent=2) + "\n", encoding="utf-8")
    print(path, "enemies", sum(1 for e in layer["entityInstances"] if e["__identifier"] == "Enemy"))

for p in PATHS:
    patch(p)
