"""Tests for backend/Dockerfile and backend/.dockerignore.

Each test corresponds to one acceptance criterion from issue #154.
No docker command is executed; files are read as text only.
"""
from __future__ import annotations

from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent.parent
_DOCKERFILE = _BACKEND_DIR / "Dockerfile"
_DOCKERIGNORE = _BACKEND_DIR / ".dockerignore"

_EXPECTED_HEADER = (
    "# Build from backend/: docker build -t iehl-backend ."
    " Run: docker run --rm -p 8000:8000"
    " -e LLM_PROVIDER -e LLM_API_KEY -e LLM_MODEL -e LLM_BASE_URL iehl-backend"
)

_EXPECTED_INSTRUCTIONS = [
    "FROM python:3.12-slim",
    "ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1",
    "WORKDIR /app",
    "COPY requirements.txt ./",
    "RUN pip install --no-cache-dir -r requirements.txt",
    "COPY app ./app",
    "RUN useradd --create-home --uid 10001 appuser",
    "USER appuser",
    "EXPOSE 8000",
    'CMD ["uvicorn", "--factory", "app.main:create_app_from_env", "--host", "0.0.0.0", "--port", "8000"]',
]

_FORBIDDEN_SUBSTRINGS = [
    "COPY .env",
    "ADD ",
    "tests",
    ".venv",
    "LLM_API_KEY=",
    "FETCH_ALLOW_LOOPBACK",
    "https://",
    "http://",
]

_EXPECTED_DOCKERIGNORE_LINES = [
    ".env",
    ".env.*",
    "!.env.example",
    ".venv",
    "tests",
    "**/__pycache__",
    "**/*.pyc",
    ".pytest_cache",
]


def _dockerfile_lines() -> list[str]:
    return _DOCKERFILE.read_text(encoding="utf-8").splitlines()


def _instruction_lines(lines: list[str]) -> list[str]:
    """Return non-comment, non-blank lines."""
    return [ln for ln in lines if ln.strip() and not ln.strip().startswith("#")]


# ---------------------------------------------------------------------------
# Criterion 1: The header
# ---------------------------------------------------------------------------
def test_dockerfile_header():
    """The first line of Dockerfile is exactly the required header."""
    lines = _dockerfile_lines()
    assert lines, "Dockerfile is empty"
    assert lines[0] == _EXPECTED_HEADER, (
        f"First line mismatch.\nExpected: {_EXPECTED_HEADER!r}\nGot:      {lines[0]!r}"
    )


# ---------------------------------------------------------------------------
# Criterion 2: The instructions (non-comment, non-blank lines in order)
# ---------------------------------------------------------------------------
def test_dockerfile_instructions():
    """Non-comment, non-blank lines of Dockerfile are exactly the ten expected instructions."""
    lines = _dockerfile_lines()
    actual = _instruction_lines(lines)
    assert actual == _EXPECTED_INSTRUCTIONS, (
        f"Instruction lines mismatch.\nExpected:\n"
        + "\n".join(_EXPECTED_INSTRUCTIONS)
        + f"\nGot:\n"
        + "\n".join(actual)
    )


# ---------------------------------------------------------------------------
# Criterion 3: Forbidden content
# ---------------------------------------------------------------------------
def test_dockerfile_forbidden_content():
    """Dockerfile contains none of the forbidden substrings."""
    content = _DOCKERFILE.read_text(encoding="utf-8")
    for substring in _FORBIDDEN_SUBSTRINGS:
        # 'ADD ' check: useradd is explicitly allowed, so only reject lines
        # where the instruction itself starts with ADD (after stripping).
        if substring == "ADD ":
            lines = content.splitlines()
            bad = [ln for ln in lines if ln.lstrip().startswith("ADD ")]
            assert not bad, f"Dockerfile must not contain ADD instructions; found: {bad}"
        else:
            assert substring not in content, (
                f"Dockerfile must not contain {substring!r}"
            )


# ---------------------------------------------------------------------------
# Criterion 4: Non-root user ordering
# ---------------------------------------------------------------------------
def test_dockerfile_non_root_user_ordering():
    """USER appuser comes after RUN useradd and before CMD."""
    lines = _dockerfile_lines()
    instruction_lines = _instruction_lines(lines)

    def _idx(prefix: str) -> int:
        for i, ln in enumerate(instruction_lines):
            if ln.startswith(prefix):
                return i
        return -1

    idx_useradd = _idx("RUN useradd")
    idx_user = _idx("USER appuser")
    idx_cmd = _idx("CMD")

    assert idx_useradd != -1, "RUN useradd line not found"
    assert idx_user != -1, "USER appuser line not found"
    assert idx_cmd != -1, "CMD line not found"
    assert idx_useradd < idx_user, "USER appuser must come after RUN useradd"
    assert idx_user < idx_cmd, "USER appuser must come before CMD"


# ---------------------------------------------------------------------------
# Criterion 5: .dockerignore lines
# ---------------------------------------------------------------------------
def test_dockerignore_lines():
    """The .dockerignore file has exactly the eight expected entries in order."""
    content = _DOCKERIGNORE.read_text(encoding="utf-8")
    actual = [ln for ln in content.splitlines() if ln.strip()]
    assert actual == _EXPECTED_DOCKERIGNORE_LINES, (
        f".dockerignore lines mismatch.\nExpected:\n"
        + "\n".join(_EXPECTED_DOCKERIGNORE_LINES)
        + f"\nGot:\n"
        + "\n".join(actual)
    )
