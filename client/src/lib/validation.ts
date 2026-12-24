/**
 * Validation rules shared by the auth forms. They are plain objects so they
 * can be passed straight to `register()`, which keeps the messages in one
 * place instead of a copy per screen.
 */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emailRules = {
  required: 'Enter your email address.',
  pattern: {
    value: EMAIL_PATTERN,
    message: 'Enter a valid email address.',
  },
};

/**
 * The same bounds the API enforces for a display name. Whitespace is trimmed
 * first so a name made only of spaces cannot pass.
 */
export const nameRules = {
  validate: (value: string): true | string => {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return 'Enter your name.';
    }
    if (trimmed.length < 2) {
      return 'Use at least 2 characters.';
    }
    if (trimmed.length > 100) {
      return 'Use 100 characters or fewer.';
    }
    return true;
  },
};
