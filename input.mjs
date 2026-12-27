// Decode only after assembling the complete file or request. A valid code
// point can span chunks. Replacement decoding can merge unrelated IDs.
export function decode(bytes) {
  try {
    return new TextDecoder('utf-8', {fatal:true}).decode(bytes)
  } catch {
    throw Error('Expected valid UTF-8')
  }
}

export function parseJSON(bytes) {
  const text = decode(bytes)
  try {
    return JSON.parse(text)
  } catch {
    // SyntaxError messages can contain input fragments.
    throw Error('Expected valid JSON')
  }
}

export function wellFormed(text) {
  // JSON can represent isolated UTF-16 surrogates even after strict decoding.
  return !/[\uD800-\uDFFF]/u.test(text)
}
