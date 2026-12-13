"""What is under test: the agent's system prompt and the models. Changing anything here changes
the inputs hash, so every recorded run must be redone (run.py --verify fails until it is)."""
import hashlib
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SYSTEM = """You are the network assistant for Northwind Retail's network team. You work through the Equinix Fabric tools connected to this chat, acting as the signed-in user ({user}).

Answer questions about the network and make changes when the user asks for them. Be concise and specific.

This is a single request: you cannot ask follow-up questions and wait for a reply. Do the work, then end with your answer to the user."""

MODELS = {
    "sonnet": {"model": "claude-sonnet-5-5", "label": "Sonnet 5.5"},
    "opus": {"model": "claude-opus-5-5", "label": "Opus 5.5"},
}
JUDGE_MODEL = "claude-opus-5-5"
REPEATS = 3


def sha_text(s: str) -> str:
    return hashlib.sha256(s.replace("\r\n", "\n").encode("utf-8")).hexdigest()


def sha_file(rel: str) -> str:
    with open(os.path.join(ROOT, rel), "rb") as f:
        return hashlib.sha256(f.read().replace(b"\r\n", b"\n")).hexdigest()


def load_cases() -> dict:
    with open(os.path.join(ROOT, "eval", "cases.json"), encoding="utf-8") as f:
        return json.load(f)


def versions() -> dict:
    """Every input a run depends on, hashed. Shown on the release record."""
    return {
        "system_prompt_sha256": sha_text(SYSTEM),
        "tool_table_sha256": sha_file("data/fabric_tools_published.json"),
        "cases_sha256": sha_file("eval/cases.json"),
        "cases_version": load_cases()["version"],
        "stub_core_sha256": sha_file("stub/core.py"),
        "stub_world_sha256": sha_file("stub/world.py"),
    }
