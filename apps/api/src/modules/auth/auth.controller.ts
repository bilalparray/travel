import type { RequestHandler } from 'express';
import { HttpError } from '../../errors/http-error.js';
import type { createCookies } from './auth.cookies.js';
import type { AuthService } from './auth.service.js';
import { loginBody } from './auth.validation.js';

export function createAuthController(
  service: AuthService,
  cookies: ReturnType<typeof createCookies>,
) {
  const login: RequestHandler = async (request, response) => {
    const input = loginBody.safeParse(request.body);
    if (!input.success)
      throw new HttpError(400, 'INVALID_INPUT', 'Enter a valid email and password.');
    const { admin, issued } = await service.login(input.data.email, input.data.password);
    cookies.set(response, issued);
    response.json(admin);
  };

  const refresh: RequestHandler = async (request, response) => {
    try {
      const { admin, issued } = await service.refresh(request.cookies[cookies.names.refresh]);
      cookies.set(response, issued);
      response.json(admin);
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) cookies.clear(response);
      throw error;
    }
  };

  const logout: RequestHandler = async (request, response) => {
    await service.logout(
      request.cookies[cookies.names.access],
      request.cookies[cookies.names.refresh],
    );
    cookies.clear(response);
    response.status(204).end();
  };

  const me: RequestHandler = (request, response) => {
    response.json(request.admin);
  };

  return { login, refresh, logout, me };
}
