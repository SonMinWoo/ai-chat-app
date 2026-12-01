export function prepareStreamingMarkdown(content: string, streaming: boolean) {
  if (!streaming || content.length === 0) return content;

  let fenceCount = 0;
  let index = 0;
  while (index < content.length) {
    const found = content.indexOf("```", index);
    if (found === -1) break;
    fenceCount += 1;
    index = found + 3;
  }

  if (fenceCount % 2 === 0) return content;
  return `${content}\n\`\`\``;
}
