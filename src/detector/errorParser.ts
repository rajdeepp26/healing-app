export type ErrorEvent = {
  message: string;
  route?: string;
  requestId?: string;
  stack?: string;
  timestamp?: string;
  raw?: any;
};

export function parseLine(line: string): ErrorEvent | null {
  try {
    const json = JSON.parse(line);
    if (json.level !== 'error') return null;
    // only treat entries with a stack as genuine app defects
    if (!json.stack) return null;
    return {
      message: json.message,
      route: json.route,
      requestId: json.requestId,
      stack: json.stack,
      timestamp: json.timestamp,
      raw: json
    };
  } catch (err) {
    return null;
  }
}

export default { parseLine };
