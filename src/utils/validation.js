export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates an email address and returns an error string or null if valid.
 */
export function validateEmail(email) {
  const trimmed = email.trim();
  if (!trimmed) return "Please enter your email address.";
  if (!EMAIL_REGEX.test(trimmed)) return "Please enter a valid email address.";
  return null;
}

/**
 * Validates password presence and minimum length, returning an error string or null.
 */
export function validatePassword(password, minLength = 8) {
  if (!password) return "Please enter your password.";
  if (password.length < minLength) {
    return `Password must be at least ${minLength} characters.`;
  }
  return null;
}
