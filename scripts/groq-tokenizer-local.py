"""Offline only: pinned HF tokenizer + official Jinja template. Never inference."""
import sys
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "resources" / "groq-tokenizer"
sys.path.insert(0, str(ROOT / "python"))
from tokenizers import Tokenizer
from jinja2.sandbox import ImmutableSandboxedEnvironment

sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")


def measure(body):
    wire = json.loads(body)
    messages = json.loads(json.dumps(wire["messages"]))
    tools = wire.get("tools", [])
    for tool in tools:
        tool["function"].setdefault("description", "")
    for message in messages:
        if message.get("content") is None:
            message.pop("content", None)
        for call in message.get("tool_calls", []):
            args = call["function"]["arguments"]
            if isinstance(args, str):
                call["function"]["arguments"] = json.loads(args)
    # HF template has no response_format parameter. Cookbook's documented
    # Response Formats section is an explicit LOCAL reference augmentation,
    # not evidence of Groq's private serializer or constrained decoder.
    if "response_format" in wire:
        schema = wire["response_format"]["json_schema"]
        section = "\n\n# Response Formats\n\n## " + schema["name"] + "\n\n" + json.dumps(schema["schema"], ensure_ascii=False, separators=(",", ":"))
        if messages[0]["role"] not in ("system", "developer"):
            messages.insert(0, {"role": "developer", "content": section})
        else:
            messages[0]["content"] += section
    env = ImmutableSandboxedEnvironment()
    env.globals["strftime_now"] = lambda fmt: "2026-12-07"
    def fail(_):
        raise ValueError("TEMPLATE_INVALIDO")
    env.globals["raise_exception"] = fail
    rendered = env.from_string((ROOT / "chat_template.jinja").read_text(encoding="utf-8")).render(
        messages=messages, tools=tools, reasoning_effort="low", add_generation_prompt=True)
    tokenizer = Tokenizer.from_file(str(ROOT / "tokenizer.json"))
    count = lambda text: len(tokenizer.encode(text, add_special_tokens=False).ids)
    for text, expected in [("<|start|>", 200006), ("<|end|>", 200007), ("<|message|>", 200008), ("<|call|>", 200012)]:
        if tokenizer.encode(text, add_special_tokens=False).ids != [expected]:
            raise ValueError("SPECIAL_TOKEN_INVALIDO")
    local = count(rendered)
    raw = count(body)
    # Policy, NOT an exact remote count or a proof of an unknown remote bound.
    base = max(local, raw)
    reserve = (5 * base + 3) // 4 + 512
    return dict(harmonyLocal=local, wireLocal=raw, reservaEntrada=reserve,
                bytesWire=len(body.encode("utf-8")), bytesHarmony=len(rendered.encode("utf-8")))


try:
    body = sys.stdin.buffer.read(262145).decode("utf-8")
    if len(body.encode("utf-8")) > 262144:
        raise ValueError("OVERSIZE")
    print(json.dumps(measure(body)))
except Exception:
    # Never print input, template contents, paths, environment or exception data.
    print("TOKENIZER_LOCAL_FALLIDO", file=sys.stderr)
    sys.exit(1)
