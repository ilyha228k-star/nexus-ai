/* Routes Multi-AI tool requests to focused execution modules. */
// FFmpeg uses a shared virtual filesystem with fixed frame and output names.
let sirenaMediaQueue = Promise.resolve();

async function handleMultiAiToolRequest(event, context) {
  if (!event || event.type !== "tool_request") return false;
  if (["python_execute", "file_workspace", "file_transfer", "html_preview", "game_test", "zip_build"].includes(event.name)) {
    return handleMultiAiWorkspaceTool(event, context);
  }
  if (event.name === "video_render" || event.name === "ffmpeg_process") {
    const job = sirenaMediaQueue.then(() => {
      if (context.isActive && !context.isActive()) return true;
      return handleMultiAiMediaTool(event, context);
    });
    sirenaMediaQueue = job.catch(() => {});
    return job;
  }
  return false;
}
