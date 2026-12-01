import { GoogleGenAI, type Content, type FunctionDeclaration } from "@google/genai";
import { ChatRequestError } from "@/lib/chat/errors";

const PLAIN_STYLE =
  "답은 한국어 문장과 일반 숫자로 쓴다. $$, $, \\div, \\frac, \\mathbf 같은 LaTeX와 달러 수식은 쓰지 않는다. 나눗셈은 10 ÷ 3 = 3.33 처럼 적는다.";

const HISTORY_INSTRUCTION = `이 요청의 이전 메시지는 같은 대화다. 마지막 질문만 새 주제로 다루지 말고, 앞서 나온 사실과 제약을 이어서 반영한다. ${PLAIN_STYLE}`;

export const TOOL_INSTRUCTION = `${HISTORY_INSTRUCTION} 연결된 MCP 도구로 확인할 수 있는 내용은 답하기 전에 그 도구를 호출한다. 최종 답은 도구 결과만 근거로 쓰고, 도구 이름이나 호출 형식은 본문에 반복하지 않는다.`;

export function historyInstruction() {
  return HISTORY_INSTRUCTION;
}

export async function openGeminiStream(options: {
  contents: Content[];
  signal: AbortSignal;
  systemInstruction: string;
  tools?: FunctionDeclaration[];
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  if (!apiKey || !model) throw new ChatRequestError("CONFIG");

  const ai = new GoogleGenAI({ apiKey });
  return ai.models.generateContentStream({
    model,
    contents: options.contents,
    config: {
      abortSignal: options.signal,
      systemInstruction: options.systemInstruction,
      // Daily quota (429) does not recover by waiting, so it is not retried.
      httpOptions: {
        retryOptions: {
          attempts: 2,
          initialDelay: 0.5,
          maxDelay: 2,
          httpStatusCodes: [408, 500, 502, 503, 504],
        },
      },
      ...(options.tools && options.tools.length > 0
        ? { tools: [{ functionDeclarations: options.tools }] }
        : {}),
    },
  });
}
