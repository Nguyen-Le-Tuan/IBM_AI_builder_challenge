#!/usr/bin/env bash
# tools/agents/bob_denylist.sh — add the team's denied shell commands to Bob's settings on this laptop.
#   tools/agents/bob_denylist.sh           print what would change (changes nothing)
#   tools/agents/bob_denylist.sh --apply   write it; the old file is kept as settings.json.before-denylist
# OPTIONAL, and it does NOT protect the worker loop: tested on 2026-11-15 with Bob Shell 2.1.0, `bob run --trust`
# still ran `curl --version` with this list in place. The worker loop is protected by the guard in lib.sh
# (make_bob_guard), which needs no setup. This list may still matter in the Bob IDE and in interactive `bob`
# sessions (not tested). The file and key names follow https://bob.ibm.com/docs/shell/configuration/approval-settings.
# A human runs this, never an agent.
set -u
command -v python3 >/dev/null 2>&1 || { echo "python3 is not installed" >&2; exit 1; }
APPLY=0; [ "${1:-}" = "--apply" ] && APPLY=1
APPLY="$APPLY" python3 - <<'PYEOF'
import json, os, shutil, sys
DENY = ["sudo", "rm -rf", "git push", "git commit", "git reset --hard", "git clean",
        "gh", "curl", "wget", "ssh", "scp"]
path = os.path.expanduser("~/.bob/settings/settings.json")
apply = os.environ.get("APPLY") == "1"
data = {}
if os.path.exists(path):
    try:
        data = json.load(open(path))
    except ValueError as err:
        sys.exit(f"{path} is not valid JSON ({err}); fix it by hand first")
executors = data.setdefault("approval", {}).setdefault("allowedExecutors", [])
entry = next((x for x in executors if x.get("toolId") == "execute_command"), None)
if entry is None:
    entry = {"toolId": "execute_command", "approvedCommands": []}
    executors.append(entry)
before = entry.get("deniedCommands", [])
after = sorted(set(before) | set(DENY))
added = [c for c in after if c not in before]
entry["deniedCommands"] = after
print("File:   ", path)
print("Denied: ", ", ".join(after))
print("New:    ", ", ".join(added) if added else "(nothing, already complete)")
if not apply:
    print("Dry run: nothing written. Run again with --apply.")
    sys.exit(0)
os.makedirs(os.path.dirname(path), exist_ok=True)
if os.path.exists(path):
    shutil.copy(path, path + ".before-denylist")
with open(path, "w") as fh:
    json.dump(data, fh, indent=2)
    fh.write("\n")
print("Written. It applies to the next Bob session. It is not enforced under `bob run`; the worker loop uses its own guard.")
PYEOF
