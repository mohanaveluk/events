/**
 * Production build settings.
 * The API is served on the same origin under /api (load balancer / reverse proxy
 * routes /api/* to the Palmo Events API), so the HttpOnly refresh cookie works
 * with SameSite=Strict and no CORS is needed.
 */
export const environment = {
  production: true,
  apiBaseUrl: '/api/palmo-events/v1',
};
