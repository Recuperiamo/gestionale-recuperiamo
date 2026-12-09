function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function readBraceGroup(value: string, openIndex: number) {
  let depth = 0;

  for (let i = openIndex; i < value.length; i++) {
    if (value[i] === "{") depth++;
    if (value[i] === "}") depth--;
    if (depth === 0) return { content: value.slice(openIndex + 1, i), nextIndex: i + 1 };
  }

  return null;
}

function renderSequence(value: string): string {
  let html = "";

  for (let i = 0; i < value.length;) {
    const command = value.slice(i).match(/^\\(vec|sqrt)\{/);
    if (command) {
      const group = readBraceGroup(value, i + command[0].length - 1);
      if (group) {
        const content = renderSequence(group.content);
        html += command[1] === "vec"
          ? `<span class="quiz-math-vector">${content}</span>`
          : `<span class="quiz-math-root"><span class="quiz-math-root-symbol" aria-hidden="true">√</span><span class="quiz-math-root-content">${content}</span></span>`;
        i = group.nextIndex;
        continue;
      }
    }

    if ((value[i] === "_" || value[i] === "^") && i + 1 < value.length) {
      const group = value[i + 1] === "{"
        ? readBraceGroup(value, i + 1)
        : { content: value[i + 1], nextIndex: i + 2 };

      if (group) {
        const tag = value[i] === "_" ? "sub" : "sup";
        html += `<${tag}>${renderSequence(group.content)}</${tag}>`;
        i = group.nextIndex;
        continue;
      }
    }

    html += escapeHtml(value[i]);
    i++;
  }

  return html;
}

export function renderInlineMathHtml(value: string): string {
  return renderSequence(value);
}
