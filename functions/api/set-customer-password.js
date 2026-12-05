
function isAllowedOrigin(request, env) {
  const origin = request.headers.get("Origin");

  if (!origin || !env.MASTER_ADMIN_ORIGIN) {
    return null;
  }

  try {
    const allowedOrigins = env.MASTER_ADMIN_ORIGIN
      .split(",")
      .map(value => {
        try {
          return new URL(value.trim()).origin;
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    const actualOrigin = new URL(origin).origin;

    if (
      new URL(origin).protocol !== "https:" ||
      !allowedOrigins.includes(actualOrigin)
    ) {
      return null;
    }

    return actualOrigin;

  } catch {
    return null;
  }
}

