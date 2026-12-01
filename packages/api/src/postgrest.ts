// a double-quoted PostgREST filter value, so , . ( ) and : inside it stay part of the value
export const quote = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`;

// a POSIX regex that matches the text literally, for imatch filters
export const escapeRegex = (s: string) => s.replace(/[!-/:-@[-`{-~]/g, '\\$&');
