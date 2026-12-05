// seed-empty-repo.mjs — bootstrap the empty GitHub repo with a first
// commit via the Contents API (the git-data blob endpoint 409s on an
// empty repo: "Git Repository is empty"). Seeds README.md so that
// api_push.py --base <seed-sha> can then replicate the real commit on
// top. Prints the seed commit sha.
import { readFileSync } from 'node:fs';

// Reuse the connector credential helper from api_push.py's directory by
// shelling out to python for the authenticated call.
import { execFileSync } from 'node:child_process';

const readme = readFileSync(
  new URL('../README.md', import.meta.url).pathname, 'utf8');
const b64 = Buffer.from(readme, 'utf8').toString('base64');

const py = `
import json, sys
sys.path.insert(0, "/home/hatch/workspace/custom-connectors/custom.github/bin")
from api_push import gh
st, body = gh("PUT", "/repos/Ajot00/kestrel-flats-rover/contents/README.md", {
    "message": "KESTREL FLATS: seed README",
    "content": ${JSON.stringify(b64)},
})
print(json.dumps({"status": st, "commit": body["commit"]["sha"], "path": body["content"]["path"]}))
`;
const out = execFileSync('python3', ['-c', py], { encoding: 'utf8' });
console.log(out);
