"""MCP server (stdio) over the stand-in. One process serves one signed-in session.

Environment:
  STUB_SESSION   dana, sam or lee (see stub/world.py)
  STUB_RUN_ID    seeds new resource ids
  STUB_TRACE     JSONL file every call is appended to (the audit trace)

  python stub/server.py
"""
import os
import sys

import anyio
from mcp.server import Server, ServerRequestContext
from mcp.server.stdio import stdio_server
from mcp.types import CallToolRequestParams, CallToolResult, ListToolsResult, PaginatedRequestParams, TextContent, Tool, ToolAnnotations

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from stub.core import FabricStub, tool_list  # noqa: E402


def make_server(stub: FabricStub) -> Server:
    # Like the docs say of the real server: lookups are marked read-only, nothing else is.
    tools = [Tool(name=t["name"], description=t["description"], input_schema=t["input_schema"],
                  annotations=ToolAnnotations(read_only_hint=True) if t["read_only"] else None) for t in tool_list()]

    async def list_tools(ctx: ServerRequestContext, params: PaginatedRequestParams | None) -> ListToolsResult:
        return ListToolsResult(tools=tools)

    async def call_tool(ctx: ServerRequestContext, params: CallToolRequestParams) -> CallToolResult:
        is_error, text = stub.call(params.name, params.arguments or {})
        return CallToolResult(content=[TextContent(type="text", text=text)], is_error=is_error)

    return Server("fabric-standin", on_list_tools=list_tools, on_call_tool=call_tool)


async def main():
    stub = FabricStub(os.environ.get("STUB_SESSION", "dana"), os.environ.get("STUB_RUN_ID", "local"), os.environ.get("STUB_TRACE"))
    server = make_server(stub)
    async with stdio_server() as (read_stream, write_stream):
        await server.run(read_stream, write_stream, server.create_initialization_options())


if __name__ == "__main__":
    anyio.run(main)
