export class NonJsonApiResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonJsonApiResponseError';
  }
}

export async function parseJsonResponse<T>(res: Response, fallbackError: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  const trimmed = text.trimStart();

  const looksLikeHtml =
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<') ||
    contentType.toLowerCase().includes('text/html');

  if (looksLikeHtml) {
    throw new NonJsonApiResponseError(
      'เซิร์ฟเวอร์ตอบกลับเป็นหน้าเว็บ (HTML) แทน JSON — กรุณาตรวจสอบว่าระบบหลังบ้านกำลังทำงานอยู่ (npm run dev / npm start) แล้วกดลองใหม่อีกครั้ง'
    );
  }

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(fallbackError);
    }
    return {} as T;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(fallbackError);
  }

  if (!res.ok) {
    const errMsg =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : fallbackError;
    throw new Error(errMsg);
  }

  return parsed as T;
}

export async function fetchJsonWithRetry<T>(
  url: string,
  init: RequestInit | undefined,
  fallbackError: string,
  retries = 1
): Promise<T> {
  try {
    const res = await fetch(url, init);
    return await parseJsonResponse<T>(res, fallbackError);
  } catch (err) {
    if (err instanceof NonJsonApiResponseError && retries > 0) {
      await new Promise((resolve) => setTimeout(resolve, 900));
      return fetchJsonWithRetry<T>(url, init, fallbackError, retries - 1);
    }
    throw err;
  }
}
