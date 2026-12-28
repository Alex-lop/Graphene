"""What PyPI shows a stranger, and the command `uvx graphene-map` finds."""

import json
import os
import re
import subprocess
import textwrap
import tomllib
from pathlib import Path

ROOT = Path(__file__).parent.parent
PROJECT = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]
CI = (ROOT / ".github/workflows/ci.yml").read_text()
RELEASE = (ROOT / ".github/workflows/release.yml").read_text()


def test_uvx_graphene_map_runs_the_same_app_as_graphene():
    assert PROJECT["scripts"]["graphene-map"] == PROJECT["scripts"]["graphene"]


def test_the_description_is_one_plain_sentence():
    text = PROJECT["description"]
    assert len(text) < 160
    assert text.endswith(".") and not re.search(r"[.!?]\s", text)  # one sentence
    assert not re.search(r"\b(node|scope|check|hook)", text, re.IGNORECASE)  # the plan's own words


def test_the_keywords_lead_with_what_a_stranger_searches_for():
    assert PROJECT["keywords"][:3] == ["claude-code", "coding-agents", "ai-agents"]


def test_ci_is_callable_by_the_release_and_not_triggered_twice_for_a_tag():
    assert re.search(r"^  workflow_call:", CI, re.MULTILINE)  # the release runs the suite itself
    assert "tags:" not in CI  # so a tag push does not run it a second time


def test_the_suite_lists_its_skips():
    assert re.search(r"uv run pytest .*-rs", CI)  # each leg's log names what it skipped


def test_the_release_publishes_only_after_the_suite_passes():
    suite = re.search(r"^  (\S+):\n    uses: \./\.github/workflows/ci\.yml\b", RELEASE, re.MULTILINE)
    assert suite  # a job of the release runs the suite on the tagged commit
    publish = RELEASE.split("\n  publish:\n", 1)[1]
    assert re.search(rf"needs: \[.*\b{suite[1]}\b.*\]", publish.split("\n", 1)[0])


def test_the_release_runs_the_published_version_as_a_stranger():
    after = RELEASE.split("pypa/gh-action-pypi-publish", 1)[1]  # after the upload
    assert "graphene demo --cheat" in after and "uvx --isolated" in after
    assert all(f"{name}=$(mktemp -d)" in after for name in ("HOME", "UV_TOOL_DIR", "UV_CACHE_DIR"))
    assert re.search(r"for \w+ in .*; do", after)  # a retry: PyPI's index can lag the upload


def test_a_tag_of_the_extensions_own_publishes_no_cli_and_one_that_names_neither_version_stops(tmp_path):
    """v0.12.0 was the extension's tag, with the CLI at 0.10.0: the release uploaded 0.10.0 again, PyPI
    refused it and the run went red with nothing wrong. The step is run here as the workflow has it."""
    step = RELEASE.split("name: Whose version the tag names\n        run: |\n", 1)[1]
    step = step.split("\n      - ", 1)[0]
    extension = json.loads((ROOT / "editors/vscode/package.json").read_text())["version"]

    def tagged(name):
        out = tmp_path / name
        out.touch()
        env = os.environ | {"GITHUB_REF_NAME": name, "GITHUB_OUTPUT": str(out)}
        ran = subprocess.run(["bash", "-e", "-c", textwrap.dedent(step)], cwd=ROOT, env=env,
                             capture_output=True, text=True)
        return ran.returncode, out.read_text(), ran.stdout

    assert tagged(f"v{PROJECT['version']}")[:2] == (0, "publish=yes\n")
    code, out, said = tagged(f"v{extension}")
    assert (code, out) == (0, "") and "nothing to publish" in said
    assert tagged("v99.0.0")[:2] == (1, "")
    publish = RELEASE.split("\n  publish:\n", 1)[1]
    assert "if: needs.build.outputs.publish == 'yes'" in publish
    assert "publish: ${{ steps.tag.outputs.publish }}" in RELEASE and "- id: tag\n" in RELEASE
