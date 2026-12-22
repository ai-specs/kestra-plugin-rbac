"""Run only reviewed source checks with act; never execute publication jobs."""
import hashlib
import os
import shlex
from pathlib import Path
import subprocess as sp
import tempfile
import yaml


def output(*args):
    return sp.check_output(args, text=True).strip()


root = Path.cwd()
source = Path(".github/workflows/build.yml").read_bytes()
if hashlib.sha256(source).hexdigest() != "9fb8806a5fbcbf1c30a023c3cc91f09321cec6bf8bfca8057406e021bea34259":
    raise SystemExit("Workflow changed: review the local mapping before running host commands")
if output("git", "status", "--porcelain"):
    raise SystemExit("Review and commit changes before host execution")
job = yaml.safe_load(source)["jobs"]["build"]
os.umask(0o077)
Path(".work").mkdir(exist_ok=True)
area = Path(tempfile.mkdtemp(dir=root / ".work", prefix="act-"))
checkout = area / "source"
sp.run(["git", "clone", "-q", "--local", "--no-hardlinks", str(root), str(checkout)], check=True)
if output("git", "-C", checkout, "rev-parse", "HEAD") != output("git", "rev-parse", "HEAD"):
    raise SystemExit("Checkout mismatch")
print("Scope: build only; no release or upload.", area, flush=True)
steps = []
for step in job["steps"]:
    if "uses" in step:
        if step["uses"] not in ['actions/checkout@v4', 'actions/setup-java@v4', 'actions/setup-node@v4', 'actions/upload-artifact@v4', 'gradle/actions/setup-gradle@v4']:
            raise SystemExit("Unreviewed action: " + step["uses"])
        continue
    if step["name"] == "Authenticate to the host image registry":
        continue
    if step.get("working-directory") == "rbac/ui":
        step["working-directory"] = "ui"
    else:
        step.pop("working-directory", None)
    step["run"] = step["run"].replace("rbac/scripts/prepare-host.sh", "scripts/prepare-host.sh")
    step["run"] = step["run"].replace("install --with-deps chromium", "install chromium")
    work = checkout / step.pop("working-directory", ".")
    step["run"] = (f"export GITHUB_WORKSPACE={shlex.quote(str(checkout))}\n"
                   f"cd {shlex.quote(str(work))}\n" + step["run"])
    steps.append(step)
job["steps"] = steps
job["runs-on"] = "local-host"
workflow = area / "local.yml"
# act host execution has no service network. Use a disposable loopback PG.
service = job.pop("services")["policy-postgres"]
container = output("docker", "run", "-d", "-p", "127.0.0.1::5432", "-e",
                   "POSTGRES_PASSWORD=" + service["env"]["POSTGRES_PASSWORD"], service["image"])
try:
    port = output("docker", "port", container, "5432/tcp").split(":")[-1]
    sp.run(["docker", "exec", container, "sh", "-c",
            "until pg_isready -h 127.0.0.1 -U postgres; do sleep 1; done"], timeout=60, check=True)
    for step in steps:
        if "RBAC_STORE_TEST_JDBC" in step.get("env", {}):
            step["env"]["RBAC_STORE_TEST_JDBC"] = f"jdbc:postgresql://127.0.0.1:{port}/postgres"
    workflow.write_text(yaml.safe_dump({"name": "local", "on": "push", "jobs": {"build": job}}, sort_keys=False))
    sp.run(["act", "push", "-W", workflow, "-P", "local-host=-self-hosted", "--no-cache-server",
            "--secret-file", os.devnull, "--env-file", os.devnull, "--var-file", os.devnull, "--rm"],
           cwd=checkout, check=True, env={k: os.environ[k] for k in ("HOME", "LANG", "PATH") if k in os.environ})
finally:
    sp.run(["docker", "rm", "-fv", container], check=True)
