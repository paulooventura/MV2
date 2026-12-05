# Writes claude/assets/levels/test-chamber.ldtk: an empty room (walls, floor, ceiling, nothing else but Mind's spawn)
# built from stage 1.1's layer definitions so the game loads it like any stage. Used by test-chamber.html.
import json, copy, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / "claude" / "assets" / "levels"
j = json.load(open(root / "awdjoo-beta.ldtk", encoding="utf-8"))
COLS, ROWS = 64, 36
lv = copy.deepcopy(j["levels"][0])
lv.update({"identifier": "Test_Chamber", "iid": "test-chamber", "pxWid": COLS * 16, "pxHei": ROWS * 16})
lv["fieldInstances"] = [{"__identifier": "skyRows", "__type": "Int", "__value": 0}, {"__identifier": "stageName", "__type": "String", "__value": "TEST CHAMBER"}, {"__identifier": "stageSub", "__type": "String", "__value": "an empty room"}]
for l in lv["layerInstances"]:
    l["__cWid"], l["__cHei"] = COLS, ROWS
    if l["__identifier"] == "Collision":
        g = [0] * (COLS * ROWS)
        for r in range(ROWS):
            for c in range(COLS):
                if r == 0 or c == 0 or c == COLS - 1 or r >= ROWS - 3:
                    g[r * COLS + c] = 1
        l["intGridCsv"] = g
    elif l["__identifier"] == "Skin":
        l["intGridCsv"] = [0] * (COLS * ROWS)
    elif l["__identifier"] == "Entities":
        spawn = [e for e in l["entityInstances"] if e["__identifier"] == "MindSpawn"][0]
        spawn = copy.deepcopy(spawn); spawn["iid"] = "chamber-spawn"; spawn["px"] = [8 * 16, (ROWS - 3 - 3) * 16]; spawn["__grid"] = [8, ROWS - 6]
        l["entityInstances"] = [spawn]
j["levels"] = [lv]
j["__header__"] = {"fileType": "LDtk Project JSON", "app": "MV2 test chamber", "doc": "An empty room for placing things and testing them"}
json.dump(j, open(root / "test-chamber.ldtk", "w", encoding="utf-8"), separators=(",", ":"))
print("wrote", root / "test-chamber.ldtk")
