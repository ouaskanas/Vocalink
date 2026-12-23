const MESSAGES = {
  NotAllowedError: 'Microphone or camera access was refused',
  NotFoundError: 'No microphone or camera found',
  NotReadableError: 'The microphone or camera is used by another application',
};

export const mediaError = (error) => MESSAGES[error.name] ?? 'The microphone or camera cannot be used';
