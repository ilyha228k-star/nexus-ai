/* Routes Multi-AI tool requests to focused execution modules. */
async function handleMultiAiToolRequest(event, context) {
  if (!event || event.type !== "tool_request") return false;
  if (["python_execute", "file_workspace", "file_transfer", "html_preview", "game_test", "zip_build"].includes(event.name)) {
    return handleMultiAiWorkspaceTool(event, context);
  }
  if (event.name === "video_render" || event.name === "ffmpeg_process") {
    return handleMultiAiMediaTool(event, context);
  }
  return false;
}
