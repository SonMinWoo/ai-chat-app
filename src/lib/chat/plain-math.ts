const SYMBOLS: Record<string, string> = {
  div: "÷",
  times: "×",
  cdot: "·",
  approx: "≈",
  pm: "±",
  mp: "∓",
  leq: "≤",
  geq: "≥",
  neq: "≠",
  lt: "<",
  gt: ">",
  ldots: "…",
  dots: "…",
  cdots: "⋯",
  infty: "∞",
  pi: "π",
  quad: " ",
  qquad: " ",
  left: "",
  right: "",
  big: "",
  Big: "",
};

export function toPlainMath(source: string): string {
  const parts = source.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, index) => (index % 2 === 1 ? part : convertText(part)))
    .join("");
}

function convertText(source: string): string {
  let text = source;
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, body: string) => wrap(plainBody(body)));
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_, body: string) => wrap(plainBody(body)));
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_, body: string) => plainBody(body));
  text = text.replace(/\$\$([\s\S]+)$/g, (_, body: string) => wrap(plainBody(body)));
  text = text.replace(/\$([^$\n]+)\$/g, (match, body: string) =>
    /\\|_|\^|\{/.test(body) ? plainBody(body) : match,
  );
  return text;
}

function plainBody(body: string): string {
  let text = body.replace(/(\S)(\\frac\b)/g, "$1 $2");
  for (let pass = 0; pass < 6; pass += 1) {
    const next = text.replace(/\\(?:d|t|c)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2");
    if (next === text) break;
    text = next;
  }
  text = text.replace(
    /\\(?:mathbf|mathrm|textbf|textit|mathit|text|operatorname)\s*\{([^{}]*)\}/g,
    "$1",
  );
  text = text.replace(/\\([A-Za-z]+)/g, (match, name: string) =>
    name in SYMBOLS ? SYMBOLS[name] : match,
  );
  text = text.replace(/[{}]/g, "");
  return text.replace(/[ \t]{2,}/g, " ").trim();
}

function wrap(value: string): string {
  return value ? `\n${value}\n` : "";
}
