import mongoose from 'mongoose'

function sanitizeErrorMessage(message) {
  return String(message ?? 'Unknown database error')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, '[REDACTED_MONGODB_URI]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\b/g, '[REDACTED_TOKEN]')
    .replace(/\b(password|passwd|pwd|username|user|email|fullname|userid|postid|id|token|secret|authorization)\s*([=:])\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1$2[REDACTED]')
    .replace(/\bvalue\s+("[^"]*"|'[^']*'|[^\s,;]+)/gi, 'value [REDACTED]')
    .replace(/\b(dup key|keyValue)\s*:\s*\{[^}]*\}/gi, '$1: [REDACTED]')
}

function collectErrorCodes(error) {
  const codes = new Set()
  const visited = new Set()

  function visit(candidate, depth = 0) {
    if (!candidate || typeof candidate !== 'object' || depth > 5 || visited.has(candidate)) return
    visited.add(candidate)

    if (typeof candidate.code === 'string' || typeof candidate.code === 'number') {
      codes.add(candidate.code)
    }
    visit(candidate.cause, depth + 1)
    visit(candidate.reason, depth + 1)
    visit(candidate.originalError, depth + 1)

    if (candidate.servers instanceof Map) {
      for (const server of candidate.servers.values()) visit(server.error, depth + 1)
    }
  }

  visit(error)
  return [...codes]
}

export function logDatabaseError(context, error) {
  const errorCodes = collectErrorCodes(error)

  console.error('[MongoDB]', JSON.stringify({
    context,
    errorName: typeof error?.name === 'string' ? error.name : 'UnknownError',
    errorCode: errorCodes[0] ?? null,
    nestedErrorCodes: errorCodes,
    errorMessage: sanitizeErrorMessage(error?.message),
    mongooseConnected: mongoose.connection.readyState === 1,
  }))
}
