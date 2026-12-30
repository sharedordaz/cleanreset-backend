declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; sessionId: string };
    }
  }
}

// Type augmentation: make authenticated identity available to TypeScript route handlers.

export {};
