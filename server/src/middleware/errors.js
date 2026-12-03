export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function asyncHandler(handler) {
  return (request, response, next) => {
    Promise.resolve(handler(request, response, next)).catch(next);
  };
}

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error?.type === "entity.parse.failed") {
    response.status(400).json({
      success: false,
      error: { code: "INVALID_JSON", message: "Request body must contain valid JSON." },
    });
    return;
  }
  if (error?.type === "entity.too.large") {
    response.status(413).json({
      success: false,
      error: { code: "REQUEST_TOO_LARGE", message: "Request body exceeds the allowed size." },
    });
    return;
  }
  if (error?.name === "CastError") {
    response.status(400).json({
      success: false,
      error: { code: "INVALID_IDENTIFIER", message: "A request identifier is invalid." },
    });
    return;
  }
  if (error?.name === "ValidationError") {
    response.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Request validation failed." },
    });
    return;
  }

  if (error?.name === "ZodError") {
    response.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: error.issues.map(({ path, message }) => ({ path, message })),
      },
    });
    return;
  }

  if (error?.code === 11000) {
    response.status(409).json({
      success: false,
      error: { code: "CONFLICT", message: "A record with those details already exists." },
    });
    return;
  }

  if (error instanceof HttpError) {
    response.status(error.status).json({
      success: false,
      error: { code: error.code, message: error.message },
    });
    return;
  }

  console.error("Unhandled API error.", error);
  response.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." },
  });
}
