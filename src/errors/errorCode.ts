export const ErrorCodes = {
  // Auth
  UNAUTHENTICATED:         { code: "UNAUTHENTICATED",         status: 401 },
  FORBIDDEN:               { code: "FORBIDDEN",               status: 403 },
  EMAIL_EXIST:             { code: "EMAIL_EXIST",             status: 403 },
  USERNAME_EXIST:          { code: "USERNAME_EXIST",          status: 403 },
  INVALID_CONNECTION:      { code: "INVALID_CONNECTION",      status: 401 },
  // Not 401: the app would take that as "session expired" and sign the user out.
  WRONG_PASSWORD:          { code: "WRONG_PASSWORD",          status: 403 },
  RESOURCE_ID_MISSING:     { code: "RESOURCE_ID_MISSING",     status: 403 },
  AUTH_HEADER_MISSING:     { code: "AUTH_HEADER_MISSING",     status: 401 },
  AUTH_TOKEN_MISSING:      { code: "AUTH_TOKEN_MISSING",      status: 401 },
  AUTH_TOKEN_INVALID:      { code: "AUTH_TOKEN_INVALID",      status: 401 },
  AUTH_TOKEN_EXPIRED:      { code: "AUTH_TOKEN_EXPIRED",      status: 401 },


  // User
  USER_NOT_FOUND:          { code: "USER_NOT_FOUND",          status: 404 },
  USER_LANGUAGE_NOT_FOUND: { code: "USER_LANGUAGE_NOT_FOUND", status: 400 },
  LANGUAGE_NOT_FOUND:      { code: "LANGUAGE_NOT_FOUND",      status: 404 },

  EMAIL_ALREADY_VERIFIED:  { code: "EMAIL_ALREADY_VERIFIED",  status: 409 },
  EMAIL_CODE_INVALID:      { code: "EMAIL_CODE_INVALID",      status: 422 },
  EMAIL_NOT_CONFIGURED:    { code: "EMAIL_NOT_CONFIGURED",    status: 503 },
  EMAIL_NOT_SENT:          { code: "EMAIL_NOT_SENT",          status: 502 },

  // Recipe
  SLUG_EXIST:              { code: "SLUG_EXIST",              status: 409 },
  RECIPE_NOT_FOUND:        { code: "RECIPE_NOT_FOUND",        status: 404 },
  RECIPE_STEP_CYCLE:       { code: "RECIPE_STEP_CYCLE",       status: 409 },
  RECIPE_IN_USE:           { code: "RECIPE_IN_USE",           status: 409 },

  RECIPE_NOT_COPYABLE:     { code: "RECIPE_NOT_COPYABLE",     status: 409 },

  // Unit
  CONVERSION_NOT_FOUND:    { code: "CONVERSION_NOT_FOUND",    status: 404 },
  CONVERSION_CONFLICT:     { code: "CONVERSION_CONFLICT",     status: 409 },

  // Review
  REVIEW_NOT_FOUND:        { code: "REVIEW_NOT_FOUND",        status: 404 },

  // Household
  HOUSEHOLD_NOT_FOUND:     { code: "HOUSEHOLD_NOT_FOUND",     status: 404 },
  ALREADY_MEMBER:          { code: "ALREADY_MEMBER",          status: 409 },
  NOT_MEMBER:              { code: "NOT_MEMBER",              status: 404 },
  INVITATION_NOT_FOUND:    { code: "INVITATION_NOT_FOUND",    status: 404 },
  ALREADY_INVITED:         { code: "ALREADY_INVITED",         status: 409 },
  HOUSEHOLD_LAST_OWNER:    { code: "HOUSEHOLD_LAST_OWNER",    status: 409 },

  // Meal plan
  MEAL_PLAN_NOT_EMPTY:     { code: "MEAL_PLAN_NOT_EMPTY",     status: 409 },
  ALREADY_COOKED:          { code: "ALREADY_COOKED",          status: 409 },

  // AI
  AI_NOT_CONFIGURED:       { code: "AI_NOT_CONFIGURED",       status: 503 },
  AI_BUSY:                 { code: "AI_BUSY",                 status: 503 },
  AI_FAILED:               { code: "AI_FAILED",               status: 502 },

  // Générique
  VALIDATION_ERROR:        { code: "VALIDATION_ERROR",        status: 422 },
  RESOURCE_NOT_FOUND:      { code: "RESOURCE_NOT_FOUND",      status: 404 },
  RESOURCE_ALREADY_EXISTS: { code: "RESOURCE_ALREADY_EXISTS", status: 409 },
  RESOURCE_IN_USE:         { code: "RESOURCE_IN_USE",         status: 409 },
  TOO_MANY_REQUESTS:       { code: "TOO_MANY_REQUESTS",       status: 429 },
  INTERNAL_ERROR:          { code: "INTERNAL_ERROR",          status: 500 },
} as const;