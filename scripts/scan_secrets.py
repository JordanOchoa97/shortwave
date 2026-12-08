import os
import shutil
import subprocess
import tempfile
from pathlib import Path


def main() -> int:
    gitleaks = shutil.which("gitleaks")
    if gitleaks is None:
        raise SystemExit(
            "Gitleaks is required for make security. Install the official CLI and add it to PATH."
        )

    git_env = os.environ | {
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_OPTIONAL_LOCKS": "0",
    }
    command = [gitleaks, "--no-banner", "--redact=100"]
    tracked_and_candidate = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        env=git_env,
    )
    root = Path.cwd()
    Path(".local").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="secret-scan-", dir=".local") as temporary:
        snapshot = Path(temporary)
        for record in set(tracked_and_candidate.split(b"\0")) - {b""}:
            path = Path(os.fsdecode(record))
            source = root / path
            if source.is_symlink() or not source.resolve().is_relative_to(root):
                raise SystemExit(
                    f"Cannot scan a candidate path that may leave the workspace: {path}"
                )
            if not source.exists():
                continue
            if not source.is_file():
                raise SystemExit(f"Cannot scan a non-file candidate: {path}")
            target = snapshot / path
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)

        history = subprocess.run(
            [*command, "git", "--log-opts=--all", "."], env=git_env, check=False
        ).returncode
        candidate = subprocess.run(
            [*command, "dir", str(snapshot)], env=git_env, check=False
        ).returncode
    return history or candidate


if __name__ == "__main__":
    raise SystemExit(main())
